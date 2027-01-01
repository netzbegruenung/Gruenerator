/**
 * `count` and `limit` on the share list endpoints.
 *
 * The field has twice been an account-wide number sitting next to a list that
 * is filtered three ways — by `type`, by `status`, and by both provenance
 * columns `creationFeedWhere` applies. First it was `SELECT COUNT(*) FROM
 * shared_media WHERE user_id = $1` with no filter at all; then #2987 replaced
 * that with the (since removed) Mediathek quota, which was unfiltered for a
 * different reason. Either way the number did not describe the list shipped
 * beside it, and the gap grew with the account: one non-library thumbnail row
 * per canvas document (#2986).
 *
 * These tests pin the narrow reading — `count` is this page — by asserting it
 * against a service that returns *fewer* rows than the account holds, which is
 * exactly the situation both old implementations got wrong.
 */
import { mySharesQuerySchema, type ShareListItem } from '@gruenerator/contracts';
import { describe, expect, it, vi } from 'vitest';

import { USER_SHARES_MAX_LIMIT } from '../../services/sharedMediaFilters.js';

import type { SharedMediaRow } from '../../types/media.js';
import type { Request } from 'express';

const getUserShares = vi.fn<() => Promise<SharedMediaRow[]>>();
const getShareByToken = vi.fn<(token: string) => Promise<SharedMediaRow | null>>();
const trashShare = vi.fn<(userId: string, token: string) => Promise<string>>();

vi.mock('../../services/share/shareServices.js', () => ({
  getSharedMediaService: () => Promise.resolve({ getUserShares, getShareByToken, trashShare }),
}));

// Only the signing secret is overridden; everything else stays the real env, so
// this mock cannot quietly starve whatever else the router pulls in. Without a
// secret `buildThumbnailTileUrl` returns null for every row and the tile-URL
// assertions below would pass while proving nothing.
vi.mock('../../config/env.js', async (importOriginal) => {
  const actual = await importOriginal<{ env: Record<string, unknown> }>();
  return { env: { ...actual.env, MEDIA_URL_SIGNING_SECRET: 'test-key' } };
});

const { shareReadContractRouter } = await import('./shareReadContractRouter.js');

function row(id: string, over: Partial<SharedMediaRow> = {}): SharedMediaRow {
  return {
    id,
    share_token: `tok-${id}`,
    media_type: 'image',
    title: null,
    thumbnail_path: null,
    file_size: null,
    duration: null,
    image_type: null,
    image_metadata: {},
    status: 'ready',
    download_count: 0,
    created_at: new Date('2026-08-28T00:00:00Z'),
    ...over,
  } as unknown as SharedMediaRow;
}

/** The rows a list endpoint answered with, as the contract declares them. */
async function listed(rows: SharedMediaRow[]): Promise<ShareListItem[]> {
  getUserShares.mockResolvedValue(rows);
  const res = await shareReadContractRouter.listMyShares({ req, query: {} } as never);
  return (res.body as { shares: ShareListItem[] }).shares;
}

const req = { user: { id: 'user-1' } } as unknown as Request;

describe('listMyShares', () => {
  it('counts the list it returns, not the account', async () => {
    getUserShares.mockResolvedValue([row('a'), row('b')]);

    const res = await shareReadContractRouter.listMyShares({
      req,
      query: { type: 'image' },
    } as never);

    expect(res.status).toBe(200);
    const body = res.body as { shares: unknown[]; count: number; limit: number };
    expect(body.count).toBe(body.shares.length);
    expect(body.count).toBe(2);
  });

  it('reports the row ceiling that actually bounds the query', async () => {
    getUserShares.mockResolvedValue([row('a')]);

    const res = await shareReadContractRouter.listMyShares({ req, query: {} } as never);

    expect((res.body as { limit: number }).limit).toBe(USER_SHARES_MAX_LIMIT);
  });

  it('answers 401 without a session', async () => {
    const res = await shareReadContractRouter.listMyShares({
      req: {} as unknown as Request,
      query: {},
    } as never);

    expect(res.status).toBe(401);
  });
});

describe('recentShares', () => {
  it('asks the query for the page instead of slicing a full fetch', async () => {
    getUserShares.mockResolvedValue(Array.from({ length: 5 }, (_, i) => row(String(i))));

    const res = await shareReadContractRouter.recentShares({
      req,
      query: { limit: '5' },
    } as never);

    expect(getUserShares).toHaveBeenLastCalledWith('user-1', 'image', null, 5, null);
    const body = res.body as { shares: unknown[]; count: number; limit: number };
    expect(body.count).toBe(5);
    expect(body.limit).toBe(5);
  });

  it('passes the editor filter through to the query', async () => {
    getUserShares.mockResolvedValue([]);

    await shareReadContractRouter.recentShares({
      req,
      query: { limit: '3', editor: 'profilbild' },
    } as never);

    expect(getUserShares).toHaveBeenLastCalledWith('user-1', 'image', null, 3, 'profilbild');
  });
});

/**
 * The request side of the same endpoint (#3008).
 *
 * `type` and `status` were `z.string().optional()`, so `?status=bogus` reached
 * Postgres as a literal and came back as an empty list — a closed set stated in
 * four places and enforced in none. Query validation is live on this router
 * (`createExpressEndpoints(..., { requestValidationErrorHandler })`), so the
 * schema is what rejects it; these tests pin both halves of that, including the
 * empty-string carve-out that keeps `?type=` a no-op rather than a 400.
 */
