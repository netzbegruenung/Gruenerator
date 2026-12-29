import { Connection, Document } from '@hocuspocus/server';
import express from 'express';
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as Y from 'yjs';

import { docSignals } from './blockNoteToHtml.js';
import { detectPreviewKind } from './contentPreviews.js';
import { SITE_DOC_MAX_BYTES } from './siteRooms.js';
import {
  appendBoardCards,
  closeRoomConnections,
  parseRoomCloseInput,
  parseChatTurnSignalInput,
  registerInternalApi,
  appendSheetOps,
  claimSheetOps,
  applyDeckChangesToDoc,
  applyPatchToDoc,
  docBlockCount,
  isSheetOpsBatchInput,
  parsesToBlocks,
  readDocHtml,
  readMergedState,
  replaceDocHtml,
  type PageDef,
} from './internalApi.js';
import { docTextHash } from './persistence.js';
import { needsTemplate } from './templateContent.js';

function buildPage(state: Record<string, unknown>): Y.Map<unknown> {
  const page = new Y.Map<unknown>();
  page.set('id', 'page-1');
  page.set('configId', 'dreizeilen');
  const stateMap = new Y.Map<unknown>();
  page.set('state', stateMap);
  // Y types must be attached to a doc before entries are set via transact
  // in real flows, but bare construction works for plain values too.
  for (const [k, v] of Object.entries(state)) stateMap.set(k, v);
  return page;
}

describe('internal canvas API doc helpers', () => {
  it('seeds formState with the full state on a never-opened doc', () => {
    const doc = new Y.Doc();
    applyPatchToDoc(doc, { line2: 'Neu' }, { line1: 'A', line2: 'B', line3: 'C' });

    const { state, hasYState } = readMergedState(doc);
    expect(hasYState).toBe(true);
    expect(state).toMatchObject({ line1: 'A', line2: 'Neu', line3: 'C' });
  });

  it('patches both formState and every page state map', () => {
    const doc = new Y.Doc();
    const pages = doc.getArray<Y.Map<unknown>>('pages');
    doc.transact(() => {
      pages.push([buildPage({ line1: 'Alt', line2: 'Alt2' })]);
      doc.getMap<unknown>('formState').set('line1', 'Alt');
    });

    applyPatchToDoc(doc, { line1: 'Frisch' }, null);

    const pageState = pages.get(0).get('state') as Y.Map<unknown>;
    expect(pageState.get('line1')).toBe('Frisch');
    expect(doc.getMap<unknown>('formState').get('line1')).toBe('Frisch');
  });

  it('merges page state under formState (formState wins)', () => {
    const doc = new Y.Doc();
    const pages = doc.getArray<Y.Map<unknown>>('pages');
    doc.transact(() => {
      pages.push([buildPage({ line1: 'Seed', colorSchemeId: 'tanne-sand' })]);
      doc.getMap<unknown>('formState').set('line1', 'Editiert');
    });

    const { state } = readMergedState(doc);
    expect(state.line1).toBe('Editiert');
    expect(state.colorSchemeId).toBe('tanne-sand');
  });

  it('reports hasYState=false for an empty doc', () => {
    const doc = new Y.Doc();
    expect(readMergedState(doc).hasYState).toBe(false);
  });
});

const deckPages = (): PageDef[] => [
  { id: 'p1', configId: 'slider', state: { headline: 'Cover', slideVariant: 'cover' } },
  { id: 'p2', configId: 'slider', state: { headline: 'Fakt 1', slideVariant: 'content' } },
  { id: 'p3', configId: 'slider', state: { headline: 'Ende', slideVariant: 'last' } },
];

