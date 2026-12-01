import { promisify } from 'util';
import { gzip } from 'zlib';

import { type PdfEdits, type PdfSource, seedPdfYdoc } from '@gruenerator/contracts';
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
  const rows = await getPostgresInstance().query(
    `SELECT f.document_id, f.sources, f.updated_at,
            d.id, d.title, d.created_by, d.permissions, d.is_public, d.share_mode, d.share_permission
     FROM pdf_document_files f
     JOIN collaborative_documents d ON d.id = f.document_id
     WHERE f.document_id = $1
       AND d.document_subtype = 'pdf'
       AND d.deleted_at IS NULL AND d.is_deleted = false`,
    [id]
  );
  return (rows[0] as PdfDocumentRow | undefined) ?? null;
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
