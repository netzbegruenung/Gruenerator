import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get as httpGet, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import express from 'express';
import * as Y from 'yjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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
  publicExportExists: vi.fn(),
  publicExportPath: vi.fn(),
  writePublicExport: vi.fn(),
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
  loadYjsDoc.mockImplementation(async () => yjsDoc());
  for (const name of readdirSync(filesDir)) {
    if (name.startsWith('public-export-')) rmSync(join(filesDir, name));
  }
  storage.publicExportPath.mockImplementation((_id: string, key: string) =>
    join(filesDir, `public-export-${key}.pdf`)
  );
  storage.publicExportExists.mockImplementation(async (_id: string, key: string) =>
    existsSync(join(filesDir, `public-export-${key}.pdf`))
  );
  storage.writePublicExport.mockImplementation(async (_id: string, key: string, bytes: Buffer) => {
    for (const name of readdirSync(filesDir)) {
      if (name.startsWith('public-export-')) rmSync(join(filesDir, name));
    }
    writeFileSync(join(filesDir, `public-export-${key}.pdf`), bytes);
  });
  readPdfEdits.mockReturnValue({ edits: { v: 1 }, dropped: 0 });
  withExportSlot.mockImplementation((fn: () => Promise<unknown>) => fn());
  renderEditedPdf.mockResolvedValue({
    bytes: Buffer.from('%PDF-out'),
    warnings: { skippedUnconfirmed: 0, skippedFields: [], droppedChars: 0, droppedComments: 0 },
  });
});

/** A Yjs doc whose state differs per `marker`, like a live edit would. */
function yjsDoc(marker = 'a'): Y.Doc {
  const doc = new Y.Doc();
  doc.clientID = 1;
  doc.getMap('m').set('marker', marker);
  return doc;
}

const filesDir = mkdtempSync(join(tmpdir(), 'pdf-editor-public-'));

const get = (path: string) => fetch(`${base}/api/pdf-documents/public${path}`);

describe('public pdf routes', () => {
  it('serves only the title without a session', async () => {
    const res = await get(`/${DOC_ID}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: 'Antrag' });
  });

  it('is not swallowed by the auth gate for other methods or comment paths', async () => {
    expect((await get(`/${DOC_ID}/comments`)).status).toBe(401);
    expect(
      (await fetch(`${base}/api/pdf-documents/public/${DOC_ID}`, { method: 'POST' })).status
    ).toBe(401);
    expect(repo.listPdfComments).not.toHaveBeenCalled();
  });

  it.each(['/sources/src1', '/images/abc123'])(
    'no longer serves %s to guests (falls through to the auth gate, nothing read)',
    async (suffix) => {
      expect((await get(`/${DOC_ID}${suffix}`)).status).toBe(401);
      expect(storage.sourceFilePath).not.toHaveBeenCalled();
      expect(storage.imageFile).not.toHaveBeenCalled();
    }
  );

  it('exports without a session and ignores ?comments=1', async () => {
    const res = await get(`/${DOC_ID}/export?comments=1`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('cache-control')).toBe('private, no-cache');
    expect(res.headers.get('etag')).toBeTruthy();
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe('%PDF-out');
    expect(renderEditedPdf.mock.calls[0][0].comments).toEqual([]);
    expect(repo.listPdfComments).not.toHaveBeenCalled();
  });

  it('renders once per document state, re-renders after a change and keeps one cache file', async () => {
    expect((await get(`/${DOC_ID}/export`)).status).toBe(200);
    expect((await get(`/${DOC_ID}/export`)).status).toBe(200);
    expect(renderEditedPdf).toHaveBeenCalledTimes(1);
    expect(withExportSlot).toHaveBeenCalledTimes(1);

    loadYjsDoc.mockImplementation(async () => yjsDoc('changed'));
    renderEditedPdf.mockResolvedValue({
      bytes: Buffer.from('%PDF-new'),
      warnings: { skippedUnconfirmed: 0, skippedFields: [], droppedChars: 0, droppedComments: 0 },
    });
    const changed = await get(`/${DOC_ID}/export`);
    expect(renderEditedPdf).toHaveBeenCalledTimes(2);
    expect(Buffer.from(await changed.arrayBuffer()).toString()).toBe('%PDF-new');
    expect(readdirSync(filesDir).filter((n) => n.startsWith('public-export-'))).toHaveLength(1);
  });

  it('answers 304 for a repeated export with its ETag', async () => {
    const first = await get(`/${DOC_ID}/export`);
    const etag = first.headers.get('etag') ?? '';
    const again = await new Promise<number>((resolve, reject) => {
      httpGet(
        `${base}/api/pdf-documents/public/${DOC_ID}/export`,
        { headers: { 'If-None-Match': etag } },
        (r) => {
          r.resume();
          resolve(r.statusCode ?? 0);
        }
      ).on('error', reject);
    });
    expect(again).toBe(304);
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

  it.each(['/', '/export'])(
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
