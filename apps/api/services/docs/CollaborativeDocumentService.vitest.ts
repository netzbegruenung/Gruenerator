import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Every side effect of a purge lands in this one ordered log. */
const {
  effects,
  deleteStoredFile,
  deleteReplacedThumbnailShare,
  purgeDocThread,
  reportBackgroundError,
  closeCollabRooms,
} = vi.hoisted(() => {
  const log: string[] = [];
  return {
    effects: log,
    deleteStoredFile: vi.fn((name: string) => {
      log.push(`unlink ${name}`);
      return Promise.resolve();
    }),
    deleteReplacedThumbnailShare: vi.fn((url: string) => {
      log.push(`thumbnail ${url}`);
      return Promise.resolve();
    }),
    purgeDocThread: vi.fn((threadId: string, _runQuery?: unknown) => {
      log.push(`purge thread ${threadId}`);
      return Promise.resolve(true);
    }),
    reportBackgroundError: vi.fn(),
    closeCollabRooms: vi.fn(),
  };
});

vi.mock('../../routes/boards/boardAttachmentStorage.js', () => ({ deleteStoredFile }));
vi.mock('../canvas/canvasRepository.js', () => ({ deleteReplacedThumbnailShare }));
vi.mock('../../routes/chat/services/threadTrashService.js', () => ({ purgeDocThread }));
vi.mock('../../utils/reportBackgroundError.js', () => ({ reportBackgroundError }));
vi.mock('../collab/hocuspocusInternal.js', () => ({ closeCollabRooms }));
const removeDocumentFiles = vi.hoisted(() => vi.fn(async (_id: string) => undefined));
vi.mock('../pdfEditor/pdfStorage.js', () => ({ removeDocumentFiles }));
const removeCollabIndex = vi.hoisted(() => vi.fn(async (_id: string) => undefined));
vi.mock('./collabSearchIndex.js', () => ({ removeCollabIndex }));
// `canWriteDocument` asks the database itself: the project shares, then the Website role.
const accessQuery = vi.hoisted(() => vi.fn(async (_sql: string): Promise<unknown[]> => []));
// `trashCollaborativeDocument` opens its own transaction; each test says what it sees.
const trashDb = vi.hoisted(() => ({
  run: null as ((sql: string, params?: unknown[]) => Promise<unknown[]>) | null,
}));
vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: accessQuery,
    transaction: (work: (client: unknown) => Promise<unknown>) =>
      work({
        query: async (sql: string, params?: unknown[]) => ({
          rows: await trashDb.run!(sql, params),
        }),
      }),
  }),
}));

import {
  checkEditAccess,
  getTrashedCollaborativeDocument,
  listTrashedCollaborativeDocuments,
  purgeCollaborativeDocument,
  restoreCollaborativeDocument,
  trashCollaborativeDocument,
  updateCollaborativeDocument,
  type QueryRunner,
} from './CollaborativeDocumentService.js';

const DOCS_ONLY = ['blank', 'docs', 'sheets', 'presentations'];
const OWNER = 'user-owner';
const EDITOR = 'user-editor';
const VIEWER = 'user-viewer';
const STRANGER = 'user-stranger';

const doc = (overrides: Record<string, unknown> = {}) => ({
  id: 'doc-1',
  created_by: OWNER,
  permissions: null,
  ...overrides,
});

/**
 * Mock query runner routing by SQL shape. `select` answers the initial
 * document lookup (empty ⇒ not found) and `update` the RETURNING row.
 * Records calls for assertions.
 */
function makeRunner(opts: { select?: unknown[]; update?: unknown[] }): {
  run: QueryRunner;
  calls: string[];
} {
  const calls: string[] = [];
  const run = (async (sql: string) => {
    calls.push(sql);
    if (sql.trimStart().startsWith('UPDATE')) return opts.update ?? [];
    if (sql.includes('FROM site_posts')) return [];
    return opts.select ?? [];
  }) as QueryRunner;
  trashDb.run = run;
  return { run, calls };
}

