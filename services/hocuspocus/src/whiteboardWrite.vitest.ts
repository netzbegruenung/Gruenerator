import { buildStateMap, readStateKey, stateKeyClasses } from '@ggraphic/core/ydoc';
import { whiteboardTexts } from '@gruenerator/shared/boards/whiteboardDoc';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { fork, sync } from './canvasDoc.testUtils.js';
import { registerInternalApi } from './internalApi.js';
import { createHocuspocusServer } from './server.js';
import { addWhiteboardNotes } from './whiteboardWrite.js';

import type { AuthService } from './auth.js';
import type { PostgresPersistence } from './persistence.js';

const BOARD = '3a1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const CLASSES = stateKeyClasses(['stickyNotes']);

type Note = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  text: string;
};

/** A whiteboard as the editor stores it: one page `configId: 'whiteboard'`, version 4. */
function whiteboardDoc(notes: Note[] = []): Y.Doc {
  const doc = new Y.Doc();
  doc.transact(() => {
    doc.getMap('meta').set('schemaVersion', 4);
    const page = new Y.Map<unknown>();
    page.set('id', 'p1');
    page.set('configId', 'whiteboard');
    page.set('pos', 'V');
    page.set('state', buildStateMap({ stickyNotes: notes }, { classes: CLASSES, lift: true }));
    doc.getMap<Y.Map<unknown>>('pagesById').set('p1', page);
  });
  return doc;
}

function notesOf(doc: Y.Doc): Note[] {
  const page = doc.getMap<Y.Map<unknown>>('pagesById').get('p1');
  return readStateKey(page?.get('state') as Y.Map<unknown>, 'stickyNotes') as Note[];
}

const first: Note = {
  id: 'n1',
  x: 100,
  y: 100,
  width: 200,
  height: 200,
  color: 'yellow',
  text: 'Erst',
};

describe('addWhiteboardNotes', () => {
  it('appends notes right of the last one with the editor shape', () => {
    const doc = whiteboardDoc([first]);
    const out = addWhiteboardNotes(doc, [{ text: 'Zwei' }, { text: 'Drei', color: 'pink' }]);
    expect(out.ok).toBe(true);
    const notes = notesOf(doc);
    expect(notes.map((n) => n.text)).toEqual(['Erst', 'Zwei', 'Drei']);
    expect(notes[1]).toMatchObject({ x: 340, y: 100, width: 200, height: 200, color: 'yellow' });
    expect(notes[2]).toMatchObject({ x: 580, y: 100, color: 'pink' });
    expect(out.ok && out.ids).toEqual([notes[1]?.id, notes[2]?.id]);
  });

  it('places the first note of an empty board at the reference centre', () => {
    const doc = whiteboardDoc();
    addWhiteboardNotes(doc, [{ text: 'Neu' }]);
    expect(notesOf(doc)[0]).toMatchObject({ x: 960, y: 540, text: 'Neu' });
  });

  // The whole point of the codec: a note the open board adds at the same time is not lost.
  it('merges per element with a note a client adds concurrently', () => {
    const server = whiteboardDoc([first]);
    const client = fork(server, 4242);
    const clientPage = client.getMap<Y.Map<unknown>>('pagesById').get('p1');
    const clientState = clientPage?.get('state') as Y.Map<unknown>;
    const clientNotes = clientState.get('stickyNotes') as Y.Map<unknown>;
    // The client's own add, through the codec as the editor does it.
    addWhiteboardNotes(client, [{ text: 'Vom Client' }]);
    addWhiteboardNotes(server, [{ text: 'Vom Chat' }]);
    sync(server, client);
    expect(clientNotes).toBeInstanceOf(Y.Map);
    expect(
      notesOf(server)
        .map((n) => n.text)
        .sort()
    ).toEqual(['Erst', 'Vom Chat', 'Vom Client']);
    expect(
      notesOf(client)
        .map((n) => n.text)
        .sort()
    ).toEqual(['Erst', 'Vom Chat', 'Vom Client']);
  });

  it('refuses a doc without a whiteboard page', () => {
    expect(addWhiteboardNotes(new Y.Doc(), [{ text: 'x' }])).toEqual({
      ok: false,
      reason: 'not_initialized',
    });
    const kanban = new Y.Doc();
    kanban.getArray('fields').push([{ id: 'field-status' }]);
    expect(addWhiteboardNotes(kanban, [{ text: 'x' }])).toEqual({
      ok: false,
      reason: 'not_whiteboard',
    });
  });
});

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

describe('POST /internal/board/:id/whiteboard-notes', () => {
  let close: (() => void) | null = null;
  afterEach(() => {
    close?.();
    close = null;
    vi.unstubAllEnvs();
  });

  async function start(stored: Y.Doc | null) {
    vi.stubEnv('HOCUSPOCUS_INTERNAL_TOKEN', 'secret');
    const { rows, persistence } = memoryPersistence();
    if (stored) rows.set(BOARD, Y.encodeStateAsUpdate(stored));
    const server = createHocuspocusServer({
      port: 0,
      host: '127.0.0.1',
      persistence,
      auth: {} as unknown as AuthService,
      db: async () => [],
    });
    const app = express();
    registerInternalApi(app, { server, persistence, db: async () => [] });
    const http = app.listen(0, '127.0.0.1');
    await new Promise((r) => http.once('listening', r));
    close = () => http.close();
    const { port } = http.address() as { port: number };
    const post = (body: unknown) =>
      fetch(`http://127.0.0.1:${port}/internal/board/${BOARD}/whiteboard-notes`, {
        method: 'POST',
        headers: { 'x-internal-token': 'secret', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    return { rows, server, post };
  }

  it("add_note survives the open client's next store", async () => {
    const { rows, server, post } = await start(whiteboardDoc([first]));
    const tab = await server.hocuspocus.openDirectConnection(BOARD);
    await tab.transact((doc) => doc.getMap('meta').set('opened', 1));

    const res = await post({ notes: [{ text: 'Aus dem Chat' }] });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ids: string[] }).ids).toHaveLength(1);

    await tab.transact((doc) => doc.getMap('meta').set('touched', 1));
    await tab.disconnect();

    const stored = new Y.Doc();
    Y.applyUpdate(stored, rows.get(BOARD) as Uint8Array);
    expect(whiteboardTexts(stored, null)).toEqual(['Erst', 'Aus dem Chat']);
  });

  it('add_note on a never-opened whiteboard is refused', async () => {
    const { post } = await start(null);
    const res = await post({ notes: [{ text: 'x' }] });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: 'WHITEBOARD_NOT_INITIALIZED' });
  });

  it('rejects an invalid body', async () => {
    const { post } = await start(whiteboardDoc());
    const res = await post({ notes: [] });
    expect(res.status).toBe(400);
  });
});
