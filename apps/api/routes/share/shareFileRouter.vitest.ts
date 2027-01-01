/**
 * `/preview` used to be two unrelated endpoints wearing one URL: a byte-range
 * mp4 streamer and an image resizer. These tests pin the split, and they pin the
 * cache policy — which is the part that was silently wrong.
 *
 * The old headers said `immutable, max-age=31536000` on a URL with no version in
 * it, while `updateImageShare` overwrites the bytes under the SAME share token.
 * The server dutifully cleared its own `thumbs/` cache on every edit and then
 * told clients never to revalidate, so an edited sharepic stayed the old picture
 * for a year in every browser that had seen it.
 */

import fs from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import express from 'express';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const cacheDir = path.join(os.tmpdir(), `share-preview-cache-${process.pid}`);
const envMock = {
  MEDIA_URL_SIGNING_SECRET: 'test-key' as string | undefined,
  MEDIA_URL_SIGNING_SECRET_PREVIOUS: undefined as string | undefined,
  SESSION_SECRET: undefined as string | undefined,
  THUMBNAIL_CACHE_DIR: cacheDir,
};
vi.mock('../../config/env.js', () => ({ env: envMock }));

const getShareByToken = vi.fn();
const recordView = vi.fn();
const recordDownload = vi.fn();
let mediaPath = '';
let videoPath = '';
let thumbPath = '';
// A path that resolves but is never written, so the handler's stat() fails —
// the upload race, where the row is already listed and the bytes are not there.
let unwrittenPath = '';

vi.mock('../../services/share/shareServices.js', () => ({
  getSharedMediaService: async () => ({
    getShareByToken,
    recordView,
    recordDownload,
    getMediaFilePath: (p: string | null) =>
      p === 'video'
        ? videoPath
        : p === 'image'
          ? mediaPath
          : p === 'unwritten'
            ? unwrittenPath
            : null,
    getThumbnailFilePath: (p: string | null) => (p ? thumbPath : null),
    getOriginalImagePath: () => null,
  }),
}));

// The `studio_assets` rows moderation removed, by `media_id`.
const removedMedia = new Set<string>();
const dbQuery = vi.fn((_sql: string, params: unknown[]): Promise<unknown[]> =>
  Promise.resolve(removedMedia.has(params[0] as string) ? [{ removed: true }] : [])
);
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: dbQuery }),
}));

const adminIds = new Set<string>();
const isInstanceAdmin = vi.fn((userId: string) => Promise.resolve(adminIds.has(userId)));
vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin }));

vi.mock('../../middleware/authMiddleware.js', () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const { default: shareFileRouter } = await import('./shareFileRouter.js');

let server: Server;
let baseUrl = '';
let tmpDir = '';

const CREATED = '2026-08-01T10:00:00.000Z';

function imageShare(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    share_token: 'abc123',
    status: 'ready',
    media_type: 'image',
    file_path: 'image',
    mime_type: 'image/png',
    created_at: CREATED,
    image_metadata: null,
    ...overrides,
  };
}

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'share-preview-'));
  mediaPath = path.join(tmpDir, 'media.png');
  videoPath = path.join(tmpDir, 'media.mp4');
  thumbPath = path.join(tmpDir, 'thumbnail.jpg');
  unwrittenPath = path.join(tmpDir, 'not-written-yet.png');
  await sharp({ create: { width: 600, height: 400, channels: 3, background: '#008939' } })
    .png()
    .toFile(mediaPath);
  await sharp({ create: { width: 60, height: 40, channels: 3, background: '#008939' } })
    .jpeg()
    .toFile(thumbPath);
  // Not a real mp4; nothing here decodes it, only ranges over its bytes.
  await fs.writeFile(videoPath, Buffer.alloc(1000, 7));

  const app = express();
  // Stand-in for the `optionalAuth` that routes.ts mounts on /api/share: the
  // owner exemption reads `req.user`, so the tests need a way to be somebody.
  app.use('/api/share', (req, _res, next) => {
    const id = req.headers['x-test-user'];
    if (typeof id === 'string') (req as { user?: unknown }).user = { id };
    next();
  });
  app.use('/api/share', shareFileRouter);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve()))
  );
  await fs.rm(tmpDir, { recursive: true, force: true });
  await fs.rm(cacheDir, { recursive: true, force: true });
});

