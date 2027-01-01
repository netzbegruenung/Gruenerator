import { promisify } from 'util';
import { gzip } from 'zlib';

import * as Y from 'yjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

import { loadYjsDoc } from './yjsDocLoader.js';

const gzipAsync = promisify(gzip);

async function packed(fill: (d: Y.Doc) => void): Promise<Buffer> {
  const d = new Y.Doc();
  fill(d);
  return gzipAsync(Y.encodeStateAsUpdate(d));
}

/** Answers by table name in the statement; `rows` maps a table to its result. */
function mockTables(rows: Record<string, unknown[]>) {
  query.mockImplementation(async (sql: string) => {
    for (const [table, result] of Object.entries(rows)) if (sql.includes(table)) return result;
    return [];
  });
}

beforeEach(() => {
  query.mockReset();
});

describe('loadYjsDoc', () => {
  it('applies snapshot and later updates', async () => {
    const snapshot = await packed((d) => d.getMap('m').set('a', 1));
    const update = await packed((d) => d.getMap('u').set('b', 2));
    mockTables({
      yjs_document_snapshots: [{ snapshot_data: snapshot, created_at: new Date() }],
      yjs_document_updates: [{ update_data: update }],
    });
    const doc = await loadYjsDoc('d1');
    expect(doc?.getMap('m').get('a')).toBe(1);
    expect(doc?.getMap('u').get('b')).toBe(2);
  });

  it('applies updates when there is no snapshot', async () => {
    mockTables({
      yjs_document_updates: [{ update_data: await packed((d) => d.getMap('u').set('b', 2)) }],
    });
    expect((await loadYjsDoc('d1'))?.getMap('u').get('b')).toBe(2);
  });

  it('falls back to collaborative_documents_init', async () => {
    mockTables({
      collaborative_documents_init: [{ init_data: await packed((d) => d.getMap('i').set('c', 3)) }],
    });
    expect((await loadYjsDoc('d1'))?.getMap('i').get('c')).toBe(3);
  });

  it('prefers stored state over the init row', async () => {
    mockTables({
      yjs_document_updates: [{ update_data: await packed((d) => d.getMap('u').set('b', 2)) }],
      collaborative_documents_init: [{ init_data: await packed((d) => d.getMap('i').set('c', 3)) }],
    });
    const doc = await loadYjsDoc('d1');
    expect(doc?.getMap('i').get('c')).toBeUndefined();
  });

  it('returns null without any state', async () => {
    mockTables({});
    expect(await loadYjsDoc('d1')).toBeNull();
  });
});
