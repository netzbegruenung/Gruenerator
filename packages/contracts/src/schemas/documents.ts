/**
 * Zod schemas for /api/documents endpoints.
 * Mirrors apps/api/routes/documents/{qdrantController,retrievalController,wolkeController}.ts
 *
 * These three controllers are all read-only (GET) routes that require auth
 * and return structured success/failure response envelopes.
 */
import { z } from 'zod';

// ── qdrantController schemas ─────────────────────────────────────────────────

/**
 * GET /api/documents/system-full-text
 * Returns full text of a system-collection document located by URL + collection name.
 * The fullText/title/url values come from DocumentSearchService — kept z.unknown()
 * because the service can return any string-like value and the exact type is an
 * internal service detail not yet pinned in a shared type.
 */
export const systemFullTextResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    fullText: z.unknown().optional(),
    title: z.unknown().optional(),
    url: z.unknown().optional(),
  }),
});

export const systemFullTextNotFoundSchema = z.object({
  success: z.boolean(),
  message: z.unknown().optional(),
});

export const systemFullTextErrorSchema = z.object({
  success: z.boolean(),
  message: z.unknown().optional(),
});

// ── retrievalController schemas ──────────────────────────────────────────────

/**
 * GET /api/documents/stats
 * Returns document statistics from PostgresDocumentService.getDocumentStats().
 * The `stats` shape is a service-internal record — z.unknown() avoids
 * coupling the contract to the service's return type.
 */
export const documentStatsResponseSchema = z.object({
  success: z.boolean(),
  stats: z.unknown().optional(),
});

export const documentStatsErrorSchema = z.object({
  success: z.boolean(),
  message: z.unknown().optional(),
});

// ── document statuses (used during notebook creation progress polling) ─────

/**
 * Five-state lifecycle observed across the codebase:
 *   - 'pending'    DB default for newly-inserted rows
 *   - 'uploaded'   manualController sets this after the file is on disk
 *   - 'processing' processUploadedDocument flips this while extracting + embedding
 *   - 'completed'  final success state
 *   - 'failed'     final error state; the reason is written to
 *                  documents.metadata.processing_error and surfaced by the
 *                  status routes (there is no error_message column)
 */
export const documentStatusValueSchema = z.enum([
  'pending',
  'uploaded',
  'processing',
  'completed',
  'failed',
]);

/**
 * Sub-stages within `status='processing'`. Written to documents.metadata by the
 * deferred processing pipeline (extract → chunk → upsert vectors). Surfaced
 * here so the notebook-creation UI can show "Wird gescannt / zerlegt / indexiert"
 * instead of a single generic "Wird verarbeitet…".
 */
export const documentProcessingStageSchema = z.enum(['extracting', 'chunking', 'upserting']);

export const documentProcessingProgressSchema = z.object({
  stage: documentProcessingStageSchema,
  current: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});

export const documentStatusesRequestSchema = z.object({
  ids: z.array(z.string().guid()).min(1).max(50),
});

export const documentStatusesResponseSchema = z.object({
  success: z.boolean(),
  statuses: z.array(
    z.object({
      id: z.string(),
      status: documentStatusValueSchema,
      stage: documentProcessingStageSchema.nullable().optional(),
      progress: documentProcessingProgressSchema.nullable().optional(),
    })
  ),
});

/**
 * GET /api/documents/:id/status — the per-document poll the upload UI runs.
 *
 * This schema PINS the shape already on the wire; it does not tidy it. Shipped
 * mobile binaries poll this exact path, and the web upload store reads
 * `data.vectorCount` and `data.error` — so the camelCase keys, the field name
 * `error` (the column behind it is `metadata.processing_error`) and the `data`
 * envelope are frozen. Widening is fine here, renaming is not.
 *
 * `vectorCount` is load-bearing rather than informational: `status='completed'`
 * with zero vectors means indexing reported success and left nothing
 * searchable, which a caller must not read as done.
 */
export const documentStatusResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    id: z.string(),
    status: documentStatusValueSchema,
    title: z.string(),
    vectorCount: z.number(),
    processingStage: documentProcessingStageSchema.nullable(),
    processingProgress: documentProcessingProgressSchema.nullable(),
    error: z.string().nullable(),
  }),
});

/** 404 / 413 / 415 / 500 on the status and upload routes share this envelope. */
export const documentStatusErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});