beforeEach(() => {
  removedMedia.clear();
  adminIds.clear();
  dbQuery.mockClear();
  getShareByToken.mockReset();
  recordView.mockReset();
  recordDownload.mockReset();
  getShareByToken.mockResolvedValue(imageShare());
});

function get(p: string, init?: RequestInit): Promise<Response> {
  return fetch(`${baseUrl}${p}`, init);
}

describe('GET /:shareToken (info) captions', () => {
  afterEach(() => {
    dbQuery.mockImplementation((_sql: string, params: unknown[]) =>
      Promise.resolve(removedMedia.has(params[0] as string) ? [{ removed: true }] : [])
    );
  });
  const videoShare = (overrides: Record<string, unknown> = {}) =>
    imageShare({ media_type: 'video', file_path: 'video', project_id: 'p1', ...overrides });

  it('carries the transcript of the project a video was made from', async () => {
    getShareByToken.mockResolvedValue(videoShare());
    dbQuery.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('subtitler_projects')
          ? [{ subtitles: '[{"startTime":0,"endTime":1.5,"text":"Hallo"}]' }]
          : []
      )
    );
    const body = (await (await get('/api/share/abc123')).json()) as {
      share: { captions: unknown };
    };
    expect(body.share.captions).toEqual([{ startTime: 0, endTime: 1.5, text: 'Hallo' }]);
  });

  it('sends null, not an empty list, for a video without a transcript', async () => {
    getShareByToken.mockResolvedValue(videoShare({ project_id: null }));
    const body = (await (await get('/api/share/abc123')).json()) as {
      share: { captions: unknown };
    };
    expect(body.share.captions).toBeNull();
  });

  it('tells only the owning session that it owns the video', async () => {
    getShareByToken.mockResolvedValue(videoShare({ user_id: 'u-owner' }));
    const isOwner = async (headers: Record<string, string> = {}) =>
      (
        (await (await get('/api/share/abc123', { headers })).json()) as {
          share: { isOwner: boolean };
        }
      ).share.isOwner;
    expect(await isOwner({ 'x-test-user': 'u-owner' })).toBe(true);
    expect(await isOwner({ 'x-test-user': 'u-other' })).toBe(false);
    expect(await isOwner()).toBe(false);
  });
});

describe('GET /:shareToken/stream', () => {
  beforeEach(() => {
    getShareByToken.mockResolvedValue(
      imageShare({ media_type: 'video', file_path: 'video', mime_type: 'video/mp4' })
    );
  });

  it('serves the whole file when no range is asked for', async () => {
    const res = await get('/api/share/abc123/stream');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('video/mp4');
    expect((await res.arrayBuffer()).byteLength).toBe(1000);
  });

  it('answers a byte range with 206 and the matching slice', async () => {
    const res = await get('/api/share/abc123/stream', { headers: { Range: 'bytes=10-19' } });
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 10-19/1000');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect((await res.arrayBuffer()).byteLength).toBe(10);
  });

  it('refuses to stream an image — the route is for video only', async () => {
    getShareByToken.mockResolvedValue(imageShare());
    expect((await get('/api/share/abc123/stream')).status).toBe(404);
  });

  // The video editor fetches the whole clip once (prefetch); without a
  // validator every reload downloaded it again, a minute on a slow line.
  it('lets the browser keep the clip and revalidate it with a 304', async () => {
    const first = await get('/api/share/abc123/stream');
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();
    expect(first.headers.get('cache-control')).toBe('private, no-cache');
    expect(first.headers.get('last-modified')).toBeTruthy();
    await first.arrayBuffer();

    const again = await get('/api/share/abc123/stream', { headers: { 'If-None-Match': etag! } });
    expect(again.status).toBe(304);
    expect((await again.arrayBuffer()).byteLength).toBe(0);
  });

  it('still checks access on a revalidation', async () => {
    const first = await get('/api/share/abc123/stream');
    const etag = first.headers.get('etag')!;
    await first.arrayBuffer();
    getShareByToken.mockResolvedValue(null);
    const res = await get('/api/share/abc123/stream', { headers: { 'If-None-Match': etag } });
    expect(res.status).toBe(410);
  });
});