describe('applyDeckChangesToDoc', () => {
  it('seeds pages only when the doc has none', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    expect(readMergedState(doc).pages.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);

    // Re-seeding with different content is a no-op.
    applyDeckChangesToDoc(doc, {
      seedPages: [{ id: 'x', configId: 'slider', state: {} }],
    });
    expect(readMergedState(doc).pages.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
  });

  it('patches a single page by id and leaves the others untouched', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    applyDeckChangesToDoc(doc, {
      pagePatches: [{ pageId: 'p2', patch: { headline: 'Gepatcht' } }],
    });

    const { pages } = readMergedState(doc);
    expect(pages[1].state.headline).toBe('Gepatcht');
    expect(pages[0].state.headline).toBe('Cover');
    expect(pages[2].state.headline).toBe('Ende');
  });

  it('never touches formState (deck writes are page-scoped)', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    applyDeckChangesToDoc(doc, {
      pagePatches: [{ pageId: 'p1', patch: { headline: 'Neu' } }],
    });
    expect(doc.getMap<unknown>('formState').size).toBe(0);
  });

  it('adds and removes pages by id', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    applyDeckChangesToDoc(doc, {
      pageOps: [
        {
          op: 'add',
          index: 2,
          page: { id: 'p4', configId: 'slider', state: { headline: 'Fakt 2' } },
        },
        { op: 'remove', pageId: 'p2' },
      ],
    });

    const { pages } = readMergedState(doc);
    expect(pages.map((p) => p.id)).toEqual(['p1', 'p4', 'p3']);
  });

  it('replacePages swaps the whole deck (restore)', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    applyDeckChangesToDoc(doc, {
      replacePages: [{ id: 'r1', configId: 'slider', state: { headline: 'Restored' } }],
    });

    const { pages } = readMergedState(doc);
    expect(pages).toHaveLength(1);
    expect(pages[0].state.headline).toBe('Restored');
  });

  it('writes the format into meta beside the pages, and leaves it alone without one', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    expect(doc.getMap('meta').get('format')).toBeUndefined();

    let updates = 0;
    doc.on('update', () => updates++);
    applyDeckChangesToDoc(doc, {
      replacePages: [{ id: 'r1', configId: 'freeform', state: { headline: 'Neu' } }],
      format: 'story-portrait',
    });
    expect(updates).toBe(1);
    expect(doc.getMap('meta').get('format')).toBe('story-portrait');

    applyDeckChangesToDoc(doc, { pagePatches: [{ pageId: 'r1', patch: { headline: 'Mehr' } }] });
    expect(doc.getMap('meta').get('format')).toBe('story-portrait');
  });

  it('flat-patch regression: applyPatchToDoc still mirrors into every page', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    applyPatchToDoc(doc, { headline: 'Überall' }, null);

    const { pages } = readMergedState(doc);
    for (const p of pages) expect(p.state.headline).toBe('Überall');
  });
});

describe('pagesById container', () => {
  it('new decks are seeded into pagesById with pos ordering and the watermark', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });

    const pagesMap = doc.getMap<Y.Map<unknown>>('pagesById');
    expect(pagesMap.size).toBe(3);
    expect(doc.getMap<unknown>('meta').get('pagesSeeded')).toBe(true);
    expect(doc.getArray('pages').length).toBe(0);
    for (const yMap of ['p1', 'p2', 'p3'].map((id) => pagesMap.get(id)!)) {
      expect(typeof yMap.get('pos')).toBe('string');
    }
  });

  it('page ops insert at the right position via pos keys', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    applyDeckChangesToDoc(doc, {
      pageOps: [
        { op: 'add', index: 1, page: { id: 'mid', configId: 'slider', state: {} } },
        { op: 'add', index: 0, page: { id: 'first', configId: 'slider', state: {} } },
      ],
    });
    expect(readMergedState(doc).pages.map((p) => p.id)).toEqual(['first', 'p1', 'mid', 'p2', 'p3']);
  });

  it('pagesById docs ignore formState in the merged state', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    doc.getMap<unknown>('formState').set('headline', 'Legacy-Müll');
    expect(readMergedState(doc).state.headline).toBe('Cover');
  });

  it('a flat patch on a pagesById doc leaves the root formState alone (#5767)', () => {
    const doc = new Y.Doc();
    applyDeckChangesToDoc(doc, { seedPages: deckPages() });
    applyPatchToDoc(doc, { headline: 'Neu' }, null);

    expect(doc.getMap<unknown>('formState').size).toBe(0);
    for (const p of readMergedState(doc).pages) expect(p.state.headline).toBe('Neu');
  });

  it('legacy-array docs keep being patched in place', () => {
    const doc = new Y.Doc();
    const legacy = doc.getArray<Y.Map<unknown>>('pages');
    doc.transact(() => {
      legacy.push([buildPage({ line1: 'Alt' })]);
    });

    applyDeckChangesToDoc(doc, {
      pagePatches: [{ pageId: 'page-1', patch: { line1: 'Neu' } }],
    });
    expect(doc.getMap('pagesById').size).toBe(0);
    expect((legacy.get(0).get('state') as Y.Map<unknown>).get('line1')).toBe('Neu');
    expect(readMergedState(doc).pages[0]?.state.line1).toBe('Neu');
  });
});

