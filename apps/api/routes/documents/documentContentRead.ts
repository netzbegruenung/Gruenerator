/**
 * GET /api/documents/:id/content — who may read a document, and whose
 * chunks hold its text.
 *
 * Readable is what the chat may search: the own file, a file shared into a
 * Projekt the reader actively belongs to, or a source of a readable notebook
 * (`authorizeDocumentScope`). The text lives in Qdrant under the OWNER's
 * `user_id`, so it is fetched with that id, not the reader's.
 */
import { type DocumentContent } from '@gruenerator/contracts';

import { isPdfOriginal } from '../../services/document-services/documentOriginals.js';
import { type DocumentRecord } from '../../services/document-services/PostgresDocumentService/types.js';

export interface DocumentContentReadDeps {
  authorize: (userId: string, ids: string[]) => Promise<{ documentIds: string[] }>;
  ownerOf: (documentId: string) => Promise<string | null>;
  getDocument: (documentId: string, ownerId: string) => Promise<DocumentRecord | null>;
  getFullText: (
    ownerId: string,
    documentId: string
  ) => Promise<{ success: boolean; fullText?: string }>;
  onFullTextError: (error: unknown) => void;
}

/** `null` = not found or not readable; both answer 404. */
export async function readDocumentContent(
  userId: string,
  documentId: string,
  deps: DocumentContentReadDeps
): Promise<DocumentContent | null> {
  const { documentIds } = await deps.authorize(userId, [documentId]);
  if (!documentIds.includes(documentId)) return null;

  const ownerId = await deps.ownerOf(documentId);
  if (!ownerId) return null;
  const document = await deps.getDocument(documentId, ownerId);
  if (!document) return null;

  // A Qdrant miss/failure degrades to empty text rather than failing the request.
  let ocrText = '';
  try {
    const result = await deps.getFullText(ownerId, documentId);
    if (result.success && result.fullText) ocrText = result.fullText;
  } catch (error) {
    deps.onFullTextError(error);
  }

  // Coalesce the nullable Drizzle columns to their schema defaults so the
  // wire shape is stable (mirrors the column defaults in the schema file).
  return {
    id: document.id,
    title: document.title,
    filename: document.filename ?? null,
    // page_count reaches DocumentRecord via its index signature (typed
    // `unknown`); narrow the real integer column back to number | null.
    page_count: typeof document.page_count === 'number' ? document.page_count : null,
    status: document.status ?? 'pending',
    vector_count: document.vector_count ?? 0,
    source_type: document.source_type ?? 'manual',
    ocr_text: ocrText,
    created_at: document.created_at,
    has_pdf_original: isPdfOriginal(document),
    has_original: typeof document.file_path === 'string' && document.file_path.length > 0,
  };
}