describe('checkEditAccess', () => {
  it('returns not_found when the row is absent (or subtype out of scope)', async () => {
    const { run } = makeRunner({ select: [] });
    expect(await checkEditAccess(run, 'doc-1', OWNER, DOCS_ONLY)).toEqual({ status: 'not_found' });
  });

  it('allows the creator', async () => {
    const { run } = makeRunner({ select: [doc()] });
    const res = await checkEditAccess(run, 'doc-1', OWNER, DOCS_ONLY);
    expect(res).toMatchObject({ status: 'ok', isOwner: true });
  });

  it('allows a direct editor but not a viewer', async () => {
    const editorRunner = makeRunner({
      select: [doc({ created_by: STRANGER, permissions: { [EDITOR]: { level: 'editor' } } })],
    });
    expect(await checkEditAccess(editorRunner.run, 'doc-1', EDITOR, DOCS_ONLY)).toMatchObject({
      status: 'ok',
      isOwner: false,
    });

    const viewerRunner = makeRunner({
      select: [doc({ created_by: STRANGER, permissions: { [VIEWER]: { level: 'viewer' } } })],
    });
    expect(await checkEditAccess(viewerRunner.run, 'doc-1', VIEWER, DOCS_ONLY)).toEqual({
      status: 'forbidden',
    });
  });

  it('allows a group member with write permission', async () => {
    const { run } = makeRunner({ select: [doc({ created_by: STRANGER, permissions: {} })] });
    accessQuery.mockImplementationOnce(async () => [{ doc_write: true, via_document: true }]);
    expect(await checkEditAccess(run, 'doc-1', STRANGER, DOCS_ONLY)).toMatchObject({
      status: 'ok',
    });
  });
});

describe('updateCollaborativeDocument', () => {
  const shared = doc({
    created_by: STRANGER,
    folder_id: 'folder-1',
    permissions: { [EDITOR]: { level: 'editor' } },
  });
  const update = async (
    userId: string,
    fields: Parameters<typeof updateCollaborativeDocument>[4]
  ) => {
    const { run, calls } = makeRunner({ select: [shared], update: [shared] });
    const res = await updateCollaborativeDocument(run, 'doc-1', userId, DOCS_ONLY, fields);
    return { status: res.status, updated: calls.some((sql) => sql.startsWith('UPDATE')) };
  };

  it.each([
    ['moves it', { folder_id: 'folder-2' }],
    ['takes it out of its folder', { folder_id: null }],
    ['moves it along with a new title', { title: 'Neu', folder_id: 'folder-2' }],
  ])('refuses an editor who %s, writing nothing', async (_name, fields) => {
    expect(await update(EDITOR, fields)).toEqual({ status: 'forbidden', updated: false });
  });

  it('lets an editor rename, also with the unchanged folder sent along', async () => {
    expect(await update(EDITOR, { title: 'Neu' })).toEqual({ status: 'ok', updated: true });
    expect(await update(EDITOR, { title: 'Neu', folder_id: 'folder-1' })).toEqual({
      status: 'ok',
      updated: true,
    });
  });

  it('lets the owner move it', async () => {
    expect(await update(STRANGER, { folder_id: 'folder-2' })).toEqual({
      status: 'ok',
      updated: true,
    });
  });

  it('propagates forbidden without issuing an UPDATE', async () => {
    const { run, calls } = makeRunner({
      select: [doc({ created_by: STRANGER, permissions: { [VIEWER]: { level: 'viewer' } } })],
    });
    const res = await updateCollaborativeDocument(run, 'doc-1', VIEWER, DOCS_ONLY, { title: 'x' });
    expect(res.status).toBe('forbidden');
    expect(calls.some((s) => s.trimStart().startsWith('UPDATE'))).toBe(false);
  });

  it('renames and returns the updated row', async () => {
    const { run, calls } = makeRunner({
      select: [doc()],
      update: [doc({ title: 'Renamed' })],
    });
    const res = await updateCollaborativeDocument(run, 'doc-1', OWNER, DOCS_ONLY, {
      title: 'Renamed',
    });
    expect(res).toEqual({ status: 'ok', document: doc({ title: 'Renamed' }) });
    expect(calls.some((s) => s.includes('title = $1'))).toBe(true);
  });
});

