import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { appendBoardCards, registerInternalApi } from './internalApi.js';
import { createHocuspocusServer } from './server.js';

import type { AuthService } from './auth.js';
import type { PostgresPersistence } from './persistence.js';

const BOARD = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

/** Persistence double keeping full states in memory, keyed by room. */
function memoryPersistence() {
  const rows = new Map<string, Uint8Array>();
  const persistence = {
    loadDocument: async (room: string) => rows.get(room) ?? null,
    storeDocument: async (room: string, state: Uint8Array) => {
      rows.set(room, state);
    },
    hasStoredState: async (room: string) => rows.has(room),
    initializeWithTemplate: async () => {},
    updateCanvasPageCount: async () => {},
    touchUpdatedAt: async () => {},
    updateContentPreview: async () => {},
  };
  return { rows, persistence: persistence as unknown as PostgresPersistence };
}

const auth = {} as unknown as AuthService;
const noDb = async () => [];

function seedBoardFields(doc: Y.Doc): void {
  doc.getArray('fields').push([
    {
      id: 'field-status',
      name: 'Status',
      type: 'singleSelect',
      typeOptions: {
        options: [
          { id: 's-todo', name: 'Offen' },
          { id: 's-doing', name: 'In Arbeit' },
        ],
      },
      order: 1,
    },
  ]);
}

function storedRows(
  state: Uint8Array | undefined
): Array<{ id: string; cells: Record<string, unknown> }> {
  const doc = new Y.Doc();
  if (state) Y.applyUpdate(doc, state);
  return doc.getArray('rows').toJSON() as Array<{ id: string; cells: Record<string, unknown> }>;
}

const titles = (state: Uint8Array | undefined) =>
  storedRows(state).map((r) => r.cells['field-title']);

function setup() {
  const { rows, persistence } = memoryPersistence();
  const server = createHocuspocusServer({
    port: 0,
    host: '127.0.0.1',
    persistence,
    auth,
    db: noDb,
  });
  return { rows, server };
}

describe('board cards and an open board', () => {
  it("the card survives the open client's next store", async () => {
    const { rows, server } = setup();
    const tab = await server.hocuspocus.openDirectConnection(BOARD);
    await tab.transact((doc) => seedBoardFields(doc));

    const api = await server.hocuspocus.openDirectConnection(BOARD);
    await api.transact((doc) => {
      appendBoardCards(doc, [{ title: 'Neu' }], 'u1');
    });
    await api.disconnect();

    await tab.transact((doc) => doc.getMap('meta').set('touched', 1));
    await tab.disconnect();

    expect(titles(rows.get(BOARD))).toContain('Neu');
  });

  it('documents the old loss: a direct db write is overwritten by the open client', async () => {
    const { rows, server } = setup();
    const tab = await server.hocuspocus.openDirectConnection(BOARD);
    await tab.transact((doc) => seedBoardFields(doc));
    await tab.transact((doc) => doc.getMap('meta').set('opened', 1));

    // What addRowsToBoard did: decode the stored row, append, upsert the full state.
    const fromDb = new Y.Doc();
    const before = rows.get(BOARD);
    if (before) Y.applyUpdate(fromDb, before);
    else seedBoardFields(fromDb);
    fromDb.getArray('rows').push([{ id: 'r-db', cells: { 'field-title': 'Neu' } }]);
    rows.set(BOARD, Y.encodeStateAsUpdate(fromDb));

    await tab.transact((doc) => doc.getMap('meta').set('touched', 1));
    await tab.disconnect();

    expect(titles(rows.get(BOARD))).not.toContain('Neu');
  });
});

