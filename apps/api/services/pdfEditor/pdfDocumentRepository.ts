import { promisify } from 'util';
import { gzip } from 'zlib';

import { type PdfComment, type PdfEdits, type PdfSource } from '@gruenerator/contracts';
import { seedPdfYdoc } from '@gruenerator/contracts/pdf-editor-ydoc';
import { type InferSelectModel } from 'drizzle-orm';
import * as Y from 'yjs';

import { type pdfDocumentFiles } from '../../database/schema/pdfDocuments.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { type DocumentWriteSubject } from '../../routes/docs/documentAccess.js';
import { createLogger } from '../../utils/logger.js';

import { removeDocumentFiles, removeSource, writeSource } from './pdfStorage.js';

const gzipAsync = promisify(gzip);
const log = createLogger('pdfDocumentRepository');

export const PDF_SUBTYPE = 'pdf';
export const MAX_PDF_SOURCES = 10;

export type PdfDocumentRow = InferSelectModel<typeof pdfDocumentFiles> &
  DocumentWriteSubject & { title: string };

export async function createPdfDocument(input: {
  userId: string;
  title: string;
  source: PdfSource;
  bytes: Buffer;
  edits: PdfEdits;
}): Promise<{ id: string }> {
  const ydoc = new Y.Doc();
  seedPdfYdoc(ydoc, input.edits);
  const init = await gzipAsync(Y.encodeStateAsUpdate(ydoc));

  let id: string | null = null;
  try {
    return await getPostgresInstance().transaction(async (client) => {
      const created = await client.query<{ id: string }>(
        `INSERT INTO collaborative_documents
           (title, created_by, last_edited_by, document_subtype, permissions, is_public)
         VALUES ($1, $2, $2, $3, $4, false)
         RETURNING id`,
        [
          input.title,
          input.userId,
          PDF_SUBTYPE,
          JSON.stringify({
            [input.userId]: { level: 'owner', granted_at: new Date().toISOString() },
          }),
        ]
      );
      id = created.rows[0].id;
      // The file goes down before the commit: if it fails the rows roll back,
      // if the commit fails afterwards the catch below removes the file.
      await writeSource(id, input.source.id, input.bytes);
      await client.query(
        `INSERT INTO pdf_document_files (document_id, sources) VALUES ($1, $2::jsonb)`,
        [id, JSON.stringify([input.source])]
      );
      await client.query(
        `INSERT INTO collaborative_documents_init (document_id, init_data) VALUES ($1, $2)`,
        [id, init]
      );
      return { id };
    });
  } catch (error) {
    if (id) {
      await removeDocumentFiles(id).catch((cleanupError) =>
        log.warn(
          `Could not remove files of rolled-back pdf document ${id}: ${String(cleanupError)}`
        )
      );
    }
    throw error;
  }
}

/** A trashed document is not found: the trash state is read in the same statement. */
export async function getPdfDocument(id: string): Promise<PdfDocumentRow | null> {
  const rows = await getPostgresInstance().query<PdfDocumentRow>(
    `SELECT f.document_id, f.sources, f.updated_at,
            d.id, d.title, d.created_by, d.permissions, d.is_public, d.share_mode, d.share_permission
     FROM pdf_document_files f
     JOIN collaborative_documents d ON d.id = f.document_id
     WHERE f.document_id = $1
       AND d.document_subtype = 'pdf'
       AND d.deleted_at IS NULL AND d.is_deleted = false`,
    [id]
  );
  return rows[0] ?? null;
}

/**
 * The one guard for guests: a pdf that is public (`is_public` or `share_mode = 'public'`) and not
 * trashed, decided in a single statement so nothing private, trashed or non-pdf can slip through.
 * Returns only what a guest may see — never owners, permissions or comments.
 */
export async function getPublicPdfDocument(
  id: string
): Promise<{ id: string; title: string; sources: PdfSource[] } | null> {
  const rows = await getPostgresInstance().query<{
    id: string;
    title: string;
    sources: PdfSource[];
  }>(
    `SELECT d.id, d.title, f.sources
     FROM pdf_document_files f
     JOIN collaborative_documents d ON d.id = f.document_id
     WHERE f.document_id = $1
       AND d.document_subtype = 'pdf'
       AND (d.is_public = true OR d.share_mode = 'public')
       AND d.deleted_at IS NULL AND d.is_deleted = false`,
    [id]
  );
  return rows[0] ?? null;
}