/**
 * POST /api/documents/upload-only.
 *
 * Multipart, so it stays a raw multer handler NEXT TO the contract rather than
 * inside it — `@ts-rest/express` has no multipart support, and the repo already
 * settled this the same way for transfers, voice, scanner and group avatars.
 * These two schemas are what that handler validates its text field and its
 * answer against, and what the clients derive their types from instead of
 * transcribing them a third time.
 */
export const uploadOnlyBodySchema = z.object({
  /** Absent means "use the file name" — the upload UI does not always send one. */
  title: z.string().nullish(),
  /**
   * The notebook the file is meant for. When set, an upload whose bytes that
   * notebook already holds is refused with 409 and `uploadOnlyDuplicateSchema`
   * instead of creating a second copy. Absent (mobile's create flow, shipped
   * binaries) means no check.
   */
  collectionId: z.string().uuid().nullish(),
  /**
   * Gleich ins Projekt legen. Das Teilrecht wird vor dem Speichern geprüft (403,
   * keine Datei bleibt liegen); scheitert das Teilen danach, verschwindet das
   * Dokument wieder.
   */
  groupId: z.string().uuid().nullish(),
});

/** POST /documents/add-text — der optionale Projektteil; Titel und Text prüft die Route selbst. */
export const addTextGroupBodySchema = z.object({ groupId: z.string().uuid().nullish() });

export const uploadOnlyResponseSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  data: z.object({
    id: z.string(),
    title: z.string(),
    filename: z.string(),
    status: documentStatusValueSchema,
  }),
});

/** 409 on POST /api/documents/upload-only: the notebook already holds this file. */
export const uploadOnlyDuplicateSchema = z.object({
  success: z.literal(false),
  message: z.string(),
  duplicateOf: z.object({ id: z.string(), title: z.string() }),
});

export type DocumentStatusValue = z.infer<typeof documentStatusValueSchema>;
export type DocumentProcessingStage = z.infer<typeof documentProcessingStageSchema>;
export type DocumentProcessingProgress = z.infer<typeof documentProcessingProgressSchema>;
export type DocumentStatusesRequest = z.infer<typeof documentStatusesRequestSchema>;
export type DocumentStatusesResponse = z.infer<typeof documentStatusesResponseSchema>;
export type DocumentStatusResponse = z.infer<typeof documentStatusResponseSchema>;
export type UploadOnlyBody = z.infer<typeof uploadOnlyBodySchema>;
export type UploadOnlyResponse = z.infer<typeof uploadOnlyResponseSchema>;
export type UploadOnlyDuplicate = z.infer<typeof uploadOnlyDuplicateSchema>;

// ── document content (GET /:id/content) ─────────────────────────────────────

/**
 * GET /api/documents/:id/content
 * Metadata (from Postgres) + full OCR text (from Qdrant) for one document.
 * `filename`/`created_at` mirror the nullable Drizzle columns; the remaining
 * fields are coalesced to their column defaults by the handler so callers get
 * a stable shape. A Qdrant miss degrades to `ocr_text: ''` (never a 500).
 */
export const documentContentSchema = z.object({
  id: z.string(),
  title: z.string(),
  filename: z.string().nullable(),
  page_count: z.number().nullable(),
  status: z.string(),
  vector_count: z.number(),
  source_type: z.string(),
  ocr_text: z.string(),
  created_at: z.union([z.string(), z.date()]),
  /** A kept PDF original exists, so „Im PDF-Editor öffnen" can copy it (`POST /api/pdf-documents/from-document`). */
  has_pdf_original: z.boolean(),
  /** Any kept original, served by `GET /api/documents/:id/original` („Original herunterladen"). */
  has_original: z.boolean(),
});

export const documentContentResponseSchema = z.object({
  success: z.literal(true),
  data: documentContentSchema,
});

/** 404 (not found / access denied) and 500 share the `{ success:false, message }` shape. */
export const documentContentErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});

export type DocumentContent = z.infer<typeof documentContentSchema>;
export type DocumentContentResponse = z.infer<typeof documentContentResponseSchema>;

// ── Upload formats ───────────────────────────────────────────────────────────