describe('appendBoardCards', () => {
  function boardDoc(): Y.Doc {
    const doc = new Y.Doc();
    doc
      .getArray('fields')
      .push([{ id: 'field-status', typeOptions: { options: [{ id: 'status-2', name: 'Zwei' }] } }]);
    return doc;
  }

  it('keeps a caller-chosen id and generates the rest', () => {
    const doc = boardDoc();
    const ids = appendBoardCards(doc, [{ id: 'row-fixed', title: 'A' }, { title: 'B' }], 'user-1');
    expect(ids?.[0]).toBe('row-fixed');
    expect(ids?.[1]).toMatch(/^row-\d+-1-/);
    expect((doc.getArray('rows').toJSON() as Array<{ id: string }>).map((r) => r.id)).toEqual(ids);
  });

  it('appends plain rows after the existing ones', () => {
    const doc = boardDoc();
    appendBoardCards(doc, [{ title: 'A' }], 'u');
    appendBoardCards(doc, [{ title: 'B', status: 'Zwei' }], 'u');
    // Die Form des Webs (`useBoardState`), keine Y.Map — sonst scheitert jede spätere Änderung (#6274).
    expect(doc.getArray('rows').get(0)).not.toBeInstanceOf(Y.Map);
    const rows = doc.getArray('rows').toJSON() as Array<{ cells: Record<string, unknown> }>;
    expect(rows.map((r) => r.cells['field-title'])).toEqual(['A', 'B']);
    expect(rows[1]?.cells['field-status']).toBe('status-2');
  });

  it('is idempotent for a caller-chosen id: a retried confirm writes the card once', () => {
    const doc = boardDoc();
    appendBoardCards(doc, [{ id: 'row-a', title: 'A' }], 'u');
    const ids = appendBoardCards(
      doc,
      [
        { id: 'row-a', title: 'A' },
        { id: 'row-b', title: 'B' },
      ],
      'u'
    );
    expect(ids).toEqual(['row-a', 'row-b']);
    const rows = doc.getArray('rows').toJSON() as Array<{ id: string }>;
    expect(rows.map((r) => r.id)).toEqual(['row-a', 'row-b']);
  });

  it('answers null and writes nothing on a board without fields', () => {
    const doc = new Y.Doc();
    expect(appendBoardCards(doc, [{ title: 'A' }], 'u')).toBeNull();
    expect(doc.getArray('rows').length).toBe(0);
  });
});

/**
 * The prose-document write path. `content` is a derived 2000-char preview, so
 * the only place a chat edit can land and be seen is the Yjs fragment — these
 * pin the two properties that make that swap safe.
 */
describe('internal doc API prose helpers', () => {
  const seed = (html: string): Y.Doc => {
    const doc = new Y.Doc();
    replaceDocHtml(doc, html);
    return doc;
  };

  it('round-trips prose through the fragment', () => {
    const doc = seed('<h1>Antrag</h1><p>Erster Absatz</p>');
    expect(readDocHtml(doc)).toContain('Antrag');
    expect(readDocHtml(doc)).toContain('Erster Absatz');
    expect(docBlockCount(doc)).toBeGreaterThan(0);
  });

  it('replaces rather than appends — the old version must not survive', () => {
    const doc = seed('<p>Alte Fassung</p>');
    replaceDocHtml(doc, '<p>Neue Fassung</p>');

    const html = readDocHtml(doc);
    expect(html).toContain('Neue Fassung');
    expect(html).not.toContain('Alte Fassung');
  });

  it('recognises html that parses to nothing BEFORE anything is deleted', () => {
    // The guard the endpoint checks on a scratch doc: replaceDocHtml deletes
    // first, so an unparseable new version would otherwise empty the document
    // and the chat would report a successful edit on a blank page.
    expect(parsesToBlocks('plain text without any block tags')).toBe(false);
    expect(parsesToBlocks('<p>Ein Absatz</p>')).toBe(true);
  });

  it('leaves a sheet/board doc detectable so the endpoint can refuse it', () => {
    const sheet = new Y.Doc();
    sheet.getMap('sheetMeta').set('snapshot', '{}');
    expect(detectPreviewKind(sheet)).toBe('sheets');
    expect(detectPreviewKind(seed('<p>Prosa</p>'))).toBe('blocknote');
  });
});

describe('sheet ops queue', () => {
  const batch = (id: string) => ({ id, operations: [{ type: 'insert_rows' }], summary: id, ts: 1 });

  it('hands every queued batch out exactly once, in order', () => {
    const doc = new Y.Doc();
    expect(appendSheetOps(doc, batch('a'))).toBe(1);
    expect(appendSheetOps(doc, batch('b'))).toBe(2);
    expect(claimSheetOps(doc).map((b) => b.id)).toEqual(['a', 'b']);
    expect(claimSheetOps(doc)).toEqual([]);
  });

  it('a second tab syncing the claimed doc sees an empty queue', () => {
    const server = new Y.Doc();
    appendSheetOps(server, batch('a'));
    const tab = new Y.Doc();
    Y.applyUpdate(tab, Y.encodeStateAsUpdate(server));
    claimSheetOps(server);
    Y.applyUpdate(tab, Y.encodeStateAsUpdate(server));
    expect(tab.getArray('sheetPendingOps').length).toBe(0);
  });

  it.each([
    [{ operations: [{}] }, true],
    [{ operations: [{}], summary: 'x' }, true],
    [{ operations: [] }, false],
    [{ operations: Array.from({ length: 51 }, () => ({})) }, false],
    [{ operations: [{}], summary: 3 }, false],
    [null, false],
  ])('validates %j → %s', (input, ok) => {
    expect(isSheetOpsBatchInput(input)).toBe(ok);
  });
});