describe('internal board routes', () => {
  let close: (() => void) | null = null;
  afterEach(() => {
    close?.();
    close = null;
    vi.unstubAllEnvs();
  });

  async function start(seed: boolean | 'legacy-ymap-row' | 'duplicate-row') {
    vi.stubEnv('HOCUSPOCUS_INTERNAL_TOKEN', 'secret');
    const { rows, server, persistence } = (() => {
      const m = memoryPersistence();
      const s = createHocuspocusServer({
        port: 0,
        host: '127.0.0.1',
        persistence: m.persistence,
        auth,
        db: noDb,
      });
      return { rows: m.rows, server: s, persistence: m.persistence };
    })();
    if (seed) {
      const doc = new Y.Doc();
      seedBoardFields(doc);
      const row = {
        id: 'r1',
        cells: { 'field-title': 'Plakate' },
        createdBy: 'u1',
        createdAt: 'x',
      };
      if (seed === 'legacy-ymap-row') {
        // Rows the server appended before #6274 are Y.Maps; they were never migrated.
        const yRow = new Y.Map<unknown>();
        doc.getArray('rows').push([yRow]);
        for (const [key, value] of Object.entries(row)) yRow.set(key, value);
      } else if (seed === 'duplicate-row') {
        // Two clients replaced r1 at once: Yjs kept both inserts (#6681).
        doc.getArray('rows').push([row, { ...row, cells: { 'field-title': 'Plakate neu' } }]);
      } else {
        doc.getArray('rows').push([row]);
      }
      rows.set(BOARD, Y.encodeStateAsUpdate(doc));
    }
    const app = express();
    registerInternalApi(app, { server, persistence, db: noDb });
    const http = app.listen(0, '127.0.0.1');
    await new Promise((r) => http.once('listening', r));
    close = () => http.close();
    const { port } = http.address() as { port: number };
    const post = (path: string, body: unknown) =>
      fetch(`http://127.0.0.1:${port}/internal/board/${BOARD}${path}`, {
        method: 'POST',
        headers: { 'x-internal-token': 'secret', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const get = (path: string) =>
      fetch(`http://127.0.0.1:${port}/internal/board/${BOARD}${path}`, {
        headers: { 'x-internal-token': 'secret' },
      });
    return { rows, post, get, server };
  }

  it('/state answers one row per id and the stored state when the board is not open', async () => {
    const { get } = await start('duplicate-row');
    const res = await get('/state');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      rows: Array<{ id: string; cells: object }>;
      live: boolean;
    };
    expect(body.live).toBe(false);
    expect(body.rows).toEqual([
      expect.objectContaining({ id: 'r1', cells: { 'field-title': 'Plakate' } }),
    ]);
  });

  it('/state reads the open board, ahead of the stored state (#6679)', async () => {
    const { rows, get, server } = await start(true);
    const connection = await server.hocuspocus.openDirectConnection(BOARD);
    try {
      await connection.transact((doc) => {
        doc.getArray('rows').push([{ id: 'r2', cells: { 'field-title': 'Neu' } }]);
      });
      // Not stored yet: the stored state lags the open board.
      expect(storedRows(rows.get(BOARD)).map((r) => r.id)).toEqual(['r1']);
      const body = (await (await get('/state')).json()) as {
        rows: Array<{ id: string }>;
        live: boolean;
      };
      expect(body.live).toBe(true);
      expect(body.rows.map((r) => r.id)).toEqual(['r1', 'r2']);
    } finally {
      await connection.disconnect();
    }
  });

  it('/ops on a card duplicated by a concurrent replace leaves one row (#6681)', async () => {
    const { rows, post } = await start('duplicate-row');
    const res = await post('/ops', { userId: 'u1', ops: [{ op: 'archive_card', cardId: 'r1' }] });
    expect(res.status).toBe(200);
    const after = storedRows(rows.get(BOARD));
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: 'r1', archivedAt: expect.any(String) });
  });

  it('/card on a duplicated card leaves one row (#6681)', async () => {
    const { rows, post } = await start('duplicate-row');
    const res = await post('/card', { cardId: 'r1', changes: { title: 'Plakate kleben' } });
    expect(res.status).toBe(200);
    expect(titles(rows.get(BOARD))).toEqual(['Plakate kleben']);
  });

  it('/rows answers the card ids in input order and resolves a column name', async () => {
    const { rows, post } = await start(true);
    const res = await post('/rows', {
      userId: 'u1',
      rows: [{ id: 'fixed', title: 'A', status: 'In Arbeit' }, { title: 'B' }],
    });
    const body = (await res.json()) as { ok: boolean; added: number; cardIds: string[] };
    expect(res.status).toBe(200);
    expect(body.added).toBe(2);
    expect(body.cardIds[0]).toBe('fixed');
    expect(body.cardIds).toHaveLength(2);
    const stored = storedRows(rows.get(BOARD));
    expect(stored.find((r) => r.id === 'fixed')?.cells['field-status']).toBe('s-doing');
    expect(stored.map((r) => r.id)).toEqual(['r1', ...body.cardIds]);
  });

  it('/rows writes a resolved assignee as the web JSON array', async () => {
    const { rows, post } = await start(true);
    await post('/rows', {
      userId: 'u1',
      rows: [{ id: 'c1', title: 'A', assignee: { id: 'p1', name: 'Maria', avatarRobotId: 2 } }],
    });
    const cell = storedRows(rows.get(BOARD)).find((r) => r.id === 'c1')?.cells['field-assignee'];
    expect(JSON.parse(cell as string)).toEqual([{ id: 'p1', name: 'Maria', avatarRobotId: 2 }]);
  });

  it('/rows refuses more than 100 cards', async () => {
    const { post } = await start(true);
    const res = await post('/rows', {
      userId: 'u1',
      rows: Array.from({ length: 101 }, (_, i) => ({ title: `T${i}` })),
    });
    expect(res.status).toBe(400);
  });

  it('/rows on a board without fields answers BOARD_NOT_INITIALIZED', async () => {
    const { rows, post } = await start(false);
    const res = await post('/rows', { userId: 'u1', rows: [{ title: 'A' }] });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'BOARD_NOT_INITIALIZED' });
    expect(storedRows(rows.get(BOARD))).toEqual([]);
  });

  it('/card changes a card in place', async () => {
    const { rows, post } = await start(true);
    const res = await post('/card', { cardId: 'r1', changes: { status: 'offen', title: 'Flyer' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      applied: ['Titel', 'Status'],
      cardTitle: 'Flyer',
    });
    expect(storedRows(rows.get(BOARD))[0]?.cells).toMatchObject({
      'field-title': 'Flyer',
      'field-status': 's-todo',
    });
  });

  it('/card answers 404 with the refusal for an unknown card', async () => {
    const { post } = await start(true);
    const res = await post('/card', { cardId: 'nope', changes: { title: 'X' } });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.code).toBe('card_not_found');
    expect(body.error).toContain('get_cards');
  });

  it('/card answers 422 for an unknown column and writes nothing', async () => {
    const { rows, post } = await start(true);
    const res = await post('/card', { cardId: 'r1', changes: { title: 'X', status: 'Später' } });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: 'unknown_status' });
    expect(storedRows(rows.get(BOARD))[0]?.cells['field-title']).toBe('Plakate');
  });

  it('/ops add_column appends a column and answers a note per op', async () => {
    const { rows, post } = await start(true);
    const res = await post('/ops', {
      userId: 'u1',
      ops: [
        { op: 'add_column', name: 'In Prüfung' },
        { op: 'add_column', name: 'offen' },
      ],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: Array<{ note: string }> };
    expect(body.results.map((r) => r.note)).toEqual([
      'Spalte „In Prüfung" angelegt.',
      'Spalte „offen" gibt es schon.',
    ]);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, rows.get(BOARD) as Uint8Array);
    const fields = doc.getArray('fields').toJSON() as Array<{
      typeOptions: { options: Array<{ name: string }> };
    }>;
    expect(fields[0]?.typeOptions.options.map((o) => o.name)).toEqual([
      'Offen',
      'In Arbeit',
      'In Prüfung',
    ]);
    // A card can be moved into the new column right away.
    const move = await post('/card', { cardId: 'r1', changes: { status: 'In Prüfung' } });
    expect(move.status).toBe(200);
  });

  it('/ops delete_column moves its cards and writes the rows', async () => {
    const { rows, post } = await start(true);
    await post('/card', { cardId: 'r1', changes: { status: 'Offen' } });
    const refused = await post('/ops', {
      userId: 'u1',
      ops: [{ op: 'delete_column', column: 'Offen' }],
    });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ code: 'not_empty' });
    const res = await post('/ops', {
      userId: 'u1',
      ops: [{ op: 'delete_column', column: 'Offen', moveCardsTo: 'In Arbeit' }],
    });
    expect(res.status).toBe(200);
    expect(storedRows(rows.get(BOARD))[0]?.cells['field-status']).toBe('s-doing');
    const doc = new Y.Doc();
    Y.applyUpdate(doc, rows.get(BOARD) as Uint8Array);
    const fields = doc.getArray('fields').toJSON() as Array<{
      typeOptions: { options: Array<{ name: string }> };
    }>;
    expect(fields[0]?.typeOptions.options.map((o) => o.name)).toEqual(['In Arbeit']);
  });

  it('/ops add_field appends a field and add_view adds a view to the live doc', async () => {
    const { rows, post } = await start(true);
    const res = await post('/ops', {
      userId: 'u1',
      ops: [
        { op: 'add_field', name: 'Budget', fieldType: 'number' },
        { op: 'add_view', layout: 'table' },
      ],
    });
    expect(res.status).toBe(200);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, rows.get(BOARD) as Uint8Array);
    const fields = doc.getArray('fields').toJSON() as Array<{ name: string; type: string }>;
    expect(fields.at(-1)).toMatchObject({ name: 'Budget', type: 'number' });
    const views = doc.getArray('views').toJSON() as Array<{
      layout: string;
      fieldSettings: Array<{ fieldId: string }>;
    }>;
    expect(views.at(-1)?.layout).toBe('table');
    expect(views.at(-1)?.fieldSettings).toHaveLength(fields.length);
  });

  it('/ops archive_card then delete_card removes the row from the live doc', async () => {
    const { rows, post } = await start(true);
    const archived = await post('/ops', {
      userId: 'u1',
      ops: [{ op: 'archive_card', cardId: 'r1' }],
    });
    expect(archived.status).toBe(200);
    expect(storedRows(rows.get(BOARD))[0]).toMatchObject({
      id: 'r1',
      archivedAt: expect.any(String),
    });
    const res = await post('/ops', { userId: 'u1', ops: [{ op: 'delete_card', cardId: 'r1' }] });
    expect(res.status).toBe(200);
    expect(storedRows(rows.get(BOARD))).toEqual([]);
    const unknown = await post('/ops', {
      userId: 'u1',
      ops: [{ op: 'delete_card', cardId: 'r1' }],
    });
    expect(unknown.status).toBe(422);
    expect(await unknown.json()).toMatchObject({ code: 'unknown_card' });
  });

  it('/ops archive_card then delete_card works on a legacy Y.Map row', async () => {
    const { rows, post } = await start('legacy-ymap-row');
    const archived = await post('/ops', {
      userId: 'u1',
      ops: [{ op: 'archive_card', cardId: 'r1' }],
    });
    expect(archived.status).toBe(200);
    const after = storedRows(rows.get(BOARD));
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: 'r1', archivedAt: expect.any(String) });
    const res = await post('/ops', { userId: 'u1', ops: [{ op: 'delete_card', cardId: 'r1' }] });
    expect(res.status).toBe(200);
    expect(storedRows(rows.get(BOARD))).toEqual([]);
  });

  it('/ops rejects more than 50 ops', async () => {
    const { post } = await start(true);
    const ops = Array.from({ length: 51 }, (_, i) => ({ op: 'add_column', name: `S${i}` }));
    const res = await post('/ops', { userId: 'u1', ops });
    expect(res.status).toBe(400);
  });

  it('/ops on a board without fields answers BOARD_NOT_INITIALIZED', async () => {
    const { post } = await start(false);
    const res = await post('/ops', { userId: 'u1', ops: [{ op: 'add_column', name: 'A' }] });
    expect(res.status).toBe(409);
  });
});