describe('trashCollaborativeDocument', () => {
  it('rejects a foreign board via the docs scope (row filtered out ⇒ not_found)', async () => {
    // A board id queried under DOCS_ONLY subtypes matches no row — this is the
    // guard that keeps the /docs route from deleting boards/canvas.
    const { calls } = makeRunner({ select: [] });
    expect(await trashCollaborativeDocument('board-1', OWNER, DOCS_ONLY)).toEqual({
      status: 'not_found',
    });
    expect(calls.some((s) => s.trimStart().startsWith('UPDATE'))).toBe(false);
  });

  it('forbids a non-owner (editor) from deleting', async () => {
    makeRunner({
      select: [{ created_by: STRANGER, permissions: { [EDITOR]: { level: 'editor' } } }],
    });
    expect(await trashCollaborativeDocument('doc-1', EDITOR, DOCS_ONLY)).toEqual({
      status: 'forbidden',
    });
  });

  it('moves the document to the trash for the owner', async () => {
    const { calls } = makeRunner({ select: [{ created_by: OWNER, permissions: null }] });
    expect(await trashCollaborativeDocument('doc-1', OWNER, DOCS_ONLY)).toEqual({
      status: 'ok',
    });
    expect(calls.some((s) => s.includes('is_deleted = true, deleted_at = now()'))).toBe(true);
  });
});

/**
 * A single-row stand-in for `collaborative_documents` that honours the WHERE
 * clauses the trash functions rely on, so the lifecycle is observed on state,
 * not on SQL strings.
 */
function makeTrashTable(initial: { created_by: string; permissions?: unknown }) {
  const row = {
    id: 'doc-1',
    title: 'Antrag',
    document_subtype: 'docs',
    created_by: initial.created_by,
    permissions: initial.permissions ?? null,
    is_deleted: false,
    deleted_at: null as Date | null,
  };
  const run = (async (sql: string) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.startsWith('SELECT created_by, permissions') && s.includes('is_deleted = false')) {
      return row.is_deleted ? [] : [row];
    }
    if (s.startsWith('SELECT id, title') && s.includes('deleted_at IS NOT NULL')) {
      return row.deleted_at ? [{ ...row }] : [];
    }
    if (s.startsWith('UPDATE collaborative_documents SET is_deleted = true, deleted_at = now()')) {
      if (!row.is_deleted) Object.assign(row, { is_deleted: true, deleted_at: new Date() });
      return [];
    }
    if (s.startsWith('UPDATE collaborative_documents SET is_deleted = false, deleted_at = NULL')) {
      if (row.deleted_at) Object.assign(row, { is_deleted: false, deleted_at: null });
      return [];
    }
    if (s.includes('FROM site_posts')) return [];
    throw new Error(`unexpected SQL: ${s}`);
  }) as QueryRunner;
  trashDb.run = run;
  return { row, run };
}

describe('trashCollaborativeDocument and open collaboration connections', () => {
  beforeEach(() => {
    closeCollabRooms.mockReset().mockResolvedValue(undefined);
  });

  it('closes the room once the document is in the trash', async () => {
    const { row, run } = makeTrashTable({ created_by: OWNER });
    let trashedWhenClosed: boolean | null = null;
    closeCollabRooms.mockImplementation(async () => {
      trashedWhenClosed = row.is_deleted;
    });

    expect(await trashCollaborativeDocument('doc-1', OWNER, null)).toEqual({ status: 'ok' });

    expect(closeCollabRooms).toHaveBeenCalledWith(['doc-1']);
    // After the write: a client that reconnects is refused.
    expect(trashedWhenClosed).toBe(true);
  });

  it('drops the document from the search index once it is trashed', async () => {
    removeCollabIndex.mockClear();
    makeTrashTable({ created_by: OWNER });
    await trashCollaborativeDocument('doc-1', OWNER, null);
    await vi.waitFor(() => expect(removeCollabIndex).toHaveBeenCalledWith('doc-1'));
  });

  it('closes nothing when the trash is refused', async () => {
    makeRunner({ select: [{ created_by: STRANGER, permissions: null }] });
    expect(await trashCollaborativeDocument('doc-1', EDITOR, null)).toEqual({
      status: 'forbidden',
    });
    makeRunner({ select: [] });
    expect(await trashCollaborativeDocument('doc-1', OWNER, null)).toEqual({
      status: 'not_found',
    });
    expect(closeCollabRooms).not.toHaveBeenCalled();
  });
});