/**
 * Access changes: an open connection was authenticated once, at setup. The
 * room close takes it off the document (no further broadcasts, next frame
 * needs a fresh Auth) and closes its socket so the provider reconnects and
 * runs through `onAuthenticate` again. Uses the framework's own Document and
 * Connection classes, so the "taken off the document" part is the real one.
 */
describe('closing rooms after an access change', () => {
  const fakeSocket = () => ({ readyState: 1, send: vi.fn(), close: vi.fn() });

  function connect(document: Document, userId: string) {
    const socket = fakeSocket();
    const connection = new Connection(socket, {} as Request, document, `socket-${userId}`, {
      user: { id: userId, name: userId },
      context: { readOnly: false },
    });
    return { socket, connection };
  }

  function rooms(...documents: Document[]) {
    return { documents: new Map(documents.map((d) => [d.name, d])) };
  }

  it('closes every connection of the room and its socket', () => {
    const doc = new Document('doc-1');
    const a = connect(doc, 'user-a');
    const b = connect(doc, 'user-b');

    expect(closeRoomConnections(rooms(doc), ['doc-1'], null)).toBe(2);

    expect(doc.getConnectionsCount()).toBe(0);
    for (const { socket } of [a, b]) {
      expect(socket.close).toHaveBeenCalledWith(4205, 'Reset Connection');
      // The framework's close message went out before the socket closed.
      expect(socket.send).toHaveBeenCalled();
    }
  });

  it("with a userId closes only that user's connections", () => {
    const doc = new Document('doc-1');
    const revoked = connect(doc, 'user-a');
    const kept = connect(doc, 'user-b');

    expect(closeRoomConnections(rooms(doc), ['doc-1'], 'user-a')).toBe(1);

    expect(doc.getConnections()).toEqual([kept.connection]);
    expect(revoked.socket.close).toHaveBeenCalled();
    expect(kept.socket.close).not.toHaveBeenCalled();
  });

  it('leaves other rooms alone and skips rooms nobody has open', () => {
    const doc = new Document('doc-1');
    const other = new Document('doc-2');
    connect(doc, 'user-a');
    const bystander = connect(other, 'user-a');

    expect(closeRoomConnections(rooms(doc, other), ['doc-1', 'not-loaded'], null)).toBe(1);

    expect(other.getConnections()).toEqual([bystander.connection]);
    expect(bystander.socket.close).not.toHaveBeenCalled();
  });

  it.each([
    [{ rooms: ['doc-1'] }, { rooms: ['doc-1'], userId: null }],
    [
      { rooms: ['doc-1'], userId: null },
      { rooms: ['doc-1'], userId: null },
    ],
    [
      { rooms: ['a', 'chat-b'], userId: 'u' },
      { rooms: ['a', 'chat-b'], userId: 'u' },
    ],
    [{ rooms: [] }, null],
    [{ rooms: [''] }, null],
    [{ rooms: [1] }, null],
    [{ rooms: ['a'], userId: '' }, null],
    [{ rooms: ['a'], userId: 7 }, null],
    [null, null],
  ])('parses %j → %j', (input, expected) => {
    expect(parseRoomCloseInput(input)).toEqual(expected);
  });

  describe('POST /internal/rooms/close', () => {
    let close: (() => Promise<void>) | null = null;

    afterEach(async () => {
      await close?.();
      close = null;
      vi.unstubAllEnvs();
    });

    async function start(documents: Map<string, Document>): Promise<string> {
      vi.stubEnv('HOCUSPOCUS_INTERNAL_TOKEN', 'secret');
      const app = express();
      registerInternalApi(app, {
        db: async () => [],
        server: { hocuspocus: { documents } } as unknown as Parameters<
          typeof registerInternalApi
        >[1]['server'],
        persistence: {} as Parameters<typeof registerInternalApi>[1]['persistence'],
      });
      const server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', resolve));
      close = () => new Promise<void>((resolve) => server.close(() => resolve()));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('no port');
      return `http://127.0.0.1:${address.port}/internal/rooms/close`;
    }

    const post = (url: string, body: unknown, token: string | null) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { 'x-internal-token': token } : {}),
        },
        body: JSON.stringify(body),
      });

    it('closes the room for a caller with the internal token', async () => {
      const doc = new Document('doc-1');
      const { socket } = connect(doc, 'user-a');
      const url = await start(new Map([['doc-1', doc]]));

      const res = await post(url, { rooms: ['doc-1'] }, 'secret');

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, closed: 1 });
      expect(doc.getConnectionsCount()).toBe(0);
      expect(socket.close).toHaveBeenCalledWith(4205, 'Reset Connection');
    });

    it.each([null, 'wrong'])('refuses token %j and closes nothing', async (token) => {
      const doc = new Document('doc-1');
      const { socket } = connect(doc, 'user-a');
      const url = await start(new Map([['doc-1', doc]]));

      const res = await post(url, { rooms: ['doc-1'] }, token);

      expect(res.status).toBe(401);
      expect(doc.getConnectionsCount()).toBe(1);
      expect(socket.close).not.toHaveBeenCalled();
    });

    it('rejects a malformed body', async () => {
      const url = await start(new Map());
      const res = await post(url, { rooms: 'doc-1' }, 'secret');
      expect(res.status).toBe(400);
    });
  });
});

