/**
 * Server-side reader for the prose body of a BlockNote collaborative document
 * (docs subtypes). Reads the authoritative Yjs state as plain text. Access is
 * `checkDocumentAccess`: the docs list's predicate would miss the Website role
 * of an article's doc.
 *
 * Sheets/presentations/boards have their own richer readers
 * (loadSheetState/loadPresentationState/loadBoardState + formatters); this
 * covers the prose docs that have no structured loader.
 */

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { getDocumentHtml } from '../../services/docs/docContentService.js';
import { docHtmlToText } from '../../services/docs/docHtml.js';
import {
  checkDocumentAccess,
  type DocumentAccessSubject,
} from '../../services/docs/documentAccess.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('DocProseReader');

const PROSE_SUBTYPES = [
  'blank',
  'docs',
  'antrag',
  'pressemitteilung',
  'protokoll',
  'notizen',
  'redaktionsplan',
  'checkliste',
  'einladung',
  'tabelle',
];

/**
 * Read the plain-text prose of a document the user may access. Returns null if
 * the document is not visible to the user, has no snapshot, or fails to decode.
 */
export async function loadDocumentProse(docId: string, userId: string): Promise<string | null> {
  const db = getPostgresInstance();

  // Any prose subtype is allowed here; callers pass ids they already surfaced via office search.
  const rows = (await db.query(
    `SELECT id, created_by, permissions, is_public, share_mode FROM collaborative_documents
     WHERE id = $1::uuid AND is_deleted = false AND document_subtype = ANY($2::text[])`,
    [docId, PROSE_SUBTYPES]
  )) as DocumentAccessSubject[];
  if (!rows[0] || !(await checkDocumentAccess(rows[0], userId)).hasAccess) return null;

  try {
    // Snapshots alone are two kinds of stale: they are written at most every 5
    // minutes (so the newest edits live in `yjs_document_updates`), and a
    // document created server-side and never opened has none at all — it only
    // has `collaborative_documents_init`. `getDocumentHtml` walks the same
    // three tiers the editor does, live doc first.
    const { html } = await getDocumentHtml(docId);
    const text = docHtmlToText(html);
    return text.length > 0 ? text : null;
  } catch (err) {
    log.warn(`[DocProse] Failed to decode document ${docId}: ${err}`);
    return null;
  }
}
