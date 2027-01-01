import { trashKindSchema } from '@gruenerator/contracts';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: vi.fn() }),
}));

const listTrashedNotebookCollections = vi.fn();
const purgeNotebookCollection = vi.fn();
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    listTrashedNotebookCollections = listTrashedNotebookCollections;
    purgeNotebookCollection = purgeNotebookCollection;
  },
}));

const deleteLikesForEntity = vi.fn();
vi.mock('../entityLikes/EntityLikesService.js', () => ({ deleteLikesForEntity }));

const getTrashedShare = vi.fn();
const trashShare = vi.fn();
vi.mock('../sharedMediaService.js', () => ({
  getSharedMediaService: () => ({ getTrashedShare, trashShare }),
}));

const closeCollabRooms = vi.fn();
vi.mock('../collab/hocuspocusInternal.js', () => ({ closeCollabRooms }));

const getTrashedOwnedRow = vi.fn();
const trashOwnedRow = vi.fn();
vi.mock('./ownedRowTrash.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getTrashedOwnedRow: (...a: unknown[]) => getTrashedOwnedRow(...a),
  trashOwnedRow: (...a: unknown[]) => trashOwnedRow(...a),
}));

const requireSiteRole = vi.fn();
vi.mock('../sites/siteAccess.js', () => ({
  requireSiteRole: (...a: unknown[]) => requireSiteRole(...a),
}));

const { TRASH_KINDS, TRASH_RETENTION_DAYS, purgeAtFor, toTrashItem, trashHandlerFor } =
  await import('./trashRegistry.js');
const { compareTrashKey, decodeTrashCursor, encodeTrashCursor, trashKeysetWhere } =
  await import('./trashCursor.js');

describe('purgeAt', () => {
  it('is deletedAt plus the retention period, computed on the server', () => {
    expect(TRASH_RETENTION_DAYS).toBe(30);
    const deletedAt = new Date('2026-09-28T21:15:30.456Z');
    expect(purgeAtFor(deletedAt).toISOString()).toBe('2026-10-28T21:15:30.456Z');
  });

  it('is carried on every item', () => {
    const item = toTrashItem({
      kind: 'collaborative_document',
      id: 'doc-1',
      title: 'Antrag',
      subtype: 'sheets',
      deletedAt: new Date('2026-01-31T00:00:00.000Z'),
    });
    expect(item).toEqual({
      kind: 'collaborative_document',
      id: 'doc-1',
      title: 'Antrag',
      subtype: 'sheets',
      deletedAt: '2026-01-31T00:00:00.000Z',
      deletedBeforeTrash: false,
      purgeAt: '2026-03-02T00:00:00.000Z',
    });
  });
});

describe('trash cursor', () => {
  it('round-trips', () => {
    const cursor = { deletedAt: '2026-09-28T21:15:30.456Z', id: 'b7c1-…' };
    expect(decodeTrashCursor(encodeTrashCursor(cursor))).toEqual(cursor);
  });

  it('rejects garbage instead of paging from an arbitrary place', () => {
    expect(decodeTrashCursor('not-base64-json')).toBeNull();
    expect(decodeTrashCursor(Buffer.from('{"id":"x"}').toString('base64url'))).toBeNull();
    expect(
      decodeTrashCursor(Buffer.from('{"id":"x","deletedAt":"gestern"}').toString('base64url'))
    ).toBeNull();
  });

  it('orders newest deletion first, then id ascending — the same key the SQL uses', () => {
    const rows = [
      { deletedAt: '2026-09-01T10:00:00.000Z', id: 'b' },
      { deletedAt: '2026-09-02T10:00:00.000Z', id: 'z' },
      { deletedAt: '2026-09-01T10:00:00.000Z', id: 'a' },
    ];
    expect([...rows].sort(compareTrashKey).map((r) => r.id)).toEqual(['z', 'a', 'b']);

    const params: unknown[] = [];
    const where = trashKeysetWhere('deleted_at', 'id', rows[0], params);
    expect(where).toContain("date_trunc('milliseconds', deleted_at) < $1::timestamptz");
    expect(where).toContain('id::text COLLATE "C" > $2');
    expect(params).toEqual(['2026-09-01T10:00:00.000Z', 'b']);
    expect(trashKeysetWhere('deleted_at', 'id', null, [])).toBe('TRUE');
  });
});

describe('TRASH_KINDS', () => {
  it('has the full handler for every kind the contract knows, and no other', () => {
    expect(Object.keys(TRASH_KINDS).sort()).toEqual([...trashKindSchema.options].sort());
    for (const kind of trashKindSchema.options) {
      const handler = trashHandlerFor(kind);
      for (const method of [
        'listTrashed',
        'getTrashed',
        'trash',
        'restore',
        'purge',
        'listExpired',
      ] as const) {
        expect(typeof handler[method], `${kind}.${method}`).toBe('function');
      }
    }
  });
});

