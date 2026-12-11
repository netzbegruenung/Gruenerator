/**
 * Binary PDF-Editor routes (multipart upload, source/image streams, export).
 * Mounted at `/api/pdf-documents` behind requireAuth. Paths on disk are built
 * only from the document row id and server-generated ids (see pdfStorage.ts);
 * a source id from the URL must be listed in the document's `sources` first.
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { type PdfEdits, type PdfPageRef, type PdfSource } from '@gruenerator/contracts';
import { readPdfEdits } from '@gruenerator/contracts/pdf-editor-ydoc';
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import multer from 'multer';
import * as Y from 'yjs';
import { z } from 'zod';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { loadLiveYjsDoc } from '../../services/docs/liveYjsDoc.js';
import {
  isPdfOriginal,
  resolveOriginalPath,
} from '../../services/document-services/documentOriginals.js';
import { type ExportComment } from '../../services/pdfEditor/commentAnnotations.js';
import { withExportSlot } from '../../services/pdfEditor/exportGate.js';
import { detectFields } from '../../services/pdfEditor/fieldDetection.js';
import {
  normalizePdf,
  PdfUploadError,
  type NormalizedPage,
} from '../../services/pdfEditor/normalizePdf.js';
import {
  addSource,
  createPdfDocument,
  listPdfComments,
} from '../../services/pdfEditor/pdfDocumentRepository.js';
import {
  imageFile,
  publicExportExists,
  publicExportPath,
  readImage,
  readSource,
  sourceFilePath,
  writeImage,
  writePublicExport,
} from '../../services/pdfEditor/pdfStorage.js';
import {
  MAX_REDACTED_PAGES,
  renderEditedPdf,
  TooManyRedactedPagesError,
} from '../../services/pdfEditor/renderEditedPdf.js';
import { createLogger } from '../../utils/logger.js';
import { authorizeDocumentScope } from '../chat/services/documentScopeAccess.js';

import { requestUserId, resolvePdfAccess, type PdfAccess } from './pdfEditorAccess.js';

const log = createLogger('pdfEditorFiles');

export const MAX_PDF_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const MESSAGES = {
  encrypted: 'Das PDF ist verschlüsselt und kann nicht bearbeitet werden.',
  unreadable: 'Die Datei ist kein lesbares PDF.',
  too_many_pages: 'Das PDF hat mehr als 500 Seiten.',
  limit: 'Ein PDF kann höchstens 10 Quellen haben.',
  tooLarge: 'Die Datei ist zu groß.',
  notFound: 'PDF nicht gefunden.',
  attachmentGone: 'Die Datei ist nicht mehr gespeichert.',
  readOnly: 'Du hast keine Schreibrechte für dieses PDF.',
  badImage: 'Das Bild muss eine PNG- oder JPEG-Datei sein.',
  exportUnreadable: 'Dieses PDF konnte nicht gelesen werden.',
  exportFailed: 'Der Export ist fehlgeschlagen.',
  exportBusy:
    'Gerade werden viele PDFs erstellt. Bitte versuch es in ein paar Sekunden noch einmal.',
} as const;

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

const pdfUpload = multer({
  defParamCharset: 'utf8',
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1, fields: 5 },
}).single('file');

const imageUpload = multer({
  defParamCharset: 'utf8',
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 5 },
}).single('file');

/** Runs multer and maps its size limit to 413; anything else it refuses is a 422. */
function receive(handler: RequestHandler, unreadable: string): RequestHandler {
  return (req, res, next) => {
    handler(req, res, (error?: unknown) => {
      if (!error) return next();
      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: MESSAGES.tooLarge });
      } else if (error instanceof multer.MulterError) {
        res.status(422).json({ error: unreadable });
      } else {
        next(error);
      }
    });
  };
}

/** Runs before the multipart body is read, so nobody buffers 50 MB into a 404. */
function withDocument(need: 'read' | 'write'): RequestHandler {
  return async (req, res, next) => {
    try {
      const access = await resolvePdfAccess(String(req.params.id), requestUserId(req));
      if (access.status === 'not_found') {
        res.status(404).json({ error: MESSAGES.notFound });
        return;
      }
      if (need === 'write' && !access.canWrite) {
        res.status(403).json({ error: MESSAGES.readOnly });
        return;
      }
      res.locals.pdfAccess = access;
      next();
    } catch (error) {
      next(error);
    }
  };
}

