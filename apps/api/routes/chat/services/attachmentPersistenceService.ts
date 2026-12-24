/**
 * Attachment Persistence Service
 *
 * Handles persistence of attachment metadata and summaries across chat messages.
 * Allows users to reference documents uploaded in earlier messages.
 *
 * Flow:
 * 1. When a user uploads a document, we extract text (OCR) and use it immediately
 * 2. After responding, we save the attachment metadata + extracted text to PostgreSQL
 * 3. In background, we generate a summary of the document
 * 4. For subsequent messages, we load summaries of all thread attachments
 */

import { randomUUID } from 'node:crypto';

import { generateText } from 'ai';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { type QueryRunner } from '../../../services/docs/CollaborativeDocumentService.js';
import { chunkAndEmbedText } from '../../../services/document-services/DocumentProcessingService/index.js';
import { getQdrantDocumentService } from '../../../services/document-services/DocumentSearchService/DocumentSearchService.js';
import { visionService } from '../../../services/vision/VisionService.js';
import { applyContextCap } from '../../../utils/contextCap.js';
import { createLogger } from '../../../utils/logger.js';
import { reportBackgroundError } from '../../../utils/reportBackgroundError.js';
import { generateContentHash } from '../../../utils/validation/hash.js';
import { getIntermediateModel } from '../agents/providers.js';

import { isTabularAttachment } from './attachmentProcessingService.js';
import { attachmentWindowIds } from './pdfTableCsv.js';

const log = createLogger('AttachmentPersistenceService');

const SUMMARY_MAX_TOKENS = 8000;
const MAX_ATTACHMENTS_IN_CONTEXT = 5;

/**
 * Prose documents whose extracted text exceeds this get chunked + embedded into
 * Qdrant so follow-up turns retrieve them via RAG (executeMultiDocFanout) instead
 * of re-injecting truncated full text. Smaller docs stay full-context (cheaper,
 * exact). Matches OpenWebUI's dual-mode (small=full, large=RAG). ~5k tokens.
 */
export const RAG_ATTACHMENT_THRESHOLD_CHARS = 20000;

/**
 * Content identity of one attachment, within one thread.
 *
 * Text documents are identified by their extracted text — the same file pasted
 * or uploaded twice IS the same document, whatever the client called it. Images
 * and other binaries have no extracted text, so they fall back to name + size;
 * that is weaker (two different photos of the same byte length would collide)
 * but it is scoped to a single thread, and the cost of a false match is one
 * skipped duplicate rather than lost data.
 *
 * Must stay in sync with the backfill expression in
 * `migrations/chat_thread_attachments_content_hash.sql`.
 */
export function attachmentContentHash(params: {
  extractedText: string | null;
  name: string;
  sizeBytes: number;
}): string {
  const text = params.extractedText?.trim();
  return text
    ? generateContentHash(text)
    : generateContentHash(`${params.name}:${params.sizeBytes}`);
}

export interface ThreadAttachment {
  id: string;
  name: string;
  mimeType: string;
  isImage: boolean;
  /** Full extracted document text — re-injected verbatim on follow-up turns so
   *  the model can keep answering about the file (not just the short summary). */
  extractedText: string | null;
  /** Qdrant document id when a large prose doc was embedded — follow-up turns
   *  retrieve it via RAG instead of re-injecting its truncated full text. */
  documentId: string | null;
  summary: string | null;
  /** Ob für diesen Anhang die ORIGINALBYTES in `file_data` liegen. Nur dann kann
   *  ein späterer Turn die Datei selbst wieder anfassen (Tabellen-Reload,
   *  `fill_pdf_form`, ein Foto für `bild_ansehen`/`edit_image`) — geschrieben
   *  wird die Spalte für tabellarische Anhänge, für Fotos bis 8 MB und für PDFs,
   *  alle PDFs bis 8 MB (attachmentProcessingService). Ob ein PDF ein Formular
   *  ist, steht NICHT hier, sondern in `pdfFillable`; ein Foto ohne Bytes war zu
   *  groß oder stammt von vor dem 20.11.2026. */
  hasFileData: boolean;
  /** PDFs: `isFillablePdf` hat beim Upload ein AcroForm gefunden. Das Urteil für
   *  die Formularwerkzeuge — `hasFileData` sagt dazu nichts. */
  pdfFillable: boolean;
  createdAt: Date;
}