describe('trash lifecycle', () => {
  it('trash sets both columns, restore clears both', async () => {
    const { row, run } = makeTrashTable({ created_by: OWNER });

    expect(await trashCollaborativeDocument('doc-1', OWNER, null)).toEqual({ status: 'ok' });
    expect(row.is_deleted).toBe(true);
    expect(row.deleted_at).toBeInstanceOf(Date);

    const restored = await restoreCollaborativeDocument(run, 'doc-1', OWNER);
    expect(restored).toMatchObject({ status: 'ok', row: { id: 'doc-1', title: 'Antrag' } });
    expect(row.is_deleted).toBe(false);
    expect(row.deleted_at).toBeNull();
  });

  it('restore and trash lookup use the delete rights: an editor may do neither', async () => {
    const { row, run } = makeTrashTable({
      created_by: STRANGER,
      permissions: { [EDITOR]: { level: 'editor' }, [OWNER]: { level: 'owner' } },
    });
    expect(await trashCollaborativeDocument('doc-1', EDITOR, null)).toEqual({
      status: 'forbidden',
    });
    // A permission-level owner may trash although someone else created the doc.
    expect(await trashCollaborativeDocument('doc-1', OWNER, null)).toEqual({ status: 'ok' });

    expect(await restoreCollaborativeDocument(run, 'doc-1', EDITOR)).toEqual({
      status: 'forbidden',
    });
    expect(await getTrashedCollaborativeDocument(run, 'doc-1', EDITOR)).toEqual({
      status: 'forbidden',
    });
    expect(row.is_deleted).toBe(true);
  });

  it('restore of a live document is not_found and writes nothing', async () => {
    const { row, run } = makeTrashTable({ created_by: OWNER });
    expect(await restoreCollaborativeDocument(run, 'doc-1', OWNER)).toEqual({
      status: 'not_found',
    });
    expect(row.is_deleted).toBe(false);
  });
});

describe('listTrashedCollaborativeDocuments', () => {
  it('pages after the cursor with the owner predicate and the millisecond key', async () => {
    const seen: Array<{ sql: string; params: unknown[] }> = [];
    const run = (async (sql: string, params?: unknown[]) => {
      seen.push({ sql, params: params ?? [] });
      return [];
    }) as QueryRunner;

    await listTrashedCollaborativeDocuments(run, OWNER, {
      limit: 21,
      before: { deletedAt: '2026-09-01T10:00:00.123Z', id: 'doc-9' },
    });

    const [{ sql, params }] = seen;
    expect(sql).toContain('deleted_at IS NOT NULL');
    expect(sql).toContain("permissions -> $1 ->> 'level' = 'owner'");
    expect(sql).toContain("date_trunc('milliseconds', deleted_at) < $2::timestamptz");
    expect(params).toEqual([OWNER, '2026-09-01T10:00:00.123Z', 'doc-9', 21]);
  });
});

