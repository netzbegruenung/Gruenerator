/**
 * Wer Kommentare aus `board_comments` lesen und schreiben darf. Die Tabelle trägt
 * die Kommentare zweier Dokumentarten: Boards (`card_id` = Karte bzw. Element
 * eines Whiteboards) und Designs aus dem Canvas-Editor (`card_id` =
 * `<Seiten-Id>:<Element-Id>`, denn eine duplizierte Seite behält die Ids ihrer
 * Elemente). Bei beiden gilt: Wer das Dokument sehen darf, darf kommentieren.
 */
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { isVorlageSnapshotCanvas } from '../canvas/canvasRepository.js';
import {
  canWriteDocument,
  checkDocumentAccess,
  type DocumentAccessSubject,
  type DocumentWriteSubject,
} from '../docs/documentAccess.js';

import { checkBoardAccess, type BoardAccessResult } from './boardAccess.js';

const db = getPostgresInstance();

/** `boardTitle` und `createdBy` nennen bei `kind: 'canvas'` das Design. */
export interface CommentAccessResult extends BoardAccessResult {
  kind: 'board' | 'canvas';
}

export async function checkCommentAccess(
  documentId: string,
  userId: string
): Promise<CommentAccessResult> {
  const board = await checkBoardAccess(documentId, userId);
  if (board.createdBy !== null) return { ...board, kind: 'board' };

  const rows = await db.query<
    DocumentAccessSubject & DocumentWriteSubject & { title: string | null }
  >(
    `SELECT id, title, created_by, permissions, is_public, share_mode, share_permission
     FROM collaborative_documents
     WHERE id = $1 AND document_subtype = 'canvas' AND is_deleted = false`,
    [documentId]
  );
  const canvas = rows[0];
  // Der eingefrorene Stand hinter einer Vorlage ist kein Dokument, über das jemand spricht.
  if (!canvas || (await isVorlageSnapshotCanvas(documentId))) return { ...board, kind: 'board' };

  const { hasAccess } = await checkDocumentAccess(canvas, userId);
  return {
    kind: 'canvas',
    hasAccess,
    boardTitle: canvas.title,
    createdBy: canvas.created_by,
    canEdit: hasAccess && (await canWriteDocument(canvas, userId)),
  };
}