interface SaveAttachmentParams {
  threadId: string;
  messageId: string | null;
  userId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  isImage: boolean;
  extractedText: string | null;
  /** Page count from OCR (PDFs only) — display metadata for attachment chips. */
  pageCount?: number;
  /** Base64 image bytes (images only) — used to generate a persistent vision
   *  description so follow-up turns can reason about the image. */
  imageData?: string;
  /** Base64 raw bytes (tabular files only) — persisted so the in-browser pandas
   *  interpreter can be rehydrated after a thread reload. */
  fileData?: string;
  /** PDFs only: the upload verdict that the file is a fillable form. */
  pdfFillable?: boolean;
  /** Qdrant id when this file was ALREADY vectorized in this turn
   *  (`enrichContext`). Written straight into the row so nobody has to mint a
   *  second id for the same bytes afterwards. */
  documentId?: string;
}

/**
 * Save a thread attachment after processing.
 * The extracted text is stored for potential re-processing,
 * and summary generation is triggered asynchronously.
 */
export async function saveThreadAttachment(params: SaveAttachmentParams): Promise<string> {
  const {
    threadId,
    messageId,
    userId,
    name,
    mimeType,
    sizeBytes,
    isImage,
    extractedText,
    pageCount,
    imageData,
    fileData,
    pdfFillable,
    documentId,
  } = params;

  const postgres = getPostgresInstance();
  const contentHash = attachmentContentHash({ extractedText, name, sizeBytes });

  // ON CONFLICT against the partial unique index on (thread_id, content_hash).
  // The client re-sends the bytes on any turn whose last user message still
  // carries the file (edit-resubmit, regenerate, a repeated paste), and without
  // this each of those turns added a row — which the prompt builder then
  // injected AGAIN in full, and which paid for its own LLM summary.
  const result = await postgres.query(
    `INSERT INTO chat_thread_attachments
     (thread_id, message_id, user_id, name, mime_type, size_bytes, is_image, extracted_text, page_count, file_data, pdf_fillable, document_id, content_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (thread_id, content_hash) WHERE thread_id IS NOT NULL AND content_hash IS NOT NULL
     DO NOTHING
     RETURNING id`,
    [
      threadId,
      messageId,
      userId,
      name,
      mimeType,
      sizeBytes,
      isImage,
      extractedText,
      pageCount ?? null,
      fileData ?? null,
      pdfFillable ?? false,
      documentId ?? null,
      contentHash,
    ]
  );

  // Empty result = the row was already there. Return the existing id and, above
  // all, do NOT start another summary run for bytes we have already described.
  if (result.length === 0) {
    const existing = await postgres.query(
      `SELECT id FROM chat_thread_attachments WHERE thread_id = $1 AND content_hash = $2 LIMIT 1`,
      [threadId, contentHash]
    );
    const existingId = (existing[0] as { id: string } | undefined)?.id;
    if (existingId) {
      log.info(
        `[AttachmentPersistence] ${name} already stored for thread ${threadId} — reusing ${existingId}`
      );
      return existingId;
    }
    // Should not happen: DO NOTHING fired but the row is gone. Fall through with
    // a fresh id rather than throwing in a post-response path.
    log.warn(`[AttachmentPersistence] Conflict on ${name} but no existing row found`);
    return randomUUID();
  }

  const attachmentId = (result[0] as { id: string }).id;
  log.info(`[AttachmentPersistence] Saved attachment ${name} for thread ${threadId}`);

  if (isImage && imageData) {
    // Vision-describe the image once, in the background, and store it as the
    // attachment summary — this is what gives later text-only turns a memory of
    // the image (respondNode's `formatThreadAttachmentsContext` surfaces it as
    // "FRÜHERE BILDER").
    generateImageSummary(attachmentId, imageData, mimeType).catch((err) => {
      reportBackgroundError(err, { job: 'attachment-image-summary', attachmentId });
    });
  } else if (extractedText && extractedText.length > 100 && !isImage) {
    generateAttachmentSummary(attachmentId, extractedText).catch((err) => {
      reportBackgroundError(err, { job: 'attachment-summary', attachmentId });
    });
  }

  return attachmentId;
}