describe('POST /internal/site/:siteId/seed', () => {
  const SITE_ID = '3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f';
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    await close?.();
    close = null;
    vi.unstubAllEnvs();
  });

  async function start(docs: Map<string, Y.Doc>, opened: string[]): Promise<string> {
    vi.stubEnv('HOCUSPOCUS_INTERNAL_TOKEN', 'secret');
    const app = express();
    const hocuspocus = {
      documents: new Map(),
      openDirectConnection: async (room: string) => {
        opened.push(room);
        const doc = docs.get(room) ?? new Y.Doc();
        docs.set(room, doc);
        return {
          transact: async (fn: (d: Y.Doc) => void) => {
            doc.transact(() => fn(doc));
          },
          disconnect: async () => {},
        };
      },
    };
    registerInternalApi(app, {
      db: async () => [],
      server: { hocuspocus } as unknown as Parameters<typeof registerInternalApi>[1]['server'],
      persistence: {} as Parameters<typeof registerInternalApi>[1]['persistence'],
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    close = () => new Promise<void>((resolve) => server.close(() => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    return `http://127.0.0.1:${address.port}/internal/site`;
  }

  const post = (url: string, body: unknown) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-token': 'secret' },
      body: JSON.stringify(body),
    });

  const seedOf = (title: string) => {
    const doc = new Y.Doc();
    doc.getMap('siteMeta').set('title', title);
    // The block order is the seed mark (siteRooms `hasCurrentSeed`).
    doc.getArray('sitePageOrder').push([`hero-${title}`]);
    return Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64');
  };

  it('seed route applies once', async () => {
    const docs = new Map<string, Y.Doc>();
    const opened: string[] = [];
    const base = await start(docs, opened);

    const first = await post(`${base}/${SITE_ID}/seed`, { update: seedOf('Erste') });
    const second = await post(`${base}/${SITE_ID}/seed`, { update: seedOf('Zweite') });

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ seeded: true });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ seeded: false });
    expect(opened).toEqual([`site-${SITE_ID}`, `site-${SITE_ID}`]);
    expect(docs.get(`site-${SITE_ID}`)?.getMap('siteMeta').get('title')).toBe('Erste');
  });

  it('seeds the lower-case room for an upper-case id', async () => {
    const opened: string[] = [];
    const base = await start(new Map(), opened);
    const res = await post(`${base}/${SITE_ID.toUpperCase()}/seed`, { update: seedOf('Erste') });
    expect(await res.json()).toEqual({ seeded: true });
    expect(opened).toEqual([`site-${SITE_ID}`]);
  });

  it('answers 413 for a seed over the store cap and seeds nothing', async () => {
    const docs = new Map<string, Y.Doc>();
    const opened: string[] = [];
    const base = await start(docs, opened);
    const big = new Y.Doc();
    big.getMap('siteMeta').set('blob', 'x'.repeat(SITE_DOC_MAX_BYTES));
    const update = Buffer.from(Y.encodeStateAsUpdate(big)).toString('base64');

    const res = await post(`${base}/${SITE_ID}/seed`, { update });

    expect(res.status).toBe(413);
    expect((await res.json()) as { error: string }).toMatchObject({
      error: expect.stringMatching(/over the \d+-byte cap/),
    });
    expect(opened).toEqual([]);
    expect(docs.size).toBe(0);
  });

  it.each([
    ['a non-uuid id', 'not-a-uuid', { update: 'AAA=' }],
    ['a missing update', SITE_ID, {}],
    ['a non-string update', SITE_ID, { update: 7 }],
    ['an update that is not base64', SITE_ID, { update: '***' }],
    [
      'an update without state',
      SITE_ID,
      { update: Buffer.from(Y.encodeStateAsUpdate(new Y.Doc())).toString('base64') },
    ],
  ])('answers 400 for %s', async (_label, id, body) => {
    const opened: string[] = [];
    const base = await start(new Map(), opened);
    const res = await post(`${base}/${id}/seed`, body);
    expect(res.status).toBe(400);
    expect(opened).toEqual([]);
  });
});

