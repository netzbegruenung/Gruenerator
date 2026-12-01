import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, get as httpGet, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** `fetch` adds `Cache-Control: no-cache` to conditional requests, which bypasses a 304. */
function conditionalStatus(url: string, etag: string): Promise<number> {
  return new Promise((resolve, reject) => {
    httpGet(url, { headers: { 'If-None-Match': etag } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    }).on('error', reject);
  });
}

const DOC_ID = '11111111-1111-4111-8111-111111111111';
const sources = [{ id: 'src1', filename: 'a.pdf', pageCount: 1, fileSize: 10 }];

const repo = vi.hoisted(() => ({
  getPublicPdfDocument: vi.fn(),
  getPdfDocument: vi.fn(),
  listPdfComments: vi.fn(),
  createPdfDocument: vi.fn(),
  addSource: vi.fn(),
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
const loadYjsDoc = vi.hoisted(() => vi.fn());
const readPdfEdits = vi.hoisted(() => vi.fn());
const renderEditedPdf = vi.hoisted(() => vi.fn());
const withExportSlot = vi.hoisted(() => vi.fn());

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: vi.fn() }),
}));
vi.mock('../../services/pdfEditor/pdfDocumentRepository.js', () => repo);
vi.mock('../../services/pdfEditor/pdfStorage.js', () => storage);
vi.mock('../../services/docs/liveYjsDoc.js', () => ({ loadLiveYjsDoc: loadYjsDoc }));
vi.mock('@gruenerator/contracts/pdf-editor-ydoc', () => ({ readPdfEdits }));
vi.mock('../../services/pdfEditor/exportGate.js', () => ({ withExportSlot }));
vi.mock('../../services/pdfEditor/fieldDetection.js', () => ({ detectFields: vi.fn() }));
vi.mock('../../services/pdfEditor/renderEditedPdf.js', () => ({
  renderEditedPdf,
  MAX_REDACTED_PAGES: 200,
  TooManyRedactedPagesError: class TooManyRedactedPagesError extends Error {},
}));

import { pdfEditorFilesRouter } from './pdfEditorFiles.js';
import { pdfEditorPublicRouter } from './pdfEditorPublic.js';

/** Stand-in for requireAuth: no session, no entry. */
const requireAuthStub: express.RequestHandler = (_req, res) => {
  res.status(401).json({ error: 'Authentication required' });
};

let server: Server;
let base = '';

beforeAll(async () => {
  const app = express();
  // Same order as routes.ts: public first, then the auth gate, then the member router.
  app.use('/api/pdf-documents/public', pdfEditorPublicRouter);
  app.use('/api/pdf-documents', requireAuthStub, pdfEditorFilesRouter);
  await new Promise<void>((resolve) => {
    server = createServer(app).listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  vi.clearAllMocks();
  repo.getPublicPdfDocument.mockImplementation(async (id: string) =>
    id === DOC_ID ? { id: DOC_ID, title: 'Antrag', sources } : null
  );
  loadYjsDoc.mockResolvedValue({});
  readPdfEdits.mockReturnValue({ edits: { v: 1 }, dropped: 0 });
  withExportSlot.mockImplementation((fn: () => Promise<unknown>) => fn());
  renderEditedPdf.mockResolvedValue({
    bytes: Buffer.from('%PDF-out'),
    warnings: { skippedUnconfirmed: 0, skippedFields: [], droppedChars: 0, droppedComments: 0 },
  });
  storage.sourceFilePath.mockReturnValue(sourcePath);
  storage.imageFile.mockResolvedValue({ mime: 'image/png', path: imagePath });
});

const filesDir = mkdtempSync(join(tmpdir(), 'pdf-editor-public-'));
const sourcePath = join(filesDir, 'src1.pdf');
const imagePath = join(filesDir, 'abc123.png');
writeFileSync(sourcePath, Buffer.alloc(300, 'a'));
writeFileSync(imagePath, Buffer.from('png'));

const get = (path: string) => fetch(`${base}/api/pdf-documents/public${path}`);

describe('public pdf routes', () => {
  it('serves title, sources and canWrite=false without a session', async () => {
    const res = await get(`/${DOC_ID}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: 'Antrag', sources, canWrite: false });
  });

  it('is not swallowed by the auth gate for other methods or comment paths', async () => {
    expect((await get(`/${DOC_ID}/comments`)).status).toBe(401);
    expect(
      (await fetch(`${base}/api/pdf-documents/public/${DOC_ID}`, { method: 'POST' })).status
    ).toBe(401);
    expect(repo.listPdfComments).not.toHaveBeenCalled();
  });

  it('streams a listed source and 404s an unlisted one', async () => {
    const ok = await get(`/${DOC_ID}/sources/src1`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('application/pdf');
    expect(ok.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect((await get(`/${DOC_ID}/sources/other`)).status).toBe(404);
    expect(storage.sourceFilePath).toHaveBeenCalledTimes(1);
  });

  it('answers Range with 206 and a repeated GET with 304', async () => {
    const ranged = await fetch(`${base}/api/pdf-documents/public/${DOC_ID}/sources/src1`, {
      headers: { Range: 'bytes=0-99' },
    });
    expect(ranged.status).toBe(206);
    expect((await ranged.arrayBuffer()).byteLength).toBe(100);
    const etag = (await get(`/${DOC_ID}/sources/src1`)).headers.get('etag') ?? '';
    expect(
      await conditionalStatus(`${base}/api/pdf-documents/public/${DOC_ID}/sources/src1`, etag)
    ).toBe(304);
  });

  it('streams an image and rejects a path-shaped image id', async () => {
    expect((await get(`/${DOC_ID}/images/abc123`)).status).toBe(200);
    expect((await get(`/${DOC_ID}/images/..%2Fsecret`)).status).toBe(404);
  });

  it('exports without a session and ignores ?comments=1', async () => {
    const res = await get(`/${DOC_ID}/export?comments=1`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(renderEditedPdf.mock.calls[0][0].comments).toEqual([]);
    expect(repo.listPdfComments).not.toHaveBeenCalled();
  });

  it('answers 503 + Retry-After when the export gate is busy', async () => {
    withExportSlot.mockResolvedValue('busy');
    const res = await get(`/${DOC_ID}/export`);
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('10');
  });

  it('answers 422 when the redacted-page budget is exceeded', async () => {
    const { TooManyRedactedPagesError } =
      await import('../../services/pdfEditor/renderEditedPdf.js');
    withExportSlot.mockRejectedValue(new TooManyRedactedPagesError());
    const res = await get(`/${DOC_ID}/export`);
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe('too_many_redacted_pages');
  });

  it.each(['/', '/sources/src1', '/images/abc', '/export'])(
    'answers 404 for a private, trashed or non-pdf document (%s)',
    async (suffix) => {
      repo.getPublicPdfDocument.mockResolvedValue(null);
      const res = await get(`/${DOC_ID}${suffix === '/' ? '' : suffix}`);
      expect(res.status).toBe(404);
      expect(storage.sourceFilePath).not.toHaveBeenCalled();
      expect(loadYjsDoc).not.toHaveBeenCalled();
    }
  );

  it.each(['not-a-uuid', '1234', '11111111-1111-4111-8111-11111111111Z'])(
    'answers 404 for the malformed id %s without querying',
    async (id) => {
      expect((await get(`/${id}`)).status).toBe(404);
      expect((await get(`/${id}/export`)).status).toBe(404);
      expect(repo.getPublicPdfDocument).not.toHaveBeenCalled();
    }
  );
});