/**
 * Get all thread attachments for a thread.
 *
 * Picks the `limit` MOST RECENT uploads (`ORDER BY created_at DESC`) — plus the
 * table CSVs derived from the PDFs among them, which do not count against the
 * limit (#6599) — but returns
 * them oldest-first — the `reverse()` below is load-bearing, and the two steps
 * mean different things: DESC decides WHICH attachments survive the limit,
 * ascending order decides how they read in a prompt.
 *
 * This doc comment said "ordered by creation date descending" until 14.08.2026
 * and sent a reviewer down exactly that path.
 */
export async function getThreadAttachments(
  threadId: string,
  limit: number = MAX_ATTACHMENTS_IN_CONTEXT
): Promise<ThreadAttachment[]> {
  const postgres = getPostgresInstance();

  // Zuerst nur die Namen: welche Zeilen ins Fenster kommen, entscheidet
  // `attachmentWindowIds` — die Tabellen-CSVs eines PDFs zählen nicht mit (#6599).
  const index = await postgres.query(
    `SELECT id, name FROM chat_thread_attachments
     WHERE thread_id = $1
     ORDER BY created_at DESC`,
    [threadId]
  );
  const ids = [
    ...attachmentWindowIds(
      index.map((row) => ({ id: row.id as string, name: row.name as string })),
      limit
    ),
  ];
  if (ids.length === 0) return [];

  const result = await postgres.query(
    `SELECT id, name, mime_type, is_image, extracted_text, document_id, summary, created_at,
            file_data IS NOT NULL AS has_file_data, pdf_fillable
     FROM chat_thread_attachments
     WHERE thread_id = $1 AND id = ANY($2::uuid[])
     ORDER BY created_at DESC`,
    [threadId, ids]
  );

  const attachments = result.map((row) => ({
    id: row.id as string,
    name: row.name as string,
    mimeType: row.mime_type as string,
    isImage: row.is_image as boolean,
    extractedText: row.extracted_text as string | null,
    documentId: row.document_id as string | null,
    summary: row.summary as string | null,
    hasFileData: row.has_file_data === true,
    pdfFillable: row.pdf_fillable === true,
    createdAt: row.created_at as Date,
  }));

  attachments.reverse();

  log.debug(
    `[AttachmentPersistence] Loaded ${attachments.length} attachments for thread ${threadId}`
  );
  return attachments;
}

/**
 * Document ids of ALL attachments of a thread, uncapped. `getThreadAttachments`
 * keeps only the most recent rows, but the web client echoes every
 * `document_indexed` id it ever saw for the thread — an id older than the
 * window is still the thread's own material, not a pick (#5478).
 */
export async function getThreadAttachmentDocumentIds(threadId: string): Promise<string[]> {
  const postgres = getPostgresInstance();
  const result = await postgres.query(
    `SELECT DISTINCT document_id FROM chat_thread_attachments
     WHERE thread_id = $1 AND document_id IS NOT NULL`,
    [threadId]
  );
  return result.map((row) => row.document_id as string);
}

/**
 * Generate a concise summary of an attachment's content.
 * This runs asynchronously after the initial response is sent.
 */