function accessOf(res: Response): Extract<PdfAccess, { status: 'ok' }> {
  return res.locals.pdfAccess as Extract<PdfAccess, { status: 'ok' }>;
}

function newId(): string {
  return randomUUID().replace(/-/g, '');
}

function stripControl(text: string): string {
  return Array.from(text)
    .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) !== 0x7f)
    .join('');
}

function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  return stripControl(base).trim().slice(0, 200) || 'Dokument.pdf';
}

function titleOf(filename: string): string {
  return filename.replace(/\.pdf$/i, '').trim() || 'PDF';
}

function looksLikePdf(bytes: Buffer): boolean {
  return bytes.subarray(0, 1024).includes('%PDF-');
}

function sendUploadError(res: Response, error: unknown): boolean {
  if (!(error instanceof PdfUploadError)) return false;
  res.status(422).json({ error: MESSAGES[error.code] });
  return true;
}

function toPageRefs(sourceId: string, pages: NormalizedPage[]): PdfPageRef[] {
  return pages.map((page, index) => ({
    id: randomUUID(),
    source: sourceId,
    index,
    rotation: page.rotation,
    width: page.width,
    height: page.height,
  }));
}

async function normalizeBytes(
  raw: Buffer,
  filename: string
): Promise<{ source: PdfSource; bytes: Buffer; pages: PdfPageRef[] }> {
  if (!looksLikePdf(raw)) throw new PdfUploadError('unreadable');
  const normalized = await normalizePdf(raw);
  const source: PdfSource = {
    id: newId(),
    filename: cleanFilename(filename),
    pageCount: normalized.pages.length,
    fileSize: normalized.bytes.length,
  };
  return { source, bytes: normalized.bytes, pages: toPageRefs(source.id, normalized.pages) };
}

async function normalizeUpload(
  file: Express.Multer.File | undefined
): Promise<{ source: PdfSource; bytes: Buffer; pages: PdfPageRef[] }> {
  if (!file) throw new PdfUploadError('unreadable');
  return normalizeBytes(file.buffer, file.originalname);
}

/** New document from PDF bytes (multipart upload and chat attachments share this). */
async function createPdfDocumentFromBytes(
  userId: string,
  raw: Buffer,
  title: string
): Promise<{ id: string }> {
  const { source, bytes, pages } = await normalizeBytes(raw, `${title}.pdf`);
  let fields: PdfEdits['fields'] = [];
  try {
    fields = await detectFields(bytes, pages);
  } catch (error) {
    log.warn(`Field detection failed, opening without fields: ${String(error)}`);
  }
  const edits: PdfEdits = {
    v: 1,
    pages,
    items: [],
    fields,
    fieldStates: {},
    signatures: {},
  };
  return createPdfDocument({ userId, title: titleOf(source.filename), source, bytes, edits });
}

function sniffImage(bytes: Buffer): { ext: 'png' | 'jpg' } | null {
  if (
    bytes.length > 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { ext: 'png' };
  }
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg' };
  }
  return null;
}

/** String#toWellFormed without the ES2024 lib: a lone surrogate becomes U+FFFD. */
function replaceLoneSurrogates(text: string): string {
  return text.replace(
    /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,
    '\ufffd'
  );
}

