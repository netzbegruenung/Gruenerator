import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, get as httpGet, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PDFDocument, PDFName, degrees } from '@cantoo/pdf-lib';
import { seedPdfYdoc } from '@gruenerator/contracts/pdf-editor-ydoc';
import express from 'express';
import * as Y from 'yjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** `fetch` adds `Cache-Control: no-cache` to conditional requests, which bypasses a 304. */
function conditionalStatus(
  url: string,
  etag: string,
  extra: Record<string, string> = {}
): Promise<number> {
  return new Promise((resolve, reject) => {
    httpGet(url, { headers: { ...extra, 'If-None-Match': etag } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    }).on('error', reject);
  });
}

const filesDir = mkdtempSync(join(tmpdir(), 'pdf-editor-routes-'));
const sourcePath = join(filesDir, 'src1.pdf');
writeFileSync(sourcePath, Buffer.alloc(300, 'a'));

const DOC_ID = '11111111-1111-4111-8111-111111111111';
const PAGE_ID = '22222222-2222-4222-8222-222222222222';
const COMMENT_ID = '33333333-3333-4333-8333-333333333333';

const repo = vi.hoisted(() => ({
  getPdfDocument: vi.fn(),
  createPdfDocument: vi.fn(),
  addSource: vi.fn(),
  listPdfComments: vi.fn(),
  createPdfComment: vi.fn(),
  setPdfCommentResolved: vi.fn(),
}));
const storage = vi.hoisted(() => ({
  readSource: vi.fn(),
  readImage: vi.fn(),
  sourceFilePath: vi.fn(),
  imageFile: vi.fn(),
  writeImage: vi.fn(),
}));
const pgQuery = vi.hoisted(() => vi.fn());
const loadYjsDoc = vi.hoisted(() => vi.fn());
const detectFields = vi.hoisted(() => vi.fn());
const renderEditedPdf = vi.hoisted(() => vi.fn());
const authorizeDocumentScope = vi.hoisted(() => vi.fn());

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: pgQuery }),
}));
vi.mock('../../services/pdfEditor/pdfDocumentRepository.js', () => repo);
vi.mock('../../services/pdfEditor/pdfStorage.js', () => storage);
vi.mock('../../services/docs/liveYjsDoc.js', () => ({ loadLiveYjsDoc: loadYjsDoc }));
vi.mock('../../services/pdfEditor/fieldDetection.js', () => ({ detectFields }));
vi.mock('../chat/services/documentScopeAccess.js', () => ({ authorizeDocumentScope }));
vi.mock('../../services/pdfEditor/renderEditedPdf.js', () => ({
  renderEditedPdf,
  MAX_REDACTED_PAGES: 200,
  TooManyRedactedPagesError: class TooManyRedactedPagesError extends Error {},
}));

import { mountPdfEditorContractRouter } from './pdfEditorContractRouter.js';
import { pdfEditorFilesRouter } from './pdfEditorFiles.js';

const sources = [{ id: 'src1', filename: 'a.pdf', pageCount: 1, fileSize: 10 }];
const doc = {
  id: DOC_ID,
  title: 'Antrag',
  created_by: 'owner',
  permissions: {
    owner: { level: 'owner' },
    viewer1: { level: 'viewer' },
    editor1: { level: 'editor' },
  },
  is_public: false,
  share_mode: null,
  share_permission: null,
  sources,
};

let server: Server;
let base = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const id = req.header('x-user');
    if (id) (req as unknown as { user: { id: string } }).user = { id };
    next();
  });
  mountPdfEditorContractRouter(app);
  app.use('/api/pdf-documents', pdfEditorFilesRouter);
  await new Promise<void>((resolve) => {
    server = createServer(app).listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  vi.clearAllMocks();
  repo.getPdfDocument.mockImplementation(async (id: string) => (id === DOC_ID ? doc : null));
  detectFields.mockResolvedValue([]);
  pgQuery.mockResolvedValue([]);
});