export async function generateAttachmentSummary(
  attachmentId: string,
  extractedText: string
): Promise<string> {
  log.info(`[AttachmentPersistence] Generating summary for attachment ${attachmentId}...`);

  const systemPrompt = `Du bist ein Assistent der Dokumente zusammenfasst. Erstelle eine prägnante deutsche Zusammenfassung des folgenden Dokuments.

Fokussiere dich auf:
- Das Hauptthema und den Zweck des Dokuments
- Die wichtigsten Informationen, Argumente oder Entscheidungen
- Relevante Zahlen, Daten oder Fakten
- Schlussfolgerungen oder Handlungsempfehlungen

Halte die Zusammenfassung sehr kompakt (max. 150 Wörter). Beginne direkt mit dem Inhalt, nicht mit "Das Dokument...".`;

  const textToSummarize =
    extractedText.length > 15000
      ? applyContextCap(extractedText, 15000, 'attachment:summaryInput', false) +
        '\n\n[... Text gekürzt ...]'
      : extractedText;

  try {
    const result = await generateText({
      model: getIntermediateModel('heavy'),
      system: systemPrompt,
      prompt: textToSummarize,
      maxOutputTokens: SUMMARY_MAX_TOKENS,
      temperature: 0.3,
    });

    const summary = result.text;

    const postgres = getPostgresInstance();
    await postgres.query(`UPDATE chat_thread_attachments SET summary = $1 WHERE id = $2`, [
      summary,
      attachmentId,
    ]);

    log.info(
      `[AttachmentPersistence] Saved summary for attachment ${attachmentId}: ${summary.length} chars`
    );
    return summary;
  } catch (error) {
    log.error(`[AttachmentPersistence] Failed to generate summary for ${attachmentId}:`, error);
    throw error;
  }
}

/**
 * Generate a persistent vision description of an image attachment and store it
 * as the attachment summary. Runs asynchronously after the response is sent so
 * follow-up turns can reference the image without re-sending the pixels.
 */
export async function generateImageSummary(
  attachmentId: string,
  imageData: string,
  mimeType: string
): Promise<string> {
  log.info(`[AttachmentPersistence] Generating vision summary for image ${attachmentId}...`);

  const imageSource = imageData.startsWith('data:')
    ? imageData
    : `data:${mimeType};base64,${imageData}`;

  try {
    const description = await visionService.describeImage(imageSource, {
      maxTokens: SUMMARY_MAX_TOKENS,
    });

    const postgres = getPostgresInstance();
    await postgres.query(`UPDATE chat_thread_attachments SET summary = $1 WHERE id = $2`, [
      description,
      attachmentId,
    ]);

    log.info(
      `[AttachmentPersistence] Saved vision summary for image ${attachmentId}: ${description.length} chars`
    );
    return description;
  } catch (error) {
    log.error(
      `[AttachmentPersistence] Failed to generate vision summary for ${attachmentId}:`,
      error
    );
    throw error;
  }
}

/**
 * Get the full extracted text for an attachment (for re-processing).
 */
export async function getAttachmentText(attachmentId: string): Promise<string | null> {
  const postgres = getPostgresInstance();

  const result = await postgres.query(
    `SELECT extracted_text FROM chat_thread_attachments WHERE id = $1`,
    [attachmentId]
  );

  if (result.length === 0) {
    return null;
  }

  return (result[0] as { extracted_text: string | null }).extracted_text;
}

/**
 * Chunk + embed a large prose attachment into the Qdrant `documents` collection
 * under a freshly-minted document id, then store that id on the attachment row.
 * Follow-up turns add this id to `documentChatIds` so `executeMultiDocFanout`
 * retrieves the relevant chunks per query — the same RAG path used for @dokument
 * chat. Runs in the background after the first response (like the summary).
 */
export async function embedThreadAttachmentForRag(params: {
  attachmentId: string;
  userId: string;
  name: string;
  extractedText: string;
}): Promise<string> {
  const { attachmentId, userId, name, extractedText } = params;
  const documentId = randomUUID();

  const { chunks, embeddings } = await chunkAndEmbedText(extractedText, { title: name });
  await getQdrantDocumentService().storeDocumentVectors(userId, documentId, chunks, embeddings, {
    sourceType: 'chat_attachment',
    title: name,
    filename: name,
  });

  const postgres = getPostgresInstance();
  await postgres.query(`UPDATE chat_thread_attachments SET document_id = $1 WHERE id = $2`, [
    documentId,
    attachmentId,
  ]);

  log.info(
    `[AttachmentPersistence] Embedded attachment ${name} as document ${documentId} (${chunks.length} vectors)`
  );
  return documentId;
}

