/**
 * POST /api/docs/:id/duplicate copies the Yjs state, not the `content` preview.
 * Database and Hocuspocus transport are mocked; the Yjs copying runs for real.
 */
import { gunzipSync } from 'node:zlib';

import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import express from 'express';
import * as Y from 'yjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

const m = vi.hoisted(() => ({
  original: {} as Record<string, unknown>,
  inserted: [] as Record<string, unknown>[],
  init: new Map<string, Buffer>(),
  failInit: false,
  internal: vi.fn(),
  persisted: vi.fn(),
}));

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => {
  type Row = Record<string, unknown>;
  type Tx = { rows: Row[]; init: [string, Buffer][] };
  const db = {
    query: async (sql: string) => (sql.trim().startsWith('SELECT') ? [m.original] : []),
    // Writes become visible only when the callback resolves, as with a real commit.
    transaction: async (callback: (tx: Tx) => Promise<unknown>) => {
      const tx: Tx = { rows: [], init: [] };
      const result = await callback(tx);
      m.inserted.push(...tx.rows);
      for (const [id, data] of tx.init) m.init.set(id, data);
      return result;
    },
    transactionQuery: async (tx: Tx, _sql: string, params: unknown[]) => {
      const [title, createdBy, subtype, , content] = params;
      const row = {
        id: 'copy-1',
        title,
        created_by: createdBy,
        document_subtype: subtype,
        content,
      };
      tx.rows.push(row);
      return [row];
    },
    transactionExec: async (tx: Tx, _sql: string, params: unknown[]) => {
      if (m.failInit) throw new Error('disk full');
      tx.init.push([params[0] as string, params[1] as Buffer]);
      return { changes: 1 };
    },
  };
  return { ...(await importOriginal<object>()), getPostgresInstance: () => db };
});
vi.mock('../../services/docs/documentAccess.js', () => ({
  checkDocumentAccess: async () => ({ hasAccess: true }),
}));
vi.mock('../../services/collab/hocuspocusInternal.js', () => ({
  hocuspocusInternalOrNull: m.internal,
}));
vi.mock('../../services/docs/yjsDocLoader.js', () => ({ loadYjsDoc: m.persisted }));