const call = (path: string, user: string | null, init: RequestInit = {}) =>
  fetch(`${base}/api/pdf-documents${path}`, {
    ...init,
    headers: { ...(user ? { 'x-user': user } : {}), ...(init.headers ?? {}) },
  });

function form(bytes: Uint8Array | Buffer, name: string, type: string): FormData {
  const data = new FormData();
  data.append('file', new Blob([new Uint8Array(bytes)], { type }), name);
  return data;
}

async function makePdf(setup?: (d: PDFDocument) => void): Promise<Buffer> {
  const d = await PDFDocument.create();
  d.addPage([200, 300]);
  setup?.(d);
  return Buffer.from(await d.save());
}

describe('from-chat-attachment', () => {
  const THREAD = '44444444-4444-4444-8444-444444444444';
  const send = (body: unknown, user: string | null = 'owner') =>
    call('/from-chat-attachment', user, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('creates a document with one source from the kept bytes', async () => {
    const pdf = await makePdf();
    pgQuery.mockResolvedValue([{ file_data: pdf.toString('base64') }]);
    repo.createPdfDocument.mockResolvedValue({ id: DOC_ID });

    const res = await send({ threadId: THREAD, name: 'Antrag Kita.pdf' });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: DOC_ID });
    const input = repo.createPdfDocument.mock.calls[0][0];
    expect(input.userId).toBe('owner');
    expect(input.title).toBe('Antrag Kita');
    expect(input.edits.pages).toHaveLength(1);
    const [sql, params] = pgQuery.mock.calls[0];
    expect(sql).toContain('t.deleted_at IS NULL');
    expect(sql).toContain("mime_type = 'application/pdf'");
    expect(params).toEqual([THREAD, 'owner', 'Antrag Kita.pdf']);
  });

  it('answers 404 when no matching row exists (other user, trashed thread, non-pdf)', async () => {
    pgQuery.mockResolvedValue([]);
    const res = await send({ threadId: THREAD, name: 'x.pdf' });
    expect(res.status).toBe(404);
    expect(repo.createPdfDocument).not.toHaveBeenCalled();
  });

  it('answers 422 for a malformed body', async () => {
    const res = await send({ threadId: 'nope', name: 'x.pdf' });
    expect(res.status).toBe(422);
  });

  it('answers 422 when the kept bytes are not a pdf', async () => {
    pgQuery.mockResolvedValue([{ file_data: Buffer.from('hallo').toString('base64') }]);
    const res = await send({ threadId: THREAD, name: 'x.pdf' });
    expect(res.status).toBe(422);
  });
});

describe('from-document', () => {
  const UPLOAD = '55555555-5555-4555-8555-555555555555';
  const originals = mkdtempSync(join(tmpdir(), 'pdf-editor-originals-'));
  const send = (body: unknown, user: string | null = 'member') =>
    call('/from-document', user, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  beforeAll(() => {
    process.env.DOCUMENT_ORIGINALS_DIR = originals;
  });
  afterAll(() => {
    delete process.env.DOCUMENT_ORIGINALS_DIR;
  });
  beforeEach(() => {
    authorizeDocumentScope.mockImplementation(async (userId: string, ids: string[]) => ({
      documentIds: userId === 'member' ? ids : [],
      documentNotebookIds: {},
    }));
  });

  it('copies a readable upload into a new PDF owned by the reader', async () => {
    writeFileSync(join(originals, 'upload.pdf'), await makePdf());
    pgQuery.mockResolvedValue([{ filename: 'Antrag Kita.pdf', file_path: 'upload.pdf' }]);
    repo.createPdfDocument.mockResolvedValue({ id: DOC_ID });

    const res = await send({ documentId: UPLOAD });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: DOC_ID });
    expect(authorizeDocumentScope).toHaveBeenCalledWith('member', [UPLOAD]);
    const input = repo.createPdfDocument.mock.calls[0][0];
    expect(input.userId).toBe('member');
    expect(input.title).toBe('Antrag Kita');
    expect(pgQuery.mock.calls[0][0]).toContain('deleted_at IS NULL');
  });

  it('answers 404 without reading anything when the user may not read the upload', async () => {
    const res = await send({ documentId: UPLOAD }, 'stranger');
    expect(res.status).toBe(404);
    expect(pgQuery).not.toHaveBeenCalled();
    expect(repo.createPdfDocument).not.toHaveBeenCalled();
  });

  it('answers 404 when no PDF original is kept (old upload, non-pdf, missing file)', async () => {
    for (const row of [
      { filename: 'Antrag.pdf', file_path: null },
      { filename: 'Tabelle.xlsx', file_path: 'upload.pdf' },
      { filename: 'Antrag.pdf', file_path: 'missing.pdf' },
    ]) {
      pgQuery.mockResolvedValueOnce([row]);
      expect((await send({ documentId: UPLOAD })).status).toBe(404);
    }
    expect(repo.createPdfDocument).not.toHaveBeenCalled();
  });

  it('answers 422 for a malformed body', async () => {
    expect((await send({ documentId: 'nope' })).status).toBe(422);
  });
});