describe('GET /:shareToken/preview', () => {
  it('resizes to a requested width', async () => {
    const res = await get('/api/share/abc123/preview?w=200&fmt=webp');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/webp');
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect(meta.width).toBe(200);
  });

  it('serves the original when no width is asked for', async () => {
    const res = await get('/api/share/abc123/preview');
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await res.arrayBuffer())).toEqual(await fs.readFile(mediaPath));
  });

  it('still streams video, for clients that predate /stream', async () => {
    getShareByToken.mockResolvedValue(
      imageShare({ media_type: 'video', file_path: 'video', mime_type: 'video/mp4' })
    );
    const res = await get('/api/share/abc123/preview', { headers: { Range: 'bytes=0-9' } });
    expect(res.status).toBe(206);
    expect(res.headers.get('content-type')).toBe('video/mp4');
  });

  it('serves a video tile from its poster frame, not the mp4', async () => {
    getShareByToken.mockResolvedValue(
      imageShare({
        share_token: 'vid123',
        media_type: 'video',
        file_path: 'video',
        mime_type: 'video/mp4',
        thumbnail_path: 'vid123/poster.jpg',
      })
    );
    const res = await get('/api/share/vid123/preview?w=200&fmt=webp');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/webp');
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect([meta.width, meta.height]).toEqual([60, 40]);
  });

  it('streams a video that has no poster yet, width or not', async () => {
    getShareByToken.mockResolvedValue(
      imageShare({ media_type: 'video', file_path: 'video', mime_type: 'video/mp4' })
    );
    const res = await get('/api/share/abc123/preview?w=200&fmt=webp');
    expect(res.headers.get('content-type')).toBe('video/mp4');
  });

  describe('cache policy', () => {
    it('no longer promises immutable on a URL with no version in it', async () => {
      const res = await get('/api/share/abc123/preview?w=200&fmt=webp');
      expect(res.headers.get('cache-control')).not.toContain('immutable');
      expect(res.headers.get('cache-control')).toContain('max-age=300');
      expect(res.headers.get('etag')).toBeTruthy();
    });

    it('answers an unchanged image with a cheap 304', async () => {
      const first = await get('/api/share/abc123/preview?w=200&fmt=webp');
      const etag = first.headers.get('etag') as string;
      const second = await get('/api/share/abc123/preview?w=200&fmt=webp', {
        headers: { 'If-None-Match': etag },
      });
      expect(second.status).toBe(304);
      expect((await second.arrayBuffer()).byteLength).toBe(0);
    });

    it('changes the ETag when the image is edited', async () => {
      // The case the old `immutable` header made invisible: same token, same
      // URL, different bytes.
      const before = await get('/api/share/abc123/preview?w=200&fmt=webp');
      getShareByToken.mockResolvedValue(
        imageShare({ image_metadata: { updatedAt: '2026-08-02T09:00:00.000Z' } })
      );
      const after = await get('/api/share/abc123/preview?w=200&fmt=webp');
      expect(after.headers.get('etag')).not.toBe(before.headers.get('etag'));

      // And the stale validator must not be accepted afterwards.
      const revalidated = await get('/api/share/abc123/preview?w=200&fmt=webp', {
        headers: { 'If-None-Match': before.headers.get('etag') as string },
      });
      expect(revalidated.status).toBe(200);
    });

    it('distinguishes variants of the same image', async () => {
      const a = await get('/api/share/abc123/preview?w=200&fmt=webp');
      const b = await get('/api/share/abc123/preview?w=800&fmt=webp');
      const c = await get('/api/share/abc123/preview?w=200&fmt=avif');
      const tags = [a, b, c].map((r) => r.headers.get('etag'));
      expect(new Set(tags).size).toBe(3);
    });
  });

  it('clamps an unlisted width to the nearest supported one', async () => {
    // Unlike /api/thumbs, these widths come from already-shipped clients: a 400
    // here would be a broken image on a page nobody can redeploy.
    const res = await get('/api/share/abc123/preview?w=210&fmt=webp');
    expect(res.status).toBe(200);
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect(meta.width).toBe(200);
  });

  it('never upscales past the source', async () => {
    const res = await get('/api/share/abc123/preview?w=1200&fmt=webp');
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect(meta.width).toBe(600);
  });

  it('serves the canvas working tier at its own width, not clamped to 1200', async () => {
    // The canvas editor loads exactly this variant for live rendering. The
    // 600px fixture cannot distinguish the widths by pixel size
    // (withoutEnlargement), so the ETag — which carries the accepted width —
    // is the assertion.
    const res = await get('/api/share/abc123/preview?w=2160&fmt=webp');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/webp');
    expect(res.headers.get('etag')).toBe(
      `"${Math.floor(Date.parse(CREATED) / 1000).toString(36)}-w2160-webp"`
    );
  });

  it.each([
    // 410, not 404: a share that is gone is gone, and <img> retries cannot read
    // a body to find that out. A file that has not landed yet stays 404 below.
    ['a missing share', null, 410],
    ['a failed conversion', imageShare({ status: 'failed' }), 500],
  ])('reports %s', async (_label, share, status) => {
    getShareByToken.mockResolvedValue(share);
    expect((await get('/api/share/abc123/preview')).status).toBe(status);
  });

  it('keeps 404 for a share whose bytes have not landed yet', async () => {
    // The upload race: the row exists and is listed, the file is still being
    // written. Distinct from the 410 above precisely so the client retries this
    // one and gives up on that one.
    getShareByToken.mockResolvedValue(imageShare({ file_path: 'unwritten' }));
    expect((await get('/api/share/abc123/preview')).status).toBe(404);
  });

  it('keeps answering 202 while a share is still processing', async () => {
    // Kept as-is deliberately: the web share page reads this JSON to poll.
    // /api/thumbs answers 404 instead, because an <img> cannot read a body.
    getShareByToken.mockResolvedValue(imageShare({ status: 'processing' }));
    const res = await get('/api/share/abc123/preview');
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ status: 'processing' });
  });
});