describe('internal document routes and bare site ids', () => {
  const SITE_ID = '3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f';
  const OTHER_ID = '9a8b7c6d-1111-4222-8333-444455556666';
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    await close?.();
    close = null;
    vi.unstubAllEnvs();
  });

  async function start(): Promise<string> {
    vi.stubEnv('HOCUSPOCUS_INTERNAL_TOKEN', 'secret');
    const app = express();
    registerInternalApi(app, {
      db: async (_sql: string, params?: unknown[]) =>
        params?.[0] === SITE_ID ? [{ '?column?': 1 }] : [],
      server: {
        hocuspocus: { documents: new Map(), openDirectConnection: async () => ({}) },
      } as unknown as Parameters<typeof registerInternalApi>[1]['server'],
      persistence: {
        loadDocument: async () => null,
      } as unknown as Parameters<typeof registerInternalApi>[1]['persistence'],
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    close = () => new Promise<void>((resolve) => server.close(() => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    return `http://127.0.0.1:${address.port}/internal`;
  }

  const call = (url: string, method: 'GET' | 'POST') =>
    fetch(url, {
      method,
      headers: { 'content-type': 'application/json', 'x-internal-token': 'secret' },
      ...(method === 'POST' ? { body: '{}' } : {}),
    });

  it.each([
    ['GET', 'doc', 'yjs'],
    ['POST', 'doc', 'yjs'],
    ['GET', 'doc', 'html'],
    ['POST', 'doc', 'html'],
    ['GET', 'canvas', 'state'],
    ['POST', 'canvas', 'state'],
  ] as const)('refuses a bare site id on %s /%s/:id/%s', async (method, kind, leaf) => {
    const base = await start();
    const res = await call(`${base}/${kind}/${SITE_ID}/${leaf}`, method);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'use site-<uuid>' });
  });

  it('lets site-<uuid> and a normal document id through', async () => {
    const base = await start();
    expect((await call(`${base}/doc/site-${SITE_ID}/yjs`, 'GET')).status).toBe(404);
    expect((await call(`${base}/doc/${OTHER_ID}/yjs`, 'GET')).status).toBe(404);
  });
});

describe('POST /internal/chat/:threadId/turn-signal', () => {
  const THREAD = '11111111-2222-3333-4444-555555555555';
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    await close?.();
    close = null;
    vi.unstubAllEnvs();
  });

  async function start(live: Y.Doc | null): Promise<string> {
    vi.stubEnv('HOCUSPOCUS_INTERNAL_TOKEN', 'secret');
    const app = express();
    const hocuspocus = {
      documents: new Map(live ? [[`chat-${THREAD}`, { getConnectionsCount: () => 1 }]] : []),
      openDirectConnection: async () => ({
        transact: async (fn: (d: Y.Doc) => void) => {
          live!.transact(() => fn(live!));
        },
        disconnect: async () => {},
      }),
    };
    registerInternalApi(app, {
      db: async () => [],
      server: { hocuspocus } as unknown as Parameters<typeof registerInternalApi>[1]['server'],
      persistence: {} as Parameters<typeof registerInternalApi>[1]['persistence'],
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    close = () => new Promise<void>((resolve) => server.close(() => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    return `http://127.0.0.1:${address.port}/internal/chat`;
  }

  const post = (url: string, body: unknown, token: string | null = 'secret') =>
    fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { 'x-internal-token': token } : {}),
      },
      body: JSON.stringify(body),
    });

  it('parses the input', () => {
    expect(parseChatTurnSignalInput({ kind: 'started', by: 'u' })).toEqual({
      kind: 'started',
      by: 'u',
    });
    expect(parseChatTurnSignalInput({ kind: 'message' })).toEqual({ kind: 'message', by: null });
    expect(parseChatTurnSignalInput({ kind: 'other' })).toBeNull();
  });

  it('writes the signal into the live room', async () => {
    const doc = new Y.Doc();
    const base = await start(doc);
    const res = await post(`${base}/${THREAD}/turn-signal`, { kind: 'started', by: 'u1' });
    expect(await res.json()).toEqual({ ok: true, live: true });
    expect(doc.getMap('turnSignal').get('signal')).toMatchObject({ kind: 'started', by: 'u1' });
  });

  it('does not open a room nobody is in', async () => {
    const base = await start(null);
    const res = await post(`${base}/${THREAD}/turn-signal`, { kind: 'message', by: null });
    expect(await res.json()).toEqual({ ok: true, live: false });
  });

  it('refuses a call without the internal token', async () => {
    const base = await start(new Y.Doc());
    const res = await post(`${base}/${THREAD}/turn-signal`, { kind: 'message', by: null }, null);
    expect(res.status).toBe(401);
  });

  it('rejects a bad thread id or body', async () => {
    const base = await start(new Y.Doc());
    expect((await post(`${base}/nope/turn-signal`, { kind: 'message', by: null })).status).toBe(
      400
    );
    expect((await post(`${base}/${THREAD}/turn-signal`, { kind: 'x' })).status).toBe(400);
  });
});