describe('upload', () => {
  it('normalises boxes, keeps /Rotate and stores the normalised bytes', async () => {
    const pdf = await makePdf((d) => {
      const page = d.getPage(0);
      page.setCropBox(10, 20, 100, 150);
      page.node.set(PDFName.of('TrimBox'), d.context.obj([0, 0, 50, 50]));
      page.setRotation(degrees(90));
    });
    repo.createPdfDocument.mockResolvedValue({ id: DOC_ID });

    const res = await call('', 'owner', {
      method: 'POST',
      body: form(pdf, 'Mein Antrag.pdf', 'application/pdf'),
    });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: DOC_ID });
    const input = repo.createPdfDocument.mock.calls[0][0];
    expect(input.title).toBe('Mein Antrag');
    expect(input.source.id).toMatch(/^[0-9a-f]{32}$/);
    expect(input.edits.pages).toEqual([
      expect.objectContaining({
        source: input.source.id,
        index: 0,
        rotation: 90,
        width: 100,
        height: 150,
      }),
    ]);
    expect(detectFields).toHaveBeenCalledWith(input.bytes, input.edits.pages);

    const stored = await PDFDocument.load(input.bytes);
    const page = stored.getPage(0);
    expect(page.getMediaBox()).toMatchObject({ x: 10, y: 20, width: 100, height: 150 });
    expect(page.getCropBox()).toMatchObject({ x: 10, y: 20, width: 100, height: 150 });
    expect(page.node.has(PDFName.of('TrimBox'))).toBe(false);
  });

  it('answers 422 for an encrypted pdf and creates nothing', async () => {
    const d = await PDFDocument.create();
    d.addPage();
    d.encrypt({ userPassword: 'u', ownerPassword: 'o' });
    const res = await call('', 'owner', {
      method: 'POST',
      body: form(Buffer.from(await d.save()), 'x.pdf', 'application/pdf'),
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: 'Das PDF ist verschlüsselt und kann nicht bearbeitet werden.',
    });
    expect(repo.createPdfDocument).not.toHaveBeenCalled();
  });

  it('answers 422 for something that is not a pdf', async () => {
    const res = await call('', 'owner', {
      method: 'POST',
      body: form(Buffer.from('hallo welt'), 'x.pdf', 'application/pdf'),
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'Die Datei ist kein lesbares PDF.' });
    expect(repo.createPdfDocument).not.toHaveBeenCalled();
  });

  it('answers 413 above 50 MB', async () => {
    const big = Buffer.alloc(50 * 1024 * 1024 + 1024, 0x20);
    const res = await call('', 'owner', {
      method: 'POST',
      body: form(big, 'x.pdf', 'application/pdf'),
    });
    expect(res.status).toBe(413);
    expect(repo.createPdfDocument).not.toHaveBeenCalled();
  });
});