describe('GET /:shareToken/thumbnail', () => {
  beforeEach(() => {
    getShareByToken.mockResolvedValue(imageShare({ thumbnail_path: 'abc123/thumbnail.jpg' }));
  });

  it('drops immutable for the same reason /preview did', async () => {
    const res = await get('/api/share/abc123/thumbnail');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).not.toContain('immutable');
    expect(res.headers.get('etag')).toBe(
      `"${Math.floor(Date.parse(CREATED) / 1000).toString(36)}"`
    );
  });

  it('revalidates to 304 when nothing changed', async () => {
    const first = await get('/api/share/abc123/thumbnail');
    const res = await get('/api/share/abc123/thumbnail', {
      headers: { 'If-None-Match': first.headers.get('etag') as string },
    });
    expect(res.status).toBe(304);
  });

  it('changes the ETag after an edit rewrites thumbnail.jpg in place', async () => {
    const before = await get('/api/share/abc123/thumbnail');
    getShareByToken.mockResolvedValue(
      imageShare({
        thumbnail_path: 'abc123/thumbnail.jpg',
        image_metadata: { updatedAt: '2026-08-02T09:00:00.000Z' },
      })
    );
    const after = await get('/api/share/abc123/thumbnail');
    expect(after.headers.get('etag')).not.toBe(before.headers.get('etag'));
  });
});

/**
 * Share links expire; image paths do not.
 *
 * The asymmetry is the whole design and the easiest thing to "tidy up" into an
 * outage: `/preview`, `/thumbnail` and `/stream` are not share links, they are
 * how the Mediathek, the workplace strip, the Studio galleries, the canvas
 * editor and the candidate-site builder fetch every image in the product. A
 * deadline on those blanks the product for everyone, including the owner, and
 * it would do so quietly — 30 days after a deploy nobody would still connect to.
 */
