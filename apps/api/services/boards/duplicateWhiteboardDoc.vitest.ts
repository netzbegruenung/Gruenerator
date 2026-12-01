import { gunzipSync, gzipSync } from 'zlib';

import { whiteboardTexts } from '@gruenerator/shared/boards/whiteboardDoc';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

const writes: Array<{ id: string; data: Buffer }> = [];
let stored: Buffer | null;

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: (sql: string, params: unknown[]) => {
      if (sql.includes('yjs_document_snapshots')) return Promise.resolve([]);
      if (sql.startsWith('SELECT update_data')) {
        return Promise.resolve(stored ? [{ update_data: stored }] : []);
      }
      if (sql.includes('INSERT INTO yjs_document_updates')) {
        writes.push({ id: params[0] as string, data: params[1] as Buffer });
      }
      return Promise.resolve([]);
    },
  }),
}));

const { duplicateWhiteboardDoc } = await import('./BoardService.js');

/** A whiteboard doc with one sticky note, plus a legacy root `elements`. */
function sourceDoc(): Buffer {
  const d = new Y.Doc();
  const page = new Y.Map<unknown>();
  page.set('configId', 'whiteboard');
  const state = new Y.Map<unknown>();
  state.set('stickyNotes', [{ id: 's1', text: 'Idee A' }]);
  page.set('state', state);
  d.getMap('pagesById').set('p1', page);
  d.getMap('meta').set('pagesSeeded', true);
  d.getArray('elements').push([{ el: { text: 'Alt', isDeleted: false } }]);
  return gzipSync(Buffer.from(Y.encodeStateAsUpdate(d)));
}

function written(): Y.Doc {
  const d = new Y.Doc();
  Y.applyUpdate(d, gunzipSync(writes[writes.length - 1].data));
  return d;
}

describe('duplicateWhiteboardDoc', () => {
  beforeEach(() => {
    writes.length = 0;
    stored = sourceDoc();
  });

  it('copies pages and meta for the target and keeps the whiteboard texts', async () => {
    await duplicateWhiteboardDoc('src', 'dst');
    expect(writes[0].id).toBe('dst');
    const copy = written();
    expect(copy.getMap('meta').get('pagesSeeded')).toBe(true);
    expect(whiteboardTexts(copy, null)).toEqual(['Idee A']);
  });

  it('does not copy the legacy Excalidraw root', async () => {
    await duplicateWhiteboardDoc('src', 'dst');
    expect(written().share.has('elements')).toBe(false);
  });

  it('writes nothing when the source was never opened', async () => {
    stored = null;
    await duplicateWhiteboardDoc('src', 'dst');
    expect(writes).toHaveLength(0);
  });
});