describe('access', () => {
  it('shows a viewer canWrite:false, refuses sources with 403, allows the export', async () => {
    const get = await call(`/${DOC_ID}`, 'viewer1');
    expect(get.status).toBe(200);
    expect(await get.json()).toEqual({ title: 'Antrag', sources, canWrite: false });

    const add = await call(`/${DOC_ID}/sources`, 'viewer1', {
      method: 'POST',
      body: form(await makePdf(), 'b.pdf', 'application/pdf'),
    });
    expect(add.status).toBe(403);
    expect(repo.addSource).not.toHaveBeenCalled();

    const seeded = new Y.Doc();
    seedPdfYdoc(seeded, {
      v: 1,
      pages: [{ id: PAGE_ID, source: 'src1', index: 0, rotation: 0, width: 100, height: 100 }],
      items: [],
      fields: [],
      fieldStates: {},
      signatures: {},
    });
    loadYjsDoc.mockResolvedValue(seeded);
    renderEditedPdf.mockResolvedValue({
      bytes: Buffer.from('%PDF-out'),
      warnings: {
        skippedUnconfirmed: 3,
        skippedFields: [{ fieldId: 'a', reason: 'x' }],
        droppedChars: 2,
        droppedComments: 4,
      },
    });
    const exp = await call(`/${DOC_ID}/export`, 'viewer1');
    expect(exp.status).toBe(200);
    expect(exp.headers.get('content-type')).toBe('application/pdf');
    expect(exp.headers.get('content-disposition')).toContain('Antrag.pdf');
    expect(exp.headers.get('x-skipped-unconfirmed')).toBe('3');
    expect(exp.headers.get('x-skipped-fields')).toBe('1');
    expect(exp.headers.get('x-dropped-chars')).toBe('2');
    expect(exp.headers.get('x-dropped-comments')).toBe('4');
    // Only the init state exists: the export renders the seeded values.
    expect(renderEditedPdf.mock.calls[0][0].edits.pages[0].id).toBe(PAGE_ID);
  });

  it('builds a safe Content-Disposition for a title with a lone surrogate and RFC 5987 specials', async () => {
    const seeded = new Y.Doc();
    seedPdfYdoc(seeded, {
      v: 1,
      pages: [{ id: PAGE_ID, source: 'src1', index: 0, rotation: 0, width: 100, height: 100 }],
      items: [],
      fields: [],
      fieldStates: {},
      signatures: {},
    });
    loadYjsDoc.mockResolvedValue(seeded);
    repo.getPdfDocument.mockResolvedValue({ ...doc, title: "Antrag (1)! o'brien \ud800" });
    renderEditedPdf.mockResolvedValue({
      bytes: Buffer.from('%PDF-out'),
      warnings: { skippedUnconfirmed: 0, skippedFields: [], droppedChars: 0, droppedComments: 0 },
    });
    const exp = await call(`/${DOC_ID}/export`, 'owner');
    expect(exp.status).toBe(200);
    const header = exp.headers.get('content-disposition') ?? '';
    expect(header).toContain("filename*=UTF-8''Antrag%20%281%29%21%20o%27brien%20%EF%BF%BD.pdf");
  });

  it('answers 404, not 403, for a document the person cannot read', async () => {
    for (const path of ['', '/sources/src1', '/export', '/comments']) {
      const res = await call(`/${DOC_ID}${path}`, 'stranger');
      expect(res.status).toBe(404);
    }
    const add = await call(`/${DOC_ID}/sources`, 'stranger', {
      method: 'POST',
      body: form(await makePdf(), 'b.pdf', 'application/pdf'),
    });
    expect(add.status).toBe(404);
  });
});

describe('export', () => {
  it('answers 409 when the Yjs document or its edits are missing', async () => {
    loadYjsDoc.mockResolvedValue(null);
    expect((await call(`/${DOC_ID}/export`, 'owner')).status).toBe(409);
    loadYjsDoc.mockResolvedValue(new Y.Doc());
    const res = await call(`/${DOC_ID}/export`, 'owner');
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Dieses PDF konnte nicht gelesen werden.' });
    expect(renderEditedPdf).not.toHaveBeenCalled();
  });
});