/**
 * The formats the extraction pipeline can actually read. Single source of truth
 * for the file dialog's `accept` list, the client-side drop check and the
 * server-side guard on POST /documents/upload-only — those three drifted apart
 * before: the UI advertised DOC/RTF, which `extractTextFromFile` has never
 * supported, and the resulting failure was invisible.
 *
 * `kind` mirrors the branch taken in
 * apps/api/services/document-services/DocumentProcessingService/textExtraction.ts:
 *   - 'ocr'  → handed to Mistral OCR
 *   - 'text'  → decoded as utf-8
 *   - 'table' → read cell by cell and written as Markdown tables
 *
 * Adding an entry here is a promise the pipeline has to keep; extend
 * textExtraction.ts in the same change.
 */
export const DOCUMENT_UPLOAD_FORMATS = [
  { extension: '.pdf', label: 'PDF', mimeTypes: ['application/pdf'], kind: 'ocr' },
  {
    extension: '.docx',
    label: 'DOCX',
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    kind: 'ocr',
  },
  {
    extension: '.pptx',
    label: 'PPTX',
    mimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    kind: 'ocr',
  },
  {
    extension: '.odt',
    label: 'ODT',
    mimeTypes: ['application/vnd.oasis.opendocument.text'],
    kind: 'ocr',
  },
  { extension: '.txt', label: 'TXT', mimeTypes: ['text/plain'], kind: 'text' },
  { extension: '.md', label: 'MD', mimeTypes: ['text/markdown', 'text/x-markdown'], kind: 'text' },
  { extension: '.csv', label: 'CSV', mimeTypes: ['text/csv'], kind: 'table' },
  {
    extension: '.xlsx',
    label: 'XLSX',
    mimeTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    kind: 'table',
  },
  { extension: '.xls', label: 'XLS', mimeTypes: ['application/vnd.ms-excel'], kind: 'table' },
  {
    extension: '.ods',
    label: 'ODS',
    mimeTypes: ['application/vnd.oasis.opendocument.spreadsheet'],
    kind: 'table',
  },
  { extension: '.png', label: 'PNG', mimeTypes: ['image/png'], kind: 'ocr' },
  { extension: '.jpg', label: 'JPG', mimeTypes: ['image/jpeg', 'image/jpg'], kind: 'ocr' },
  { extension: '.jpeg', label: 'JPEG', mimeTypes: ['image/jpeg', 'image/jpg'], kind: 'ocr' },
  { extension: '.avif', label: 'AVIF', mimeTypes: ['image/avif'], kind: 'ocr' },
] as const;

export type DocumentUploadFormat = (typeof DOCUMENT_UPLOAD_FORMATS)[number];
export type DocumentUploadExtension = DocumentUploadFormat['extension'];

/** For the file dialog's `accept` attribute and the "PDF, DOCX, …" hint. */
export const DOCUMENT_UPLOAD_EXTENSIONS: readonly DocumentUploadExtension[] =
  DOCUMENT_UPLOAD_FORMATS.map((f) => f.extension);

/** Matches the multer `limits.fileSize` on every document upload route. */
export const DOCUMENT_MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/**
 * Resolve a file to its extraction format. The extension decides, not the
 * mimetype: browsers hand us an empty string or `application/octet-stream` for
 * `.md` on most platforms, and a mimetype-only check therefore rejected files
 * the pipeline can read perfectly well. The mimetype is only consulted as a
 * fallback when the name carries no usable extension (Wolke/Docs imports).
 */
export function resolveDocumentUploadFormat(
  filename: string | null | undefined,
  mimetype?: string | null
): DocumentUploadFormat | null {
  const name = (filename ?? '').toLowerCase();
  const byExtension = DOCUMENT_UPLOAD_FORMATS.find((f) => name.endsWith(f.extension));
  if (byExtension) return byExtension;

  const mime = (mimetype ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  if (!mime) return null;
  return (
    DOCUMENT_UPLOAD_FORMATS.find((f) => (f.mimeTypes as readonly string[]).includes(mime)) ?? null
  );
}

/** Human-readable list for error messages and UI hints ("PDF, DOCX, …"). */
export const DOCUMENT_UPLOAD_FORMAT_HINT = DOCUMENT_UPLOAD_FORMATS.filter(
  (f) => f.extension !== '.jpeg'
)
  .map((f) => f.label)
  .join(', ');

// ── Shared error schema ──────────────────────────────────────────────────────

export const documentsAuthErrorSchema = z.object({ error: z.string() });

export const documentsValidationErrorSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});