/**
 * Load the raw bytes of a thread's tabular attachments (CSV/Excel/ODS) so the
 * frontend can rehydrate the in-browser pandas interpreter after a reload.
 * Returns every member's files of the thread (team chats); the caller checks
 * thread access.
 *
 * `file_data` is NOT tabular-only any more — fillable PDFs are stored in the
 * same column for fill_pdf_form, and photos too. The SQL keeps their (large)
 * base64 out of the read; the mimeType filter below is the second line, because
 * without it a PDF would be staged into the Pyodide FS and fed to pandas.
 */
export async function getThreadTabularFiles(
  threadId: string
): Promise<Array<{ name: string; mimeType: string; data: string }>> {
  const postgres = getPostgresInstance();

  const result = await postgres.query(
    `SELECT name, mime_type, file_data
     FROM chat_thread_attachments
     WHERE thread_id = $1 AND file_data IS NOT NULL
       AND mime_type <> 'application/pdf' AND is_image IS NOT TRUE
     ORDER BY created_at ASC`,
    [threadId]
  );

  return result
    .map((row) => ({
      name: row.name as string,
      mimeType: row.mime_type as string,
      data: row.file_data as string,
    }))
    .filter((row) => isTabularAttachment(row.name, row.mimeType));
}

/**
 * Raw bytes of a thread's fillable PDF attachments (`pdf_fillable`; plain PDFs
 * keep their bytes too but are not returned), for the PDF form tools on
 * follow-up turns (the current turn still has them in `processedMeta`).
 * Ownership is enforced by user_id. Newest first: a re-uploaded form under the
 * same name should resolve to the latest version.
 */
export async function getThreadPdfFiles(
  threadId: string,
  userId: string
): Promise<Array<{ name: string; data: string }>> {
  const postgres = getPostgresInstance();

  const result = await postgres.query(
    `SELECT name, file_data
     FROM chat_thread_attachments
     WHERE thread_id = $1 AND user_id = $2 AND file_data IS NOT NULL
       AND mime_type = 'application/pdf' AND pdf_fillable = true
     ORDER BY created_at DESC`,
    [threadId, userId]
  );

  return result.map((row) => ({
    name: row.name as string,
    data: row.file_data as string,
  }));
}

/**
 * The stored bytes of one photo from an earlier turn of this thread, for
 * `bild_ansehen` / `edit_image`. Scoped by thread AND owner like
 * `getThreadPdfFiles`: the id comes from this thread's own attachment list,
 * but a lookup by id alone would read any thread's photo.
 */
export async function getThreadImageData(
  threadId: string,
  userId: string,
  attachmentId: string
): Promise<{ name: string; mimeType: string; data: string } | null> {
  const postgres = getPostgresInstance();
  const result = await postgres.query(
    `SELECT name, mime_type, file_data
     FROM chat_thread_attachments
     WHERE id = $1 AND thread_id = $2 AND user_id = $3
       AND is_image = true AND file_data IS NOT NULL`,
    [attachmentId, threadId, userId]
  );
  const row = result[0];
  if (!row) return null;
  return {
    name: row.name as string,
    mimeType: row.mime_type as string,
    data: row.file_data as string,
  };
}

/** One embedded (RAG) attachment's Qdrant vector set: its document id and owner. */
export interface AttachmentVectorHandle {
  documentId: string;
  userId: string;
}

/**
 * The vector sets of a thread's embedded attachments. Read BEFORE the thread
 * row is deleted: `chat_thread_attachments` CASCADE-deletes with it, and
 * Qdrant is a separate store that would otherwise keep orphaned vectors.
 */
export async function readThreadAttachmentVectorHandles(
  threadId: string,
  runQuery: QueryRunner = (sql, params) => getPostgresInstance().query(sql, params)
): Promise<AttachmentVectorHandle[]> {
  const rows = await runQuery<{ document_id: string; user_id: string }>(
    `SELECT document_id, user_id FROM chat_thread_attachments
     WHERE thread_id = $1 AND document_id IS NOT NULL`,
    [threadId]
  );
  return rows.map((row) => ({ documentId: row.document_id, userId: row.user_id }));
}