/** `'limit'` when the document already has `MAX_PDF_SOURCES` sources (or is gone/trashed). */
export async function addSource(
  id: string,
  source: PdfSource,
  bytes: Buffer
): Promise<'ok' | 'limit'> {
  await writeSource(id, source.id, bytes);
  const updated = await getPostgresInstance().query(
    `UPDATE pdf_document_files f
     SET sources = f.sources || $2::jsonb, updated_at = now()
     FROM collaborative_documents d
     WHERE f.document_id = d.id AND d.id = $1
       AND d.deleted_at IS NULL AND d.is_deleted = false
       AND jsonb_array_length(f.sources) < $3
     RETURNING f.document_id`,
    [id, JSON.stringify([source]), MAX_PDF_SOURCES]
  );
  if (updated.length === 0) {
    await removeSource(id, source.id).catch(() => undefined);
    return 'limit';
  }
  return 'ok';
}

type CommentRow = {
  id: string;
  parent_id: string | null;
  page_id: string;
  x: number;
  y: number;
  author_id: string | null;
  author_name: string | null;
  body: string;
  resolved: boolean;
  created_at: Date | string;
};

function toComment(row: CommentRow): PdfComment {
  return {
    id: row.id,
    parentId: row.parent_id,
    pageId: row.page_id,
    x: row.x,
    y: row.y,
    authorId: row.author_id,
    authorName: row.author_name,
    body: row.body,
    resolved: row.resolved,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

const COMMENT_COLUMNS = `c.id, c.parent_id, c.page_id, c.x, c.y, c.author_id, c.body, c.resolved,
            c.created_at, COALESCE(p.display_name, p.first_name) AS author_name`;

export async function listPdfComments(documentId: string): Promise<PdfComment[]> {
  const rows = (await getPostgresInstance().query(
    `SELECT ${COMMENT_COLUMNS}
     FROM pdf_document_comments c
     JOIN collaborative_documents d ON d.id = c.document_id
     LEFT JOIN profiles p ON p.id = c.author_id
     WHERE c.document_id = $1
       AND d.deleted_at IS NULL AND d.is_deleted = false
     ORDER BY c.created_at ASC`,
    [documentId]
  )) as CommentRow[];
  return rows.map(toComment);
}

/** `null` when the document is gone/trashed or `parentId` is not a comment of it. */
export async function createPdfComment(input: {
  documentId: string;
  authorId: string;
  pageId: string;
  x: number;
  y: number;
  body: string;
  parentId: string | null;
}): Promise<PdfComment | null> {
  const rows = (await getPostgresInstance().query(
    `WITH ins AS (
       INSERT INTO pdf_document_comments (document_id, parent_id, page_id, x, y, author_id, body)
       SELECT d.id, $2::uuid, $3::uuid, $4, $5, $6::uuid, $7
       FROM collaborative_documents d
       WHERE d.id = $1 AND d.deleted_at IS NULL AND d.is_deleted = false
         AND ($2::uuid IS NULL OR EXISTS (
           SELECT 1 FROM pdf_document_comments pc WHERE pc.id = $2::uuid AND pc.document_id = d.id))
       RETURNING *
     )
     SELECT ${COMMENT_COLUMNS}
     FROM ins c LEFT JOIN profiles p ON p.id = c.author_id`,
    [input.documentId, input.parentId, input.pageId, input.x, input.y, input.authorId, input.body]
  )) as CommentRow[];
  return rows[0] ? toComment(rows[0]) : null;
}

/** `null` when the comment is not in this (live) document. */
export async function setPdfCommentResolved(
  documentId: string,
  commentId: string,
  resolved: boolean
): Promise<PdfComment | null> {
  const rows = (await getPostgresInstance().query(
    `WITH upd AS (
       UPDATE pdf_document_comments c SET resolved = $3
       FROM collaborative_documents d
       WHERE c.id = $2 AND c.document_id = $1 AND d.id = c.document_id
         AND d.deleted_at IS NULL AND d.is_deleted = false
       RETURNING c.*
     )
     SELECT ${COMMENT_COLUMNS}
     FROM upd c LEFT JOIN profiles p ON p.id = c.author_id`,
    [documentId, commentId, resolved]
  )) as CommentRow[];
  return rows[0] ? toComment(rows[0]) : null;
}