describe('mySharesQuerySchema', () => {
  it('accepts every value the column can hold', () => {
    // Both sets are the CHECK constraints in schema.sql, not a guess.
    for (const type of ['image', 'video', 'transfer'] as const) {
      expect(mySharesQuerySchema.safeParse({ type }).success).toBe(true);
    }
    for (const status of ['processing', 'ready', 'failed', 'draft'] as const) {
      expect(mySharesQuerySchema.safeParse({ status }).success).toBe(true);
    }
  });

  /**
   * `'transfer'` is a live third media type — the removed transfer feature
   * wrote into `shared_media` and set neither provenance column, so those
   * rows survive `creationFeedWhere` and `?type=transfer` selected them. Typing
   * the filter against the two-value `shareMediaTypeSchema` (what a *created*
   * share is) would have made that request a 400.
   */
  it('does not mistake the creation type for the stored one', () => {
    expect(mySharesQuerySchema.safeParse({ type: 'transfer' }).success).toBe(true);
  });

  it('rejects a value outside the set instead of querying for it', () => {
    expect(mySharesQuerySchema.safeParse({ type: 'gif' }).success).toBe(false);
    expect(mySharesQuerySchema.safeParse({ status: 'bogus' }).success).toBe(false);
  });

  it('still treats an empty param as no filter', () => {
    const parsed = mySharesQuerySchema.safeParse({ type: '', status: '' });

    expect(parsed.success).toBe(true);
    // The handler's `query.type || null` collapses '' exactly like undefined.
    expect(parsed.success && (parsed.data.type || null)).toBeNull();
    expect(parsed.success && (parsed.data.status || null)).toBeNull();
  });

  it('leaves both filters optional', () => {
    expect(mySharesQuerySchema.safeParse({}).success).toBe(true);
  });
});

/**
 * `thumbnailUrl` — the versioned tile URL the list hands out.
 *
 * It exists because the alternative every consumer used to compose,
 * `/api/share/<token>/preview?w=400&fmt=webp`, carries no version segment: an
 * edit rewrites the bytes under the same share token, so the route caps it at
 * five minutes of freshness and every cold client start refetched every tile.
 *
 * The three omissions are not caution, they are what `resolveMedia`
 * (thumbnailResolvers.ts) will do when the URL is redeemed. A minted URL that
 * can only 404 is worse than none, because the consumer's placeholder branch
 * runs on absence, not on a failed request.
 */
describe('thumbnailUrl on the share list', () => {
  it('mints a versioned tile URL instead of the unversioned preview path', async () => {
    const [item] = await listed([row('a')]);

    expect(item.thumbnailUrl).toContain('/api/thumbs/media/tok-a/');
    expect(item.thumbnailUrl).toContain('sig=');
    expect(item.thumbnailUrl).not.toContain('/preview');
  });

  it('moves the URL when an edit rewrites the bytes under the same token', async () => {
    // The reason `versionFromShareRow` prefers `image_metadata.updatedAt` over
    // `created_at`: a gallery edit does not move the creation time, so a version
    // derived from it would leave every client on the pre-edit picture for the
    // full year this URL is cached.
    const [before] = await listed([row('a')]);
    const [after] = await listed([
      row('a', { image_metadata: { updatedAt: '2026-09-01T00:00:00Z' } }),
    ]);

    expect(after.thumbnailUrl).not.toBe(before.thumbnailUrl);
  });

  it('omits it for audio, which has no picture at all', async () => {
    const [item] = await listed([row('a', { media_type: 'audio' })]);

    expect(item.thumbnailUrl).toBeUndefined();
  });

  it('omits it for a video whose poster frame was never written', async () => {
    const [item] = await listed([row('a', { media_type: 'video', thumbnail_path: null })]);

    expect(item.thumbnailUrl).toBeUndefined();
  });

  it('mints it for a video that has a poster frame', async () => {
    const [item] = await listed([
      row('a', { media_type: 'video', thumbnail_path: 'shares/tok-a/thumbnail.jpg' }),
    ]);

    expect(item.thumbnailUrl).toContain('/api/thumbs/media/tok-a/');
  });
});

describe('getMyShare', () => {
  const call = (shareToken: string, as = req) =>
    shareReadContractRouter.getMyShare({ req: as, params: { shareToken } } as never);

  it('hands the owner the share with its metadata, for reopening it in its editor', async () => {
    getShareByToken.mockResolvedValue(
      row('a', {
        user_id: 'user-1',
        image_type: 'profilbild',
        image_metadata: { profilbild: { v: 1 } },
      } as Partial<SharedMediaRow>)
    );
    const res = await call('tok-a');
    expect(res.status).toBe(200);
    expect((res.body as { share: ShareListItem }).share).toMatchObject({
      shareToken: 'tok-a',
      imageType: 'profilbild',
      imageMetadata: { profilbild: { v: 1 } },
    });
  });

  it('answers 404 for someone else’s share, like for a missing one', async () => {
    getShareByToken.mockResolvedValue(row('b', { user_id: 'user-2' } as Partial<SharedMediaRow>));
    expect((await call('tok-b')).status).toBe(404);
    getShareByToken.mockResolvedValue(null);
    expect((await call('tok-c')).status).toBe(404);
  });

  it('answers 401 without a session', async () => {
    expect((await call('tok-a', {} as Request)).status).toBe(401);
  });
});

describe('deleteShare', () => {
  const call = (shareToken: string) =>
    shareReadContractRouter.deleteShare({ req, params: { shareToken } } as never);

  it('trashes an ordinary share', async () => {
    trashShare.mockResolvedValue('ok');
    expect((await call('tok-a')).status).toBe(200);
  });

  it('refuses a Sticker/Hintergrund file and says where to delete it', async () => {
    trashShare.mockResolvedValue('studio_asset');
    const res = await call('tok-s');
    expect(res.status).toBe(409);
    expect((res.body as { error: string }).error).toBe(
      'Dieses Bild gehört zu einem Sticker/Hintergrund – lösche es dort.'
    );
  });
});