/** encodeURIComponent leaves ' ( ) ! * alone; none of them is an RFC 5987 attr-char. */
function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()!*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function contentDisposition(title: string): string {
  // A lone surrogate (titles are user-editable) would make encodeURIComponent throw.
  const base = `${
    stripControl(replaceLoneSurrogates(title))
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim() || 'PDF'
  }.pdf`;
  const ascii = base.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeRfc5987(base)}`;
}

function isEnoent(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT';
}

/** Unresolved top-level comments with their replies, oldest first. */
async function loadExportComments(documentId: string): Promise<ExportComment[]> {
  const all = await listPdfComments(documentId);
  return all
    .filter((c) => c.parentId === null && !c.resolved)
    .map((c) => ({
      pageId: c.pageId,
      x: c.x,
      y: c.y,
      body: c.body,
      authorName: c.authorName,
      createdAt: c.createdAt,
      replies: all
        .filter((r) => r.parentId === c.id)
        .map((r) => ({ body: r.body, authorName: r.authorName, createdAt: r.createdAt })),
    }));
}

/**
 * Source and image files never change under their id, so they are served by `sendFile`: Range
 * (206), ETag/If-None-Match (304) and a year of private cache. `private` also for public links —
 * a link can be revoked, a shared cache must not keep answering.
 */
function sendImmutableFile(
  res: Response,
  absPath: string,
  contentType: string,
  headers: Record<string, string> = {}
): Promise<void> {
  return new Promise((resolve, reject) => {
    res.sendFile(
      absPath,
      {
        dotfiles: 'allow',
        etag: true,
        lastModified: true,
        cacheControl: false,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'private, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          ...headers,
        },
      },
      (error) => {
        if (!error) return resolve();
        if (isEnoent(error)) {
          if (!res.headersSent) res.status(404).json({ error: MESSAGES.notFound });
          return resolve();
        }
        // Client went away mid-stream: nothing left to answer.
        if (res.headersSent) return resolve();
        // `send` reports an unsatisfiable Range (416) or failed precondition (412) with a status.
        const { status, headers: errorHeaders } = error as {
          status?: unknown;
          headers?: unknown;
        };
        if (typeof status === 'number') {
          if (typeof errorHeaders === 'object' && errorHeaders !== null) {
            res.set(errorHeaders as Record<string, string>);
          }
          res.status(status).end();
          return resolve();
        }
        reject(error);
      }
    );
  });
}

/** Streams one source PDF; the id must be listed in the document's `sources` first. */
export async function sendSource(
  res: Response,
  doc: { id: string; sources: PdfSource[] },
  sourceId: string
): Promise<void> {
  if (!doc.sources.some((s) => s.id === sourceId)) {
    res.status(404).json({ error: MESSAGES.notFound });
    return;
  }
  await sendImmutableFile(res, sourceFilePath(doc.id, sourceId), 'application/pdf');
}

/** Streams one uploaded image; the id is shape-checked before it touches a path. */
export async function sendImage(
  res: Response,
  doc: { id: string },
  imageId: string
): Promise<void> {
  if (!SAFE_ID.test(imageId)) {
    res.status(404).json({ error: MESSAGES.notFound });
    return;
  }
  try {
    const image = await imageFile(doc.id, imageId);
    await sendImmutableFile(res, image.path, image.mime);
  } catch (error) {
    if (!isEnoent(error)) throw error;
    res.status(404).json({ error: MESSAGES.notFound });
  }
}

type Rendered = Awaited<ReturnType<typeof renderEditedPdf>>;

/**
 * Renders the edits behind the export gate (503 + Retry-After when busy) and the redaction
 * budget (422). Answers the request itself on every failure and returns null then.
 */
async function renderBehindGate(
  res: Response,
  doc: { id: string },
  edits: PdfEdits,
  comments: ExportComment[]
): Promise<Rendered | null> {
  let rendered: Rendered | 'busy';
  try {
    rendered = await withExportSlot(() =>
      renderEditedPdf({
        edits,
        loadSource: (sourceId) => readSource(doc.id, sourceId),
        loadImage: (imageId) => readImage(doc.id, imageId),
        comments,
      })
    );
  } catch (error) {
    if (error instanceof TooManyRedactedPagesError) {
      res.status(422).json({ error: 'too_many_redacted_pages', limit: MAX_REDACTED_PAGES });
      return null;
    }
    log.error(`Export of ${doc.id} failed: ${String(error)}`);
    res.status(500).json({ error: MESSAGES.exportFailed });
    return null;
  }
  if (rendered === 'busy') {
    res.setHeader('Retry-After', '10');
    res.status(503).json({ error: MESSAGES.exportBusy });
    return null;
  }
  return rendered;
}

async function loadEditsForExport(
  res: Response,
  doc: { id: string }
): Promise<{ ydoc: Y.Doc; edits: PdfEdits } | null> {
  const ydoc = await loadLiveYjsDoc(doc.id);
  const read = ydoc ? readPdfEdits(ydoc) : null;
  if (!ydoc || !read) {
    res.status(409).json({ error: MESSAGES.exportUnreadable });
    return null;
  }
  if (read.dropped > 0) {
    log.warn(`Export of ${doc.id}: ${read.dropped} unreadable Yjs entries were dropped`);
  }
  return { ydoc, edits: read.edits };
}

/**
 * The member export: live Yjs state → rendered PDF, behind the export gate and the redaction
 * budget. Comments are only stamped when the caller asks.
 */
export async function sendPdfExport(
  res: Response,
  doc: { id: string; title: string },
  withComments: boolean
): Promise<void> {
  const loaded = await loadEditsForExport(res, doc);
  if (!loaded) return;
  const comments = withComments ? await loadExportComments(doc.id) : [];
  const rendered = await renderBehindGate(res, doc, loaded.edits, comments);
  if (!rendered) return;
  const { warnings } = rendered;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', contentDisposition(doc.title));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Skipped-Unconfirmed', String(warnings.skippedUnconfirmed));
  res.setHeader('X-Skipped-Fields', String(warnings.skippedFields.length));
  res.setHeader('X-Dropped-Chars', String(warnings.droppedChars));
  res.setHeader('X-Dropped-Comments', String(warnings.droppedComments));
  res.send(rendered.bytes);
}

/** Cache key of a guest export: the whole Yjs state plus the stored source ids. */
function publicExportKey(ydoc: Y.Doc, sources: PdfSource[]): string {
  return createHash('sha256')
    .update(Y.encodeStateAsUpdate(ydoc))
    .update('\0')
    .update(
      sources
        .map((s) => s.id)
        .sort()
        .join(',')
    )
    .digest('hex');
}

/**
 * The guest export: never comments, rendered once per document state and cached as
 * `public-export-<key>.pdf` (only the newest file is kept). Rendering — the part behind the
 * export gate — happens on a cache miss only.
 */
export async function sendPublicPdfExport(
  res: Response,
  doc: { id: string; title: string; sources: PdfSource[] }
): Promise<void> {
  const loaded = await loadEditsForExport(res, doc);
  if (!loaded) return;
  const key = publicExportKey(loaded.ydoc, doc.sources);
  if (!(await publicExportExists(doc.id, key))) {
    const rendered = await renderBehindGate(res, doc, loaded.edits, []);
    if (!rendered) return;
    await writePublicExport(doc.id, key, Buffer.from(rendered.bytes));
  }
  await sendImmutableFile(res, publicExportPath(doc.id, key), 'application/pdf', {
    'Cache-Control': 'private, no-cache',
    'Content-Disposition': contentDisposition(doc.title),
  });
}

export const pdfEditorFilesRouter = express.Router();

// POST /api/pdf-documents — new document from an uploaded PDF.
pdfEditorFilesRouter.post(
  '/',
  receive(pdfUpload, MESSAGES.unreadable),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = requestUserId(req);
      if (!req.file) throw new PdfUploadError('unreadable');
      const { id } = await createPdfDocumentFromBytes(
        userId,
        req.file.buffer,
        titleOf(cleanFilename(req.file.originalname))
      );
      res.status(201).json({ id });
    } catch (error) {
      if (!sendUploadError(res, error)) next(error);
    }
  }
);

const fromChatAttachmentBody = z.object({
  threadId: z.string().uuid(),
  name: z.string().min(1).max(500),
});

// POST /api/pdf-documents/from-chat-attachment — the kept bytes of a sent PDF attachment.
pdfEditorFilesRouter.post(
  '/from-chat-attachment',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = requestUserId(req);
      const parsed = fromChatAttachmentBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: MESSAGES.unreadable });
        return;
      }
      const rows = await getPostgresInstance().query(
        `SELECT a.file_data
         FROM chat_thread_attachments a
         JOIN chat_threads t ON t.id = a.thread_id
         WHERE a.thread_id = $1 AND a.user_id = $2 AND a.name = $3
           AND a.mime_type = 'application/pdf' AND a.file_data IS NOT NULL
           AND t.deleted_at IS NULL
         ORDER BY a.created_at DESC
         LIMIT 1`,
        [parsed.data.threadId, userId, parsed.data.name]
      );
      const data = rows[0]?.file_data as string | undefined;
      if (!data) {
        res.status(404).json({ error: MESSAGES.attachmentGone });
        return;
      }
      const { id } = await createPdfDocumentFromBytes(
        userId,
        Buffer.from(data, 'base64'),
        titleOf(cleanFilename(parsed.data.name))
      );
      res.status(201).json({ id });
    } catch (error) {
      if (!sendUploadError(res, error)) next(error);
    }
  }
);

const fromDocumentBody = z.object({ documentId: z.string().uuid() });

// POST /api/pdf-documents/from-document — a copy of an uploaded PDF the user may read
// (own, shared into one of their Projekte, or a source of a readable notebook).
pdfEditorFilesRouter.post(
  '/from-document',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = requestUserId(req);
      const parsed = fromDocumentBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: MESSAGES.unreadable });
        return;
      }
      const { documentId } = parsed.data;
      const { documentIds } = await authorizeDocumentScope(userId, [documentId]);
      if (!documentIds.includes(documentId)) {
        res.status(404).json({ error: MESSAGES.notFound });
        return;
      }
      const rows = await getPostgresInstance().query(
        'SELECT filename, file_path FROM documents WHERE id = $1::uuid AND deleted_at IS NULL',
        [documentId]
      );
      const row = rows[0] as { filename: string | null; file_path: string | null } | undefined;
      const absolute = row && isPdfOriginal(row) ? resolveOriginalPath(row.file_path) : null;
      const raw = absolute ? await readFile(absolute).catch(() => null) : null;
      if (!row || !raw) {
        res.status(404).json({ error: MESSAGES.attachmentGone });
        return;
      }
      if (raw.length > MAX_PDF_BYTES) {
        res.status(413).json({ error: MESSAGES.tooLarge });
        return;
      }
      const { id } = await createPdfDocumentFromBytes(
        userId,
        raw,
        titleOf(cleanFilename(row.filename ?? 'Dokument.pdf'))
      );
      res.status(201).json({ id });
    } catch (error) {
      if (!sendUploadError(res, error)) next(error);
    }
  }
);

// POST /api/pdf-documents/:id/sources — only the file and `sources`; the client inserts the pages.
pdfEditorFilesRouter.post(
  '/:id/sources',
  withDocument('write'),
  receive(pdfUpload, MESSAGES.unreadable),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { source, bytes, pages } = await normalizeUpload(req.file);
      const result = await addSource(accessOf(res).doc.id, source, bytes);
      if (result === 'limit') {
        res.status(409).json({ error: MESSAGES.limit });
        return;
      }
      res.status(201).json({ source, pages });
    } catch (error) {
      if (!sendUploadError(res, error)) next(error);
    }
  }
);

pdfEditorFilesRouter.get(
  '/:id/sources/:sourceId',
  withDocument('read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await sendSource(res, accessOf(res).doc, String(req.params.sourceId));
    } catch (error) {
      next(error);
    }
  }
);

pdfEditorFilesRouter.post(
  '/:id/images',
  withDocument('write'),
  receive(imageUpload, MESSAGES.badImage),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const kind = req.file ? sniffImage(req.file.buffer) : null;
      if (!req.file || !kind) {
        res.status(422).json({ error: MESSAGES.badImage });
        return;
      }
      const imageId = newId();
      await writeImage(accessOf(res).doc.id, imageId, req.file.buffer, kind.ext);
      res.status(201).json({ imageId });
    } catch (error) {
      next(error);
    }
  }
);

pdfEditorFilesRouter.get(
  '/:id/images/:imageId',
  withDocument('read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await sendImage(res, accessOf(res).doc, String(req.params.imageId));
    } catch (error) {
      next(error);
    }
  }
);

pdfEditorFilesRouter.get(
  '/:id/export',
  withDocument('read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { doc } = accessOf(res);
      await sendPdfExport(res, doc, req.query.comments === '1');
    } catch (error) {
      next(error);
    }
  }
);