/**
 * Who still needs the chunks of an embedded attachment. A copied chat
 * (`threadForkService`) shares them with the original, so the chat that is
 * being trashed or deleted may only touch them when no other one uses them.
 * Its own row is left out by id: a purge inside a transaction asks before the
 * DELETE is committed. A row without a thread counts as live.
 */
async function otherChunkUse(
  documentId: string,
  ownThreadId: string
): Promise<'live' | 'trashed' | 'none'> {
  const [row] = await getPostgresInstance().query<{ live: boolean | null }>(
    `SELECT bool_or(t.deleted_at IS NULL) AS live
       FROM chat_thread_attachments a
       LEFT JOIN chat_threads t ON t.id = a.thread_id
      WHERE a.document_id = $1::uuid AND a.thread_id::text IS DISTINCT FROM $2`,
    [documentId, ownThreadId]
  );
  if (row?.live == null) return 'none';
  return row.live ? 'live' : 'trashed';
}

/**
 * Stamp (`deletedAt` ISO) or clear (null) `deleted_at` on a thread's
 * attachment vectors, so a trashed thread's chunks drop out of unscoped
 * searches while the embeddings stay for a restore. Filtered by document_id
 * AND user_id like the delete. Not stamped while another live chat uses the
 * same chunks. Best-effort: a failure is reported, and the
 * chunks stay findable (trash) or hidden from unscoped search (restore).
 */
export async function setAttachmentVectorsDeletedAt(
  threadId: string,
  handles: AttachmentVectorHandle[],
  deletedAt: string | null
): Promise<void> {
  if (handles.length === 0) return;
  const service = getQdrantDocumentService();
  for (const { documentId, userId } of handles) {
    try {
      if (deletedAt !== null && (await otherChunkUse(documentId, threadId)) === 'live') continue;
      await service.setDocumentVectorsDeletedAt(documentId, userId, deletedAt);
    } catch (err) {
      reportBackgroundError(err, { job: 'attachment-vector-trash', threadId, documentId });
    }
  }
}

/**
 * Delete the vector sets read by {@link readThreadAttachmentVectorHandles}.
 *
 * Each delete is filtered by BOTH the attachment's document_id AND its
 * uploader's user_id, so it never touches another file's or another user's
 * vectors. Chunks a copied chat still uses stay; if only trashed chats use
 * them, they get the stamp those chats' restore clears again. Best-effort —
 * the thread row is already gone, so a Qdrant hiccup is reported, never thrown.
 */
export async function deleteAttachmentVectors(
  threadId: string,
  handles: AttachmentVectorHandle[]
): Promise<void> {
  if (handles.length === 0) return;
  const service = getQdrantDocumentService();
  for (const { documentId, userId } of handles) {
    try {
      const use = await otherChunkUse(documentId, threadId);
      if (use === 'live') continue;
      if (use === 'trashed') {
        await service.setDocumentVectorsDeletedAt(documentId, userId, new Date().toISOString());
        continue;
      }
      await service.deleteDocumentVectors(documentId, userId);
    } catch (err) {
      reportBackgroundError(err, { job: 'attachment-vector-cleanup', threadId, documentId });
    }
  }
  log.info(
    `[AttachmentPersistence] Cleaned up ${handles.length} embedded-attachment vector set(s) for thread ${threadId}`
  );
}

/**
 * Delete all attachments for a thread (used when thread is deleted).
 * Note: This is handled by CASCADE in the database, but provided for explicit cleanup.
 */
export async function deleteThreadAttachments(threadId: string): Promise<void> {
  const postgres = getPostgresInstance();

  await postgres.query(`DELETE FROM chat_thread_attachments WHERE thread_id = $1`, [threadId]);

  log.info(`[AttachmentPersistence] Deleted all attachments for thread ${threadId}`);
}