describe('share link expiry', () => {
  const PAST = '2026-01-01T00:00:00.000Z';
  const FUTURE = '2999-01-01T00:00:00.000Z';
  const OWNER = 'owner-1';
  const expired = (o: Record<string, unknown> = {}) =>
    imageShare({ user_id: OWNER, expires_at: PAST, ...o });

  it('answers the share page with 410 once the link is past its date', async () => {
    getShareByToken.mockResolvedValue(expired());
    const res = await get('/api/share/abc123');
    expect(res.status).toBe(410);
    expect((await res.json()).error).toBe('Dieser Link ist abgelaufen.');
  });

  it('keeps the transfer wording for the feature that introduced the column', async () => {
    getShareByToken.mockResolvedValue(expired({ media_type: 'transfer' }));
    const res = await get('/api/share/abc123');
    expect((await res.json()).error).toBe('Dieser Transfer-Link ist abgelaufen.');
  });

  it('does not count a view on a dead link', async () => {
    getShareByToken.mockResolvedValue(expired());
    await get('/api/share/abc123');
    expect(recordView).not.toHaveBeenCalled();
  });

  it('still serves the owner their own expired share', async () => {
    getShareByToken.mockResolvedValue(expired());
    const res = await get('/api/share/abc123', { headers: { 'x-test-user': OWNER } });
    expect(res.status).toBe(200);
  });

  it('does not let a different signed-in account past the date', async () => {
    getShareByToken.mockResolvedValue(expired());
    const res = await get('/api/share/abc123', { headers: { 'x-test-user': 'somebody-else' } });
    expect(res.status).toBe(410);
  });

  it('serves a share whose date has not arrived', async () => {
    getShareByToken.mockResolvedValue(imageShare({ user_id: OWNER, expires_at: FUTURE }));
    expect((await get('/api/share/abc123')).status).toBe(200);
  });

  it('serves a row the backfill has not reached — NULL is not expired', async () => {
    getShareByToken.mockResolvedValue(imageShare({ user_id: OWNER, expires_at: null }));
    expect((await get('/api/share/abc123')).status).toBe(200);
  });

  it('reports the deadline for an image, not just for transfers', async () => {
    getShareByToken.mockResolvedValue(imageShare({ user_id: OWNER, expires_at: FUTURE }));
    const body = (await (await get('/api/share/abc123')).json()) as {
      share: { expiresAt: string | null };
    };
    expect(body.share.expiresAt).toBe(FUTURE);
  });

  it('refuses the download of a dead link', async () => {
    getShareByToken.mockResolvedValue(expired());
    expect((await get('/api/share/abc123/download')).status).toBe(410);
  });

  it('keeps a Studio gallery file reachable past the date, as a plain XHR download', async () => {
    const xhr = { headers: { 'x-test-user': 'somebody-else' } };
    getShareByToken.mockResolvedValue(expired({ upload_source: 'studio-asset' }));
    expect((await get('/api/share/abc123/download', xhr)).status).toBe(200);

    getShareByToken.mockResolvedValue(expired({ upload_source: 'canvas-editor' }));
    expect((await get('/api/share/abc123/download', xhr)).status).toBe(410);
  });

  // Canvases store their images as /download URLs; a collaborator's canvas
  // must not go blank when the image's share link passes its date.
  describe('an image render through the download link', () => {
    const render = { headers: { 'sec-fetch-dest': 'image', 'x-test-user': 'somebody-else' } };

    it('keeps serving the image past the date', async () => {
      getShareByToken.mockResolvedValue(expired());
      const res = await get('/api/share/abc123/download', render);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
    });

    it('does not count as a download', async () => {
      getShareByToken.mockResolvedValue(imageShare({ user_id: OWNER, expires_at: FUTURE }));
      expect((await get('/api/share/abc123/download', render)).status).toBe(200);
      expect(recordDownload).not.toHaveBeenCalled();
    });

    it('still counts a real download', async () => {
      getShareByToken.mockResolvedValue(imageShare({ user_id: OWNER, expires_at: FUTURE }));
      await get('/api/share/abc123/download', { headers: { 'x-test-user': 'somebody-else' } });
      expect(recordDownload).toHaveBeenCalledTimes(1);
    });

    it('keeps the share page of a dead link closed to an image request', async () => {
      getShareByToken.mockResolvedValue(expired());
      expect((await get('/api/share/abc123', render)).status).toBe(410);
      expect(recordView).not.toHaveBeenCalled();
    });

    it('keeps a dead transfer link dead, whatever the request claims to be', async () => {
      getShareByToken.mockResolvedValue(expired({ media_type: 'transfer' }));
      expect((await get('/api/share/abc123/download', render)).status).toBe(410);
    });
  });

  it.each(['preview?w=200&fmt=webp', 'thumbnail'])(
    'keeps serving /%s past the date — these are image paths, not share links',
    async (route) => {
      getShareByToken.mockResolvedValue(expired({ thumbnail_path: 'abc123/thumbnail.jpg' }));
      expect((await get(`/api/share/abc123/${route}`)).status).toBe(200);
    }
  );

  it('keeps streaming video past the date, for the same reason', async () => {
    getShareByToken.mockResolvedValue(
      expired({ media_type: 'video', file_path: 'video', mime_type: 'video/mp4' })
    );
    expect((await get('/api/share/abc123/stream')).status).toBe(200);
  });
});