describe('internal doc API: text hash, signals and conditional writes', () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    await close?.();
    close = null;
    vi.unstubAllEnvs();
  });

  /** `stored` is what persistence holds; `doc` is the open (or opened on demand) document. */
  async function start(doc: Y.Doc, { open = true, stored = true, template = '' } = {}) {
    vi.stubEnv('HOCUSPOCUS_INTERNAL_TOKEN', 'secret');
    const initializeWithTemplate = vi.fn(async (_id: string, target: Y.Doc) => {
      if (template) replaceDocHtml(target, template);
    });
    const app = express();
    registerInternalApi(app, {
      db: async () => [],
      server: {
        hocuspocus: {
          documents: new Map(open ? [['doc-1', doc]] : []),
          // Opens the doc as server.ts does.
          openDirectConnection: async () => {
            if (needsTemplate(doc)) await initializeWithTemplate('doc-1', doc);
            return {
              transact: async (fn: (d: Y.Doc) => void) => fn(doc),
              disconnect: async () => {},
            };
          },
        },
      } as unknown as Parameters<typeof registerInternalApi>[1]['server'],
      persistence: {
        loadDocument: async () => (stored ? Y.encodeStateAsUpdate(doc) : null),
        initializeWithTemplate,
      } as unknown as Parameters<typeof registerInternalApi>[1]['persistence'],
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    close = () => new Promise<void>((resolve) => server.close(() => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    const url = `http://127.0.0.1:${address.port}/internal/doc/doc-1/html`;
    const headers = { 'x-internal-token': 'secret', 'content-type': 'application/json' };
    return {
      initializeWithTemplate,
      get: async () =>
        (await (await fetch(url, { headers })).json()) as {
          html: string;
          hash: string;
          signals: Record<string, boolean>;
        },
      post: async (body: object) => {
        const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
        return { status: res.status, body: (await res.json()) as Record<string, unknown> };
      },
    };
  }

  const docOf = (html: string): Y.Doc => {
    const doc = new Y.Doc();
    replaceDocHtml(doc, html);
    return doc;
  };

  const paragraphOf = (doc: Y.Doc): Y.XmlText => {
    const walker = doc
      .getXmlFragment('document-store')
      .createTreeWalker((n) => n instanceof Y.XmlText);
    return [...walker][0] as Y.XmlText;
  };

  const NO_SIGNALS = {
    openSuggestions: false,
    colors: false,
    lists: false,
    media: false,
    mentions: false,
    openComments: false,
  };

  it.each([
    ['open', true],
    ['stored', false],
  ])('answers the %s document with the hash of its HTML and its signals', async (_n, open) => {
    const api = await start(docOf('<p>Alt</p>'), { open });
    const body = await api.get();
    expect(body.hash).toBe(docTextHash(body.html));
    expect(body.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.signals).toEqual(NO_SIGNALS);
  });

  it('writes when the hash matches and returns the hash a following GET returns', async () => {
    const api = await start(docOf('<p>Alt</p>'));
    const { hash } = await api.get();
    const res = await api.post({ html: '<p>Neu</p>', expectedHash: hash });
    expect(res.status).toBe(200);
    expect(res.body.hash).toBe((await api.get()).hash);
    expect(res.body.hash).not.toBe(hash);
  });

  it('refuses a wrong hash with 409 TEXT_CHANGED and leaves the doc alone', async () => {
    const doc = docOf('<p>Alt</p>');
    const before = Y.encodeStateAsUpdate(doc);
    const api = await start(doc);
    const res = await api.post({ html: '<p>Neu</p>', expectedHash: 'nope' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TEXT_CHANGED');
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  });

  it('compares and writes on the live doc: a change between GET and POST is 409', async () => {
    const doc = docOf('<p>Alt</p>');
    const api = await start(doc);
    const { hash } = await api.get();
    paragraphOf(doc).insert(0, 'Ganz ');
    const res = await api.post({ html: '<p>Neu</p>', expectedHash: hash });
    expect(res.status).toBe(409);
    expect(readDocHtml(doc)).toBe('<p>Ganz Alt</p>');
  });

  it('refuses a doc with open suggestions only when asked to', async () => {
    const doc = docOf('<p>Alt</p>');
    paragraphOf(doc).format(0, 3, { deletion: { id: 1 } });
    const api = await start(doc);

    const refused = await api.post({ html: '<p>Neu</p>', refuseOpenSuggestions: true });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('OPEN_SUGGESTIONS');
    expect(paragraphOf(doc).toDelta()).toHaveLength(1);

    expect((await api.post({ html: '<p>Neu</p>' })).status).toBe(200);
  });

  it('rejects options of the wrong type', async () => {
    const api = await start(docOf('<p>Alt</p>'));
    expect((await api.post({ html: '<p>Neu</p>', expectedHash: 1 })).status).toBe(400);
    expect((await api.post({ html: '<p>Neu</p>', refuseOpenSuggestions: 'ja' })).status).toBe(400);
  });

  it('reads a never-stored doc as the editor will open it, so its hash can be written against', async () => {
    const api = await start(new Y.Doc(), {
      open: false,
      stored: false,
      template: '<p>Vorlage</p>',
    });
    const body = await api.get();
    expect(body.html).toBe('<p>Vorlage</p>');
    expect(body.hash).toBe(docTextHash('<p>Vorlage</p>'));
    expect((await api.post({ html: '<p>Neu</p>', expectedHash: body.hash })).status).toBe(200);
  });

  it('puts no template into a canvas doc, which has no prose fragment', async () => {
    const doc = new Y.Doc();
    doc.getMap('formState').set('line1', 'A');
    const api = await start(doc, { open: false, template: '<p>Vorlage</p>' });

    expect(await api.get()).toMatchObject({ html: '', hasYState: false, live: false });
    expect(api.initializeWithTemplate).not.toHaveBeenCalled();
  });

  const signalsOf = (doc: Y.Doc) => docSignals(doc.getXmlFragment('document-store'));

  /** A block as y-prosemirror stores it, with what the HTML path cannot produce. */
  function blockDoc(name: string, attributes: Record<string, string> = {}): Y.Doc {
    const doc = new Y.Doc();
    const block = new Y.XmlElement(name);
    for (const [key, value] of Object.entries(attributes)) block.setAttribute(key, value);
    const container = new Y.XmlElement('blockContainer');
    container.insert(0, [block]);
    const group = new Y.XmlElement('blockGroup');
    group.insert(0, [container]);
    doc.getXmlFragment('document-store').insert(0, [group]);
    return doc;
  }

  it.each<[string, Y.Doc, string]>([
    ['text colour', blockDoc('paragraph', { textColor: 'red' }), 'colors'],
    ['background', blockDoc('paragraph', { backgroundColor: 'red' }), 'colors'],
    ['alignment', blockDoc('paragraph', { textAlignment: 'center' }), 'colors'],
    ['checklist', blockDoc('checkListItem'), 'lists'],
    ['toggle list', blockDoc('toggleListItem'), 'lists'],
    ['video', blockDoc('video'), 'media'],
    ['audio', blockDoc('audio'), 'media'],
    ['file', blockDoc('file'), 'media'],
    ['mention', blockDoc('mention'), 'mentions'],
  ])('signals %s', (_name, doc, signal) => {
    expect(signalsOf(doc)).toEqual({ ...NO_SIGNALS, [signal]: true });
  });

  it('signals a colour mark on text and suggestion marks with a hash suffix', () => {
    const colored = docOf('<p>Alt</p>');
    paragraphOf(colored).format(0, 3, { textColor: { stringValue: 'red' } });
    expect(signalsOf(colored)).toEqual({ ...NO_SIGNALS, colors: true });

    for (const mark of ['insertion', 'deletion', 'modification--AbCd1234']) {
      const doc = docOf('<p>Alt</p>');
      paragraphOf(doc).format(0, 3, { [mark]: { id: 1 } });
      expect(signalsOf(doc)).toEqual({ ...NO_SIGNALS, openSuggestions: true });
    }
  });

  it.each<[string, Record<string, unknown> | null, boolean]>([
    ['an open thread', { resolved: false }, true],
    ['a resolved thread', { resolved: true }, false],
    ['a deleted thread', { resolved: false, deletedAt: 1 }, false],
    ['a thread that is gone', null, false],
  ])('signals a comment mark of %s: %#', (_name, thread, open) => {
    const doc = docOf('<p>Alt</p>');
    paragraphOf(doc).format(0, 3, { 'comment--AbCd1234': { threadId: 't1', orphan: false } });
    if (thread) doc.getMap('threads').set('t1', new Y.Map(Object.entries(thread)));
    expect(signalsOf(doc)).toEqual({ ...NO_SIGNALS, openComments: open });
  });

  it('signals nothing for a plain doc with default block settings', () => {
    const doc = blockDoc('paragraph', {
      textColor: 'default',
      backgroundColor: 'default',
      textAlignment: 'left',
    });
    expect(signalsOf(doc)).toEqual(NO_SIGNALS);
  });
});
