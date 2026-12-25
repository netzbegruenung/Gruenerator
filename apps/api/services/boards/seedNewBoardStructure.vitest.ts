import { gunzipSync } from 'zlib';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

const writes: Array<{ id: string; data: Buffer }> = [];

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: (sql: string, params: unknown[]) => {
      if (sql.includes('INSERT INTO yjs_document_updates')) {
        writes.push({ id: params[0] as string, data: params[1] as Buffer });
      }
      return Promise.resolve([]);
    },
  }),
}));

const { postProcessBoardStructure, seedNewBoardStructure } = await import('./BoardService.js');

const generated = postProcessBoardStructure(
  {
    title: 'Haustürwahlkampf',
    statusOptions: [
      { id: 'todo', name: 'Zu erledigen' },
      { id: 'done', name: 'Erledigt' },
    ],
    rows: [
      { id: 'r1', title: 'Straßen einteilen', status: 'todo', description: '' },
      { id: 'r2', title: 'Flyer bestellen', status: 'todo', description: 'bis Freitag' },
    ],
  },
  'user-1'
);

describe('seedNewBoardStructure', () => {
  beforeEach(() => {
    writes.length = 0;
  });

  it('writes the generated cards into the new board doc as plain JSON, like the web seed', async () => {
    await seedNewBoardStructure('board-1', generated);

    expect(writes).toHaveLength(1);
    expect(writes[0].id).toBe('board-1');
    const doc = new Y.Doc();
    Y.applyUpdate(doc, gunzipSync(writes[0].data));
    expect(doc.getArray('fields').toJSON()).toEqual(generated.fields);
    expect(doc.getArray('rows').toJSON()).toEqual(generated.rows);
    expect(doc.getArray('views').toJSON()).toEqual(generated.views);
    // Plain entries, not Y.Map rows: a Y.Map row broke every later edit (#6274).
    expect(doc.getArray('rows').get(0)).not.toBeInstanceOf(Y.Map);
  });
});
