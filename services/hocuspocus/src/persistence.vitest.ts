import { gzipSync } from 'zlib';

import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { PostgresPersistence } from './persistence.js';

import type { DbQueryFn } from './types.js';

const DOC_ID = '00000000-0000-0000-0000-000000000001';

function encodeState(text: string): Buffer {
  const ydoc = new Y.Doc();
  ydoc.getMap('test').set('content', text);
  return Buffer.from(Y.encodeStateAsUpdate(ydoc));
}

function gzippedState(text: string): Buffer {
  return gzipSync(encodeState(text));
}

/**
 * Build a snapshot and a later full-state update that evolved from it, so the
 * update deterministically supersedes the snapshot (same client id, higher
 * clock) — exactly how the live `yjs_document_updates` row relates to an older
 * `yjs_document_snapshots` row in production. Encoding them as two independent
 * docs would leave the conflict to be resolved by random client id, which is
 * non-deterministic and not what loadDocument relies on.
 */
function snapshotThenUpdate(
  snapshotText: string,
  updateText: string
): { snapshot: Buffer; update: Buffer } {
  const ydoc = new Y.Doc();
  ydoc.getMap('test').set('content', snapshotText);
  const snapshot = gzipSync(Buffer.from(Y.encodeStateAsUpdate(ydoc)));
  ydoc.getMap('test').set('content', updateText);
  const update = gzipSync(Buffer.from(Y.encodeStateAsUpdate(ydoc)));
  return { snapshot, update };
}

function decodeContent(state: Uint8Array): string {
  const ydoc = new Y.Doc();
  Y.applyUpdate(ydoc, state);
  return ydoc.getMap('test').get('content') as string;
}

interface MockRows {
  snapshots?: { snapshot_data: Buffer; version: number; created_at: string }[];
  updates?: { update_data: Buffer }[];
  init?: { init_data: Buffer }[];
}

/** Minimal DbQueryFn double dispatching on the table referenced in the SQL. */
function mockDb(rows: MockRows): DbQueryFn {
  return async (sql: string, params?: unknown[]) => {
    if (sql.includes('FROM yjs_document_snapshots')) {
      const offset = (params?.[1] as number) ?? 0;
      const row = (rows.snapshots ?? [])[offset];
      return row ? [row as unknown as Record<string, unknown>] : [];
    }
    if (sql.includes('FROM yjs_document_updates')) {
      return (rows.updates ?? []) as unknown as Record<string, unknown>[];
    }
    if (sql.includes('collaborative_documents_init')) {
      return (rows.init ?? []) as unknown as Record<string, unknown>[];
    }
    return [];
  };
}

describe('PostgresPersistence.loadDocument', () => {
  it('returns null for a genuinely new document (no rows anywhere)', async () => {
    const persistence = new PostgresPersistence(mockDb({}));
    await expect(persistence.loadDocument(DOC_ID)).resolves.toBeNull();
  });

  it('loads the latest snapshot plus the current-state row', async () => {
    const { snapshot, update } = snapshotThenUpdate('snapshot-v2', 'live-state');
    const persistence = new PostgresPersistence(
      mockDb({
        snapshots: [{ snapshot_data: snapshot, version: 2, created_at: '2026-01-02' }],
        updates: [{ update_data: update }],
      })
    );
    const state = await persistence.loadDocument(DOC_ID);
    expect(state).not.toBeNull();
    expect(decodeContent(state!)).toBe('live-state');
  });

  it('falls back to an older snapshot when the latest one is corrupted', async () => {
    const persistence = new PostgresPersistence(
      mockDb({
        snapshots: [
          { snapshot_data: Buffer.from('not gzip'), version: 2, created_at: '2026-01-02' },
          { snapshot_data: gzippedState('snapshot-v1'), version: 1, created_at: '2026-01-01' },
        ],
      })
    );
    const state = await persistence.loadDocument(DOC_ID);
    expect(state).not.toBeNull();
    expect(decodeContent(state!)).toBe('snapshot-v1');
  });

  it('recovers from the full-state update row when all snapshots are corrupted', async () => {
    const persistence = new PostgresPersistence(
      mockDb({
        snapshots: [
          { snapshot_data: Buffer.from('not gzip'), version: 1, created_at: '2026-01-01' },
        ],
        updates: [{ update_data: gzippedState('live-state') }],
      })
    );
    const state = await persistence.loadDocument(DOC_ID);
    expect(state).not.toBeNull();
    expect(decodeContent(state!)).toBe('live-state');
  });

  it('throws when stored rows exist but none are readable (never serves an empty doc)', async () => {
    const persistence = new PostgresPersistence(
      mockDb({
        snapshots: [
          { snapshot_data: Buffer.from('not gzip'), version: 1, created_at: '2026-01-01' },
        ],
        updates: [{ update_data: Buffer.from('also not gzip') }],
      })
    );
    await expect(persistence.loadDocument(DOC_ID)).rejects.toThrow(/unreadable/);
  });

  it('hydrates from init_data when no snapshots or updates exist', async () => {
    const persistence = new PostgresPersistence(
      mockDb({ init: [{ init_data: gzippedState('seeded') }] })
    );
    const state = await persistence.loadDocument(DOC_ID);
    expect(state).not.toBeNull();
    expect(decodeContent(state!)).toBe('seeded');
  });
});