describe('export comments', () => {
  const C = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;
  const base = {
    pageId: PAGE_ID,
    x: 5,
    y: 6,
    authorId: null,
    createdAt: '2026-12-01T10:00:00.000Z',
  };
  beforeEach(() => {
    const d = new Y.Doc();
    seedPdfYdoc(d, {
      v: 1,
      pages: [{ id: PAGE_ID, source: 'src1', index: 0, rotation: 0, width: 100, height: 100 }],
      items: [],
      fields: [],
      fieldStates: {},
      signatures: {},
    });
    loadYjsDoc.mockResolvedValue(d);
    renderEditedPdf.mockResolvedValue({
      bytes: Buffer.from('%PDF'),
      warnings: { skippedUnconfirmed: 0, skippedFields: [], droppedChars: 0, droppedComments: 0 },
    });
    repo.listPdfComments.mockResolvedValue([
      { ...base, id: C(1), parentId: null, authorName: 'Anna', body: 'offen', resolved: false },
      { ...base, id: C(2), parentId: C(1), authorName: null, body: 'Antwort', resolved: false },
      { ...base, id: C(3), parentId: null, authorName: 'Ben', body: 'erledigt', resolved: true },
    ]);
  });

  it('passes no comments without the query', async () => {
    await call(`/${DOC_ID}/export`, 'owner');
    expect(renderEditedPdf.mock.calls.at(-1)?.[0].comments).toEqual([]);
    await call(`/${DOC_ID}/export?comments=yes`, 'owner');
    expect(renderEditedPdf.mock.calls.at(-1)?.[0].comments).toEqual([]);
  });

  it('passes unresolved top-level comments with their replies for comments=1', async () => {
    await call(`/${DOC_ID}/export?comments=1`, 'owner');
    expect(renderEditedPdf.mock.calls.at(-1)?.[0].comments).toEqual([
      {
        pageId: PAGE_ID,
        x: 5,
        y: 6,
        body: 'offen',
        authorName: 'Anna',
        createdAt: '2026-12-01T10:00:00.000Z',
        replies: [{ body: 'Antwort', authorName: null, createdAt: '2026-12-01T10:00:00.000Z' }],
      },
    ]);
  });
});

describe('export work limits', () => {
  const seeded = () => {
    const d = new Y.Doc();
    seedPdfYdoc(d, {
      v: 1,
      pages: [{ id: PAGE_ID, source: 'src1', index: 0, rotation: 0, width: 100, height: 100 }],
      items: [],
      fields: [],
      fieldStates: {},
      signatures: {},
    });
    return d;
  };
  const noWarnings = {
    skippedUnconfirmed: 0,
    skippedFields: [],
    droppedChars: 0,
    droppedComments: 0,
  };

  it('answers 503 with Retry-After when two exports are already running', async () => {
    loadYjsDoc.mockImplementation(async () => seeded());
    const held: Array<() => void> = [];
    renderEditedPdf.mockImplementation(
      () =>
        new Promise((resolve) => {
          held.push(() => resolve({ bytes: Buffer.from('%PDF'), warnings: noWarnings }));
        })
    );
    const a = call(`/${DOC_ID}/export`, 'owner');
    const b = call(`/${DOC_ID}/export`, 'owner');
    await vi.waitFor(() => expect(held).toHaveLength(2));
    const third = await call(`/${DOC_ID}/export`, 'owner');
    expect(third.status).toBe(503);
    expect(third.headers.get('retry-after')).toBe('10');
    held.forEach((release) => release());
    expect((await a).status).toBe(200);
    expect((await b).status).toBe(200);
  });

  it('answers 422 too_many_redacted_pages', async () => {
    loadYjsDoc.mockImplementation(async () => seeded());
    const { TooManyRedactedPagesError } =
      await import('../../services/pdfEditor/renderEditedPdf.js');
    renderEditedPdf.mockRejectedValue(new TooManyRedactedPagesError());
    const res = await call(`/${DOC_ID}/export`, 'owner');
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'too_many_redacted_pages', limit: 200 });
  });
});