const { default: router } = await import('./documentController.js');

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: 'u1' } as NonNullable<express.Request['user']>;
    next();
  });
  app.use('/api/docs', router);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/docs`;
});

afterAll(() => void server.close());

const duplicate = () => fetch(`${base}/src/duplicate`, { method: 'POST' });

function document(subtype: string, content: string | null): void {
  m.original = { id: 'src', title: 'Original', document_subtype: subtype, content };
}

function live(doc: Y.Doc): void {
  m.internal.mockResolvedValue({
    update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64'),
  });
}

function copiedDoc(): Y.Doc {
  const data = m.init.get('copy-1');
  expect(data).toBeDefined();
  const doc = new Y.Doc();
  Y.applyUpdate(doc, gunzipSync(data!));
  return doc;
}

const fragmentOf = (doc: Y.Doc) => doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);

function textDoc(html: string): Y.Doc {
  const doc = new Y.Doc();
  injectHtmlIntoFragment(fragmentOf(doc), html);
  return doc;
}

function textNodes(node: Y.XmlFragment | Y.XmlElement): Y.XmlText[] {
  return node.toArray().flatMap((child) => {
    if (child instanceof Y.XmlText) return [child];
    return child instanceof Y.XmlElement ? textNodes(child) : [];
  });
}

const LONG_HTML = `<h1>Titel</h1>${'<p>Radwege für alle in der ganzen Stadt.</p>'.repeat(300)}<p>Schlusssatz</p>`;

beforeEach(() => {
  m.inserted.length = 0;
  m.init.clear();
  m.failInit = false;
  m.internal.mockReset().mockResolvedValue(null);
  m.persisted.mockReset().mockResolvedValue(null);
});

describe('POST /api/docs/:id/duplicate', () => {
  it('copies a document of more than 10,000 characters completely', async () => {
    const source = textDoc(LONG_HTML);
    expect(fragmentOf(source).toString().length).toBeGreaterThan(10_000);
    document('blank', LONG_HTML.slice(0, 2000));
    m.persisted.mockResolvedValue(source);

    const res = await duplicate();

    expect(res.status).toBe(201);
    expect(m.inserted[0]).toMatchObject({ title: 'Original (Kopie)', created_by: 'u1' });
    expect(m.inserted[0].content).toContain('Schlusssatz');
    expect(fragmentOf(copiedDoc()).toString()).toBe(fragmentOf(source).toString());
  });

  it('includes live text that is not stored yet', async () => {
    document('antrag', '<p>alt</p>');
    m.persisted.mockResolvedValue(textDoc('<p>alt</p>'));
    live(textDoc('<p>gerade getippt</p>'));

    await duplicate();

    expect(fragmentOf(copiedDoc()).toString()).toContain('gerade getippt');
    expect(m.inserted[0].content).toContain('gerade getippt');
  });

  it('keeps colours, image details and tables, drops comments and chat', async () => {
    const source = textDoc(
      '<p><span style="color: red">rot</span> <strong>fett</strong> kommentiert vorschlag</p>' +
        '<figure><img src="https://example.org/a.png" alt="Alt"><figcaption>Bildtext</figcaption></figure>' +
        '<table><tr><td>Zelle</td></tr></table>'
    );
    const box = new Y.XmlElement('callout');
    box.setAttribute('variant', 'info');
    box.insert(0, [new Y.XmlText('Infokasten')]);
    fragmentOf(source).push([box]);
    const paragraph = textNodes(fragmentOf(source))[0]!;
    const plain = paragraph.toString();
    paragraph.insert(paragraph.length, ' neu', { insertion: { id: 7 } });
    const withSuggestion = fragmentOf(source).toString();
    // BlockNote's comment mark overlaps itself, so y-prosemirror hashes its name.
    paragraph.format(0, 3, { 'comment--AbCd1234': { threadId: 't1', orphan: false } });
    paragraph.format(1, 4, { comment: { threadId: 't2', orphan: false } });
    source.getMap('threads').set('t1', { body: 'geheim' });
    source.getMap('suggestions').set('7', { name: 'Kim' });
    source.getMap('meta').set('suggestChanges', true);
    source.getArray('chat').push(['Nachricht']);
    expect(plain).toContain('rot');
    live(source);
    document('blank', '<p>rot</p>');

    await duplicate();

    const copy = copiedDoc();
    // Where an anchor ended, Yjs may keep two runs with the same formatting.
    expect(fragmentOf(copy).toString().replaceAll('</bold><bold>', '')).toBe(withSuggestion);
    expect(JSON.stringify(textNodes(fragmentOf(copy)).map((t) => t.toDelta()))).not.toContain(
      'threadId'
    );
    expect([...copy.share.keys()]).toEqual([DOCUMENT_FRAGMENT_NAME]);
  });

  it('copies a never-opened document from its full content', async () => {
    document('blank', LONG_HTML);

    const res = await duplicate();

    expect(res.status).toBe(201);
    expect(m.inserted[0].content).toBe(LONG_HTML);
    expect(m.init.size).toBe(0);
  });

  it('duplicates an empty document to an empty one', async () => {
    document('blank', null);

    const res = await duplicate();

    expect(res.status).toBe(201);
    expect(m.inserted[0].content).toBe('');
  });

  it.each([
    ['sheets', '<table data-preview="sheet"></table>', 'sheetMeta'],
    ['presentations', '<ol data-preview="slides"></ol>', 'presentationMeta'],
    ['boards', '{"board_type":"kanban"}', 'rows'],
  ])(
    'copies the whole state of %s and leaves its content as it is',
    async (subtype, content, key) => {
      const source = new Y.Doc();
      source.getMap(key).set('snapshot', 'voll');
      live(source);
      document(subtype, content);

      await duplicate();

      expect(copiedDoc().getMap(key).get('snapshot')).toBe('voll');
      expect(m.inserted[0].content).toBe(content);
    }
  );

  it('answers with an error and creates nothing when the content cannot be read', async () => {
    document('blank', '<p>nur die Vorschau</p>');
    m.internal.mockRejectedValue(new Error('down'));
    m.persisted.mockRejectedValue(new Error('unreadable'));

    const res = await duplicate();

    expect(res.status).toBe(500);
    expect(m.inserted).toEqual([]);
  });

  it('leaves no half-made copy when the initial state cannot be written', async () => {
    document('blank', '<p>x</p>');
    m.persisted.mockResolvedValue(textDoc('<p>x</p>'));
    m.failInit = true;

    const res = await duplicate();

    expect(res.status).toBe(500);
    expect(m.inserted).toEqual([]);
  });
});
