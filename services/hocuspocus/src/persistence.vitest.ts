import { gzipSync } from 'zlib';

import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { docTextHash, PostgresPersistence } from './persistence.js';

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

describe('PostgresPersistence: text hash of a blog article', () => {
  function recorder(failOn: string | null = null) {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const db = (async (sql: string, params: unknown[] = []) => {
      if (failOn && sql.includes(failOn)) throw new Error('boom');
      calls.push({ sql, params });
      return [];
    }) as unknown as DbQueryFn;
    return { calls, persistence: new PostgresPersistence(db) };
  }

  const proseDoc = (text: string): Y.Doc => {
    const ydoc = new Y.Doc();
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [new Y.XmlText(text)]);
    ydoc.getXmlFragment('document-store').insert(0, [paragraph]);
    return ydoc;
  };

  const hashWrites = (calls: Array<{ sql: string; params: unknown[] }>) =>
    calls.filter((call) => call.sql.includes('site_posts'));

  it('writes the hash of the whole HTML, not of the preview, for a live article only', async () => {
    const { calls, persistence } = recorder();
    const text = 'x'.repeat(3000);
    await persistence.updateContentPreview(DOC_ID, proseDoc(text));

    const [write, ...more] = hashWrites(calls);
    expect(more).toEqual([]);
    expect(write.params).toEqual([DOC_ID, docTextHash(`<p>${text}</p>`)]);
    expect(write.sql).toContain('deleted_at IS NULL');
    // Publishing state is the API's: a restored version must not touch it.
    expect(write.sql).not.toContain('published');
  });

  it('writes it for an emptied doc too, and the same hash after a reload', async () => {
    const ydoc = proseDoc('Alt');
    const paragraph = ydoc.getXmlFragment('document-store').get(0) as Y.XmlElement;
    paragraph.delete(0, 1);
    const reloaded = new Y.Doc();
    Y.applyUpdate(reloaded, Y.encodeStateAsUpdate(ydoc));

    const { calls, persistence } = recorder();
    await persistence.updateContentPreview(DOC_ID, ydoc);
    await persistence.updateContentPreview(DOC_ID, reloaded);

    expect(hashWrites(calls).map((call) => call.params[1])).toEqual([
      docTextHash('<p></p>'),
      docTextHash('<p></p>'),
    ]);
  });

  it('reports a new hash of an article, so that open pages can read its state again', async () => {
    const rows = (result: unknown[]) =>
      new PostgresPersistence((async (sql: string) =>
        sql.includes('site_posts') ? result : []) as unknown as DbQueryFn);
    let reports = 0;
    const report = () => {
      reports += 1;
    };

    await rows([]).updateContentPreview(DOC_ID, proseDoc('Kein Artikel'), report);
    expect(reports).toBe(0);
    await rows([{ id: 'p1' }]).updateContentPreview(DOC_ID, proseDoc('Artikel'), report);
    expect(reports).toBe(1);
  });

  it.each<[string, string | null]>([
    ['after the auto title', null],
    ['even when the title update fails', 'SET title'],
  ])('reports it %s, so that the page reads the new title', async (_case, failOn) => {
    const steps: string[] = [];
    const db = (async (sql: string) => {
      if (sql.includes('SET title')) steps.push('title');
      if (failOn && sql.includes(failOn)) throw new Error('boom');
      return sql.includes('site_posts') ? [{ id: 'p1' }] : [];
    }) as unknown as DbQueryFn;

    await new PostgresPersistence(db).updateContentPreview(DOC_ID, proseDoc('Artikel'), () =>
      steps.push('report')
    );

    expect(steps).toEqual(['title', 'report']);
  });

  it('changes the hash when the text goes back to an older version', async () => {
    const { calls, persistence } = recorder();
    await persistence.updateContentPreview(DOC_ID, proseDoc('Neu'));
    await persistence.updateContentPreview(DOC_ID, proseDoc('Alt'));
    const [newer, older] = hashWrites(calls).map((call) => call.params[1]);
    expect(older).not.toBe(newer);
  });

  it('still writes the preview when the site_posts update fails', async () => {
    const { calls, persistence } = recorder('site_posts');
    await persistence.updateContentPreview(DOC_ID, proseDoc('Text'));
    expect(calls.some((call) => call.sql.includes('SET content = $2'))).toBe(true);
  });

  it.each<[string, (ydoc: Y.Doc) => void]>([
    ['sheet', (d) => d.getMap('sheetMeta').set('v', 1)],
    ['presentation', (d) => d.getArray('slides').push([1])],
    ['board', (d) => d.getArray('rows').push([{ id: 'r' }])],
    ['canvas', (d) => d.getMap('formState').set('line1', 'A')],
  ])('never runs for a %s', async (_name, fill) => {
    const ydoc = new Y.Doc();
    fill(ydoc);
    const { calls, persistence } = recorder();
    await persistence.updateContentPreview(DOC_ID, ydoc);
    expect(hashWrites(calls)).toEqual([]);
  });
});