describe('sources', () => {
  it('streams a listed source with immutable private cache headers', async () => {
    storage.sourceFilePath.mockReturnValue(sourcePath);
    const res = await call(`/${DOC_ID}/sources/src1`, 'owner');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect(storage.sourceFilePath).toHaveBeenCalledWith(DOC_ID, 'src1');
  });

  it('answers a Range request with 206 and exactly those bytes', async () => {
    storage.sourceFilePath.mockReturnValue(sourcePath);
    const res = await call(`/${DOC_ID}/sources/src1`, 'owner', {
      headers: { Range: 'bytes=0-99' },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 0-99/300');
    expect((await res.arrayBuffer()).byteLength).toBe(100);
  });

  it('answers 416 for an unsatisfiable Range instead of a server error', async () => {
    storage.sourceFilePath.mockReturnValue(sourcePath);
    const res = await call(`/${DOC_ID}/sources/src1`, 'owner', {
      headers: { Range: 'bytes=900-999' },
    });
    expect(res.status).toBe(416);
    expect(res.headers.get('content-range')).toBe('bytes */300');
  });

  it('answers 304 for a repeated GET with If-None-Match', async () => {
    storage.sourceFilePath.mockReturnValue(sourcePath);
    const first = await call(`/${DOC_ID}/sources/src1`, 'owner');
    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();
    expect(
      await conditionalStatus(`${base}/api/pdf-documents/${DOC_ID}/sources/src1`, etag ?? '', {
        'x-user': 'owner',
      })
    ).toBe(304);
  });

  it('answers 404 when the listed source has no file', async () => {
    storage.sourceFilePath.mockReturnValue(join(filesDir, 'missing.pdf'));
    expect((await call(`/${DOC_ID}/sources/src1`, 'owner')).status).toBe(404);
  });

  it('answers 404 for a traversal id or an unlisted source and never reads', async () => {
    expect((await call(`/${DOC_ID}/sources/..%2Fx`, 'owner')).status).toBe(404);
    expect((await call(`/${DOC_ID}/sources/other`, 'owner')).status).toBe(404);
    expect(storage.sourceFilePath).not.toHaveBeenCalled();
  });

  it('adds a source with fresh server-side ids and answers 409 at the limit', async () => {
    repo.addSource.mockResolvedValueOnce('ok');
    const ok = await call(`/${DOC_ID}/sources`, 'editor1', {
      method: 'POST',
      body: form(await makePdf(), 'b.pdf', 'application/pdf'),
    });
    expect(ok.status).toBe(201);
    const body = await ok.json();
    expect(body.source.id).toMatch(/^[0-9a-f]{32}$/);
    expect(body.pages).toHaveLength(1);
    expect(body.pages[0]).toMatchObject({ source: body.source.id, index: 0, rotation: 0 });
    expect(body.pages[0].id).toMatch(/^[0-9a-f-]{36}$/);

    repo.addSource.mockResolvedValueOnce('limit');
    const full = await call(`/${DOC_ID}/sources`, 'editor1', {
      method: 'POST',
      body: form(await makePdf(), 'b.pdf', 'application/pdf'),
    });
    expect(full.status).toBe(409);
    expect(await full.json()).toEqual({ error: 'Ein PDF kann höchstens 10 Quellen haben.' });
  });
});

describe('images', () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  it('stores a sniffed png under a server-side id', async () => {
    const res = await call(`/${DOC_ID}/images`, 'editor1', {
      method: 'POST',
      body: form(PNG, '../evil.png', 'image/png'),
    });
    expect(res.status).toBe(201);
    const { imageId } = await res.json();
    expect(imageId).toMatch(/^[0-9a-f]{32}$/);
    expect(storage.writeImage).toHaveBeenCalledWith(DOC_ID, imageId, expect.any(Buffer), 'png');
  });

  it('does not trust the mimetype', async () => {
    const res = await call(`/${DOC_ID}/images`, 'editor1', {
      method: 'POST',
      body: form(Buffer.from('<svg onload=alert(1)>'), 'x.png', 'image/png'),
    });
    expect(res.status).toBe(422);
    expect(storage.writeImage).not.toHaveBeenCalled();
  });

  it('refuses a viewer with 403 and answers 413 above 10 MB', async () => {
    const viewer = await call(`/${DOC_ID}/images`, 'viewer1', {
      method: 'POST',
      body: form(PNG, 'x.png', 'image/png'),
    });
    expect(viewer.status).toBe(403);
    const big = Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]);
    const res = await call(`/${DOC_ID}/images`, 'editor1', {
      method: 'POST',
      body: form(big, 'x.png', 'image/png'),
    });
    expect(res.status).toBe(413);
  });

  it('serves an image and answers 404 for an unsafe id', async () => {
    const imagePath = join(filesDir, 'abc123.png');
    writeFileSync(imagePath, PNG);
    storage.imageFile.mockResolvedValue({ path: imagePath, mime: 'image/png' });
    const ok = await call(`/${DOC_ID}/images/abc123`, 'viewer1');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/png');
    expect(ok.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect((await call(`/${DOC_ID}/images/..%2Fx`, 'viewer1')).status).toBe(404);
    expect(storage.imageFile).toHaveBeenCalledTimes(1);
  });
});