describe('user_site handler', () => {
  const ID = 'ABCDEF12-0000-4000-8000-000000000001';

  it('closes the lower-cased site room after a trash, and not after a refusal', async () => {
    closeCollabRooms.mockReset().mockResolvedValue(undefined);
    requireSiteRole.mockResolvedValueOnce({ role: 'admin', groupId: null, creatorId: 'u1' });
    expect(await trashHandlerFor('user_site').trash('u1', ID)).toBe('ok');
    expect(requireSiteRole).toHaveBeenCalledWith(ID, 'u1', 'admin');
    // Not awaited by the delete: the rooms are looked up first.
    await vi.waitFor(() =>
      expect(closeCollabRooms).toHaveBeenCalledWith([`site-${ID.toLowerCase()}`])
    );

    closeCollabRooms.mockClear();
    requireSiteRole.mockResolvedValueOnce('forbidden');
    expect(await trashHandlerFor('user_site').trash('u1', ID)).toBe('forbidden');
    expect(closeCollabRooms).not.toHaveBeenCalled();
  });
});

describe('notebook handler', () => {
  const notebook = (id: string, deletedAt: string) => ({
    id,
    name: `Notebook ${id}`,
    user_id: 'user-1',
    deleted_at: deletedAt,
  });

  it('pages Qdrant results in memory by the shared trash key', async () => {
    listTrashedNotebookCollections.mockResolvedValue([
      notebook('b', '2026-09-20T10:00:00.000Z'),
      notebook('c', '2026-09-21T10:00:00.000Z'),
      notebook('a', '2026-09-20T10:00:00.000Z'),
    ]);
    const handler = trashHandlerFor('notebook')!;

    const first = await handler.listTrashed('user-1', { limit: 2, before: null });
    expect(first.map((i) => i.id)).toEqual(['c', 'a']);

    const last = first[first.length - 1];
    const next = await handler.listTrashed('user-1', {
      limit: 2,
      before: { deletedAt: last.deletedAt, id: last.id },
    });
    expect(next.map((i) => i.id)).toEqual(['b']);
    expect(next[0]).toMatchObject({ kind: 'notebook', title: 'Notebook b', subtype: null });
  });

  it('purge takes the likes along, but only once the notebook is really gone (#3850)', async () => {
    const handler = trashHandlerFor('notebook')!;

    purgeNotebookCollection.mockResolvedValueOnce(false);
    expect(await handler.purge('nb-1', null)).toBe(false);
    expect(deleteLikesForEntity).not.toHaveBeenCalled();

    purgeNotebookCollection.mockResolvedValueOnce(true);
    expect(await handler.purge('nb-1', null)).toBe(true);
    expect(deleteLikesForEntity).toHaveBeenCalledWith('notebook', 'nb-1');
  });
});

describe('shared_media handler', () => {
  it('keys a share by its token and falls back to the file name for the title', async () => {
    getTrashedShare.mockResolvedValue({
      share_token: 'tok-1',
      title: '  ',
      original_filename: 'foto.png',
      media_type: 'image',
      deleted_at: new Date('2026-09-20T10:00:00.000Z'),
    });
    expect(await trashHandlerFor('shared_media')!.getTrashed('user-1', 'tok-1')).toMatchObject({
      kind: 'shared_media',
      id: 'tok-1',
      title: 'foto.png',
      subtype: 'image',
    });

    getTrashedShare.mockResolvedValue('forbidden');
    expect(await trashHandlerFor('shared_media')!.getTrashed('user-2', 'tok-1')).toBe('forbidden');
  });

  it('refuses a Sticker/Hintergrund file: its gallery item is what gets trashed', async () => {
    trashShare.mockResolvedValue('studio_asset');
    expect(await trashHandlerFor('shared_media')!.trash('user-1', 'tok-1')).toBe('forbidden');
  });
});

describe('studio_asset handler', () => {
  it('names the kind and falls back to a per-kind title', async () => {
    const row = { id: 'a-1', deleted_at: new Date('2026-10-14T10:00:00.000Z'), user_id: 'u-1' };
    getTrashedOwnedRow.mockResolvedValue({ ...row, title: ' ', kind: 'background' });
    expect(await trashHandlerFor('studio_asset')!.getTrashed('u-1', 'a-1')).toMatchObject({
      title: 'Unbenannter Hintergrund',
      subtype: 'background',
    });

    getTrashedOwnedRow.mockResolvedValue({ ...row, title: 'Herz', kind: 'sticker' });
    expect(await trashHandlerFor('studio_asset')!.getTrashed('u-1', 'a-1')).toMatchObject({
      title: 'Herz',
      subtype: 'sticker',
    });
  });
});