describe('a Sticker/Hintergrund moderation removed', () => {
  const owner = { headers: { 'x-test-user': 'owner-1' } };
  const studio = (over: Record<string, unknown> = {}) =>
    imageShare({
      id: 'media-1',
      user_id: 'owner-1',
      upload_source: 'studio-asset',
      thumbnail_path: 'abc123/thumbnail.jpg',
      ...over,
    });

  it.each(['download', 'preview?w=200&fmt=webp', 'preview'])(
    'answers /%s with 410 — for the owner too',
    async (route) => {
      removedMedia.add('media-1');
      getShareByToken.mockResolvedValue(studio());
      const res = await get(`/api/share/abc123/${route}`, owner);
      expect(res.status).toBe(410);
      expect(await res.json()).toMatchObject({
        error: 'Dieses Bild wurde von der Moderation entfernt.',
      });
    }
  );

  it('hides its thumbnail', async () => {
    removedMedia.add('media-1');
    getShareByToken.mockResolvedValue(studio());
    expect((await get('/api/share/abc123/thumbnail', owner)).status).toBe(404);
  });

  it.each(['download', 'preview?w=200&fmt=webp', 'thumbnail'])(
    'keeps serving /%s while it is only hidden or after an admin restore',
    async (route) => {
      getShareByToken.mockResolvedValue(studio());
      expect((await get(`/api/share/abc123/${route}`, owner)).status).toBe(200);
    }
  );

  describe('for an instance admin', () => {
    const admin = { headers: { 'x-test-user': 'admin-1' } };
    beforeEach(() => {
      adminIds.add('admin-1');
      removedMedia.add('media-1');
      getShareByToken.mockResolvedValue(studio());
    });

    it.each(['download', 'preview?w=200&fmt=webp', 'preview', 'thumbnail'])(
      'still serves /%s, kept out of shared caches',
      async (route) => {
        const res = await get(`/api/share/abc123/${route}`, admin);
        expect(res.status).toBe(200);
        if (route !== 'download')
          expect(res.headers.get('cache-control')).toBe('private, no-store');
      }
    );

    // A streamed clip is otherwise revalidated (`no-cache` + ETag), which still
    // lets the browser keep the bytes on disk — not for removed media.
    it('streams a removed clip without letting the browser keep it', async () => {
      getShareByToken.mockResolvedValue(
        studio({ media_type: 'video', file_path: 'video', mime_type: 'video/mp4' })
      );
      const res = await get('/api/share/abc123/stream', admin);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('etag')).toBeNull();
      await res.arrayBuffer();
    });

    it.each([
      ['the owner', owner],
      ['someone else', { headers: { 'x-test-user': 'other-1' } }],
      ['an anonymous viewer', {}],
    ])('keeps it blocked for %s', async (_who, init) => {
      expect((await get('/api/share/abc123/download', init)).status).toBe(410);
      expect((await get('/api/share/abc123/preview', init)).status).toBe(410);
      expect((await get('/api/share/abc123/thumbnail', init)).status).toBe(404);
    });
  });

  it('never asks the database about a share that is no gallery file', async () => {
    removedMedia.add('media-1');
    getShareByToken.mockResolvedValue(imageShare({ id: 'media-1', upload_source: 'upload' }));
    expect((await get('/api/share/abc123/preview')).status).toBe(200);
    expect(dbQuery).not.toHaveBeenCalled();
  });
});