describe('comments', () => {
  const comment = {
    id: COMMENT_ID,
    parentId: null,
    pageId: PAGE_ID,
    x: 1,
    y: 2,
    authorId: null,
    authorName: null,
    body: 'Hallo',
    resolved: false,
    createdAt: '2026-12-01T10:00:00.000Z',
  };
  const json = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  it('lets a viewer list but not create or resolve', async () => {
    repo.listPdfComments.mockResolvedValue([comment]);
    const list = await call(`/${DOC_ID}/comments`, 'viewer1');
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ comments: [comment] });

    const create = await call(
      `/${DOC_ID}/comments`,
      'viewer1',
      json({ pageId: PAGE_ID, x: 1, y: 2, body: 'x' })
    );
    expect(create.status).toBe(403);
    const patch = await call(`/${DOC_ID}/comments/${COMMENT_ID}`, 'viewer1', {
      ...json({ resolved: true }),
      method: 'PATCH',
    });
    expect(patch.status).toBe(403);
    expect(repo.createPdfComment).not.toHaveBeenCalled();
    expect(repo.setPdfCommentResolved).not.toHaveBeenCalled();
  });

  it('takes the author from the session and lets a writer resolve', async () => {
    repo.createPdfComment.mockResolvedValue(comment);
    const create = await call(
      `/${DOC_ID}/comments`,
      'editor1',
      json({ pageId: PAGE_ID, x: 1, y: 2, body: 'Hallo', authorId: 'someone-else' })
    );
    expect(create.status).toBe(201);
    expect(repo.createPdfComment).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: DOC_ID, authorId: 'editor1', parentId: null })
    );

    repo.setPdfCommentResolved.mockResolvedValue({ ...comment, resolved: true });
    const patch = await call(`/${DOC_ID}/comments/${COMMENT_ID}`, 'editor1', {
      ...json({ resolved: true }),
      method: 'PATCH',
    });
    expect(patch.status).toBe(200);
    expect(repo.setPdfCommentResolved).toHaveBeenCalledWith(DOC_ID, COMMENT_ID, true);

    repo.setPdfCommentResolved.mockResolvedValue(null);
    const missing = await call(`/${DOC_ID}/comments/${COMMENT_ID}`, 'editor1', {
      ...json({ resolved: true }),
      method: 'PATCH',
    });
    expect(missing.status).toBe(404);
  });
});