describe('purgeCollaborativeDocument', () => {
  beforeEach(() => {
    effects.length = 0;
    deleteStoredFile.mockClear();
    deleteReplacedThumbnailShare.mockClear();
    purgeDocThread.mockClear();
    reportBackgroundError.mockClear();
  });

  /** Records every statement into `effects`; `deleted` is what the conditional DELETE returns. */
  function purgeRunner(opts: { deleted: unknown[]; failOn?: string }): QueryRunner {
    return (async (sql: string) => {
      const s = sql.replace(/\s+/g, ' ').trim();
      effects.push(s.split(' WHERE ')[0]);
      if (opts.failOn && s.includes(opts.failOn)) throw new Error(`boom ${opts.failOn}`);
      if (s.startsWith('SELECT stored_filename')) {
        return [{ stored_filename: 'a.pdf' }, { stored_filename: 'b.png' }];
      }
      if (s.startsWith('SELECT thumbnail_url')) {
        return [{ thumbnail_url: '/api/share/tok-1/download' }];
      }
      if (s.startsWith('SELECT id FROM chat_threads')) return [{ id: 'thread-1' }];
      if (s.startsWith('DELETE FROM collaborative_documents')) return opts.deleted;
      return [];
    }) as QueryRunner;
  }

  it('reads handles, deletes the row conditionally, then clears every side store in order', async () => {
    const cutoff = new Date('2026-08-29T00:00:00Z');
    const seen: unknown[][] = [];
    const base = purgeRunner({ deleted: [{ id: 'doc-1' }] });
    const run = (async (sql: string, params?: unknown[]) => {
      if (sql.includes('DELETE FROM collaborative_documents')) {
        seen.push(params ?? []);
        expect(sql).toContain('deleted_at IS NOT NULL');
        expect(sql).toContain('deleted_at < $2');
        expect(sql).toContain('RETURNING id');
      }
      return base(sql, params);
    }) as QueryRunner;

    expect(await purgeCollaborativeDocument(run, 'doc-1', cutoff)).toBe(true);
    expect(removeCollabIndex).toHaveBeenCalledWith('doc-1');
    expect(seen).toEqual([['doc-1', cutoff]]);
    expect(purgeDocThread).toHaveBeenCalledWith('thread-1', run);
    expect(effects).toEqual([
      'SELECT stored_filename FROM board_attachments',
      'SELECT thumbnail_url FROM canvas_documents',
      'SELECT id FROM chat_threads',
      'DELETE FROM collaborative_documents',
      'DELETE FROM yjs_document_updates',
      'DELETE FROM yjs_document_snapshots',
      'DELETE FROM group_content_shares',
      'purge thread thread-1',
      'DELETE FROM board_scheduled_runs',
      'unlink a.pdf',
      'unlink b.png',
      'thumbnail /api/share/tok-1/download',
    ]);
  });

  it('touches no side store when the row was restored meanwhile (0 rows)', async () => {
    expect(await purgeCollaborativeDocument(purgeRunner({ deleted: [] }), 'doc-1', null)).toBe(
      false
    );
    expect(effects).toEqual([
      'SELECT stored_filename FROM board_attachments',
      'SELECT thumbnail_url FROM canvas_documents',
      'SELECT id FROM chat_threads',
      'DELETE FROM collaborative_documents',
    ]);
    expect(purgeDocThread).not.toHaveBeenCalled();
    expect(deleteStoredFile).not.toHaveBeenCalled();
    expect(deleteReplacedThumbnailShare).not.toHaveBeenCalled();
  });

  it('reports a failing side store and still cleans the rest, never rethrowing', async () => {
    const run = purgeRunner({ deleted: [{ id: 'doc-1' }], failOn: 'yjs_document_updates' });

    expect(await purgeCollaborativeDocument(run, 'doc-1', null)).toBe(true);
    expect(reportBackgroundError).toHaveBeenCalledTimes(1);
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ job: 'trash-purge', id: 'doc-1', store: 'yjs_document_updates' })
    );
    expect(effects).toContain('DELETE FROM yjs_document_snapshots');
    expect(effects).toContain('thumbnail /api/share/tok-1/download');
  });
});

describe('purgeCollaborativeDocument — pdf files', () => {
  beforeEach(() => {
    removeDocumentFiles.mockClear();
    reportBackgroundError.mockClear();
  });

  const pdfRunner = (subtype: string) =>
    (async (sql: string) =>
      sql.includes('DELETE FROM collaborative_documents')
        ? [{ id: 'doc-1', document_subtype: subtype }]
        : []) as QueryRunner;

  it('removes the files of a pdf document after the row is gone', async () => {
    expect(await purgeCollaborativeDocument(pdfRunner('pdf'), 'doc-1', null)).toBe(true);
    expect(removeDocumentFiles).toHaveBeenCalledWith('doc-1');
  });

  it('leaves other subtypes alone', async () => {
    await purgeCollaborativeDocument(pdfRunner('docs'), 'doc-1', null);
    expect(removeDocumentFiles).not.toHaveBeenCalled();
  });

  it('reports a failing file removal without throwing', async () => {
    removeDocumentFiles.mockRejectedValueOnce(new Error('disk'));
    expect(await purgeCollaborativeDocument(pdfRunner('pdf'), 'doc-1', null)).toBe(true);
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ store: 'pdf_editor_files', id: 'doc-1' })
    );
  });
});