describe('PostgresPersistence.updateCanvasPageCount', () => {
  function recordingDb(): { db: DbQueryFn; calls: { sql: string; params?: unknown[] }[] } {
    const calls: { sql: string; params?: unknown[] }[] = [];
    return {
      calls,
      db: async (sql, params) => {
        calls.push({ sql, params });
        return [];
      },
    };
  }

  function canvasDoc(pageIds: string[]): Y.Doc {
    const doc = new Y.Doc();
    const pages = doc.getMap<Y.Map<unknown>>('pagesById');
    pageIds.forEach((id, i) => {
      const page = new Y.Map<unknown>();
      page.set('id', id);
      page.set('configId', 'dreizeilen');
      page.set('pos', String.fromCharCode(65 + i));
      pages.set(id, page);
    });
    return doc;
  }

  it('writes the page count from the Y.Doc into canvas_documents, only when it changed', async () => {
    const { db, calls } = recordingDb();
    await new PostgresPersistence(db).updateCanvasPageCount(DOC_ID, canvasDoc(['a', 'b']));

    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toMatch(/UPDATE canvas_documents\s+SET page_count = \$2/);
    expect(calls[0].sql).toMatch(/page_count IS DISTINCT FROM \$2/);
    expect(calls[0].params).toEqual([DOC_ID, 2]);
  });

  it('does not query for documents that are not canvases', async () => {
    const { db, calls } = recordingDb();
    await new PostgresPersistence(db).updateCanvasPageCount(DOC_ID, new Y.Doc());
    expect(calls).toHaveLength(0);
  });

  it('swallows DB errors so a failed count never fails the store', async () => {
    const db: DbQueryFn = async () => {
      throw new Error('boom');
    };
    await expect(
      new PostgresPersistence(db).updateCanvasPageCount(DOC_ID, canvasDoc(['a']))
    ).resolves.toBeUndefined();
  });
});

describe('PostgresPersistence — site rooms use the bare uuid as key', () => {
  const ROOM = `site-${DOC_ID}`;

  function recordingDb(): { db: DbQueryFn; calls: { sql: string; params?: unknown[] }[] } {
    const calls: { sql: string; params?: unknown[] }[] = [];
    return {
      calls,
      db: async (sql, params) => {
        calls.push({ sql, params });
        return [];
      },
    };
  }

  it(`loadDocument('site-<uuid>') queries document_id = <uuid>`, async () => {
    const { db, calls } = recordingDb();
    await expect(new PostgresPersistence(db).loadDocument(ROOM)).resolves.toBeNull();
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call.params?.[0]).toBe(DOC_ID);
    }
  });

  it(`storeDocument('site-<uuid>') writes document_id = <uuid>`, async () => {
    const { db, calls } = recordingDb();
    await new PostgresPersistence(db).storeDocument(ROOM, encodeState('x'));
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call.params?.[0]).toBe(DOC_ID);
    }
  });

  it(`hasStoredState('site-<uuid>') looks up document_id = <uuid> in both tables`, async () => {
    const { db, calls } = recordingDb();
    await expect(new PostgresPersistence(db).hasStoredState(ROOM)).resolves.toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].params).toEqual([DOC_ID]);
    expect(calls[0].sql).toContain('FROM yjs_document_updates');
    expect(calls[0].sql).toContain('FROM yjs_document_snapshots');
  });
});

describe('PostgresPersistence: pdf editor documents', () => {
  it('writes no preview content for a pdf doc', async () => {
    const queries: string[] = [];
    const db = (async (sql: string) => {
      queries.push(sql);
      return [];
    }) as unknown as DbQueryFn;
    const persistence = new PostgresPersistence(db);
    const ydoc = new Y.Doc();
    ydoc.getMap('pdfMeta').set('version', 1);

    await persistence.updateContentPreview(DOC_ID, ydoc);

    expect(queries).toEqual([]);
  });
});

describe('PostgresPersistence: auto-title', () => {
  it('scopes the auto-title rename to doc subtypes, so a board keeps its title', async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const db = (async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return [];
    }) as unknown as DbQueryFn;
    const persistence = new PostgresPersistence(db);
    const ydoc = new Y.Doc();
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [new Y.XmlText('{"board_type": "kanban"}')]);
    ydoc.getXmlFragment('document-store').insert(0, [paragraph]);

    await persistence.updateContentPreview(DOC_ID, ydoc);

    const rename = calls.find((c) => /SET title/.test(c.sql));
    expect(rename).toBeDefined();
    expect(rename?.sql).toMatch(/document_subtype = ANY\(\$4::text\[\]\)/);
    expect(rename?.params[3]).not.toContain('boards');
  });
});
