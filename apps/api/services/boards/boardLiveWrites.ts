/**
 * The one way the server writes board cards: into the board's LIVE Yjs doc via the
 * Hocuspocus internal API. A write next to it into `yjs_document_updates` is lost as
 * soon as an open board stores its in-memory state again (Hocuspocus stores the full
 * state, it does not merge the row) — so there is no fallback: when Hocuspocus is
 * unreachable the call throws, and a confirm card stays confirmable.
 *
 * Due dates are mirrored into `board_card_due_dates` (the reminder worker reads it).
 */
import { type BoardOp, type BoardOpResult, type WhiteboardNotesBody } from '@gruenerator/contracts';
import { type BoardCardChanges, type NewBoardCard } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { HocuspocusInternalError, hocuspocusInternal } from '../collab/hocuspocusInternal.js';

import { syncCardDueDateMirror } from './cardDueDateMirror.js';

const log = createLogger('boardLiveWrites');

/** A refusal written for the person (German, curated) — safe to show as is. */
export class BoardCardError extends Error {
  constructor(readonly refusal: string) {
    super(refusal);
  }
}

export interface CardWriteResult {
  ok: true;
  cardId: string;
  applied: string[];
  /** Profil-Ids, die durch diese Änderung neu zuständig sind — für Verlauf und Benachrichtigung. */
  addedAssigneeIds: string[];
  /** Alle Zuständigen nach der Änderung (Namen), wie das Web sie im Verlauf festhält. */
  assigneeNames: string[];
  /** Kartentitel nach der Änderung, für den Verlaufseintrag. */
  cardTitle: string | null;
}

const boardPath = (boardId: string, route: 'rows' | 'card' | 'ops' | 'whiteboard-notes') =>
  `/internal/board/${encodeURIComponent(boardId)}/${route}`;

/** Maps the curated refusals of the board routes; anything else stays an error. */
function asRefusal(boardId: string, err: unknown): unknown {
  if (!(err instanceof HocuspocusInternalError)) return err;
  const body = (err.body ?? {}) as { code?: unknown; error?: unknown };
  if (err.status === 409 && body.code === 'BOARD_NOT_INITIALIZED') {
    return new BoardCardError(`Board ${boardId} nicht gefunden oder ohne Yjs-Dokument.`);
  }
  if ((err.status === 404 || err.status === 422) && typeof body.error === 'string' && body.code) {
    return new BoardCardError(body.error);
  }
  return err;
}

export async function addBoardCards(
  boardId: string,
  cards: NewBoardCard[],
  userId: string
): Promise<{ cardIds: string[] }> {
  if (cards.length === 0) return { cardIds: [] };
  let answer: { cardIds: string[] };
  try {
    answer = (await hocuspocusInternal('POST', boardPath(boardId, 'rows'), {
      rows: cards,
      userId,
    })) as { cardIds: string[] };
  } catch (err) {
    throw asRefusal(boardId, err);
  }
  // Ohne Spiegel bekam eine mit Termin angelegte Karte (Chat, MCP) nie eine Erinnerung.
  const db = getPostgresInstance();
  for (const [i, card] of cards.entries()) {
    const cardId = answer.cardIds[i];
    if (card.dueDate && cardId) await syncCardDueDateMirror(db, boardId, cardId, card.dueDate);
  }
  log.info(`Added ${cards.length} card(s) to board ${boardId}`);
  return { cardIds: answer.cardIds };
}

/** Edit one card. Access must be checked by the caller (e.g. `hasWriteAccess`). */
export async function updateBoardCard(
  boardId: string,
  cardId: string,
  changes: BoardCardChanges
): Promise<CardWriteResult> {
  let answer: Omit<CardWriteResult, 'cardId'>;
  try {
    answer = (await hocuspocusInternal('POST', boardPath(boardId, 'card'), {
      cardId,
      changes,
    })) as Omit<CardWriteResult, 'cardId'>;
  } catch (err) {
    throw asRefusal(boardId, err);
  }
  if (changes.dueDate !== undefined && answer.applied.includes('Fällig')) {
    await syncCardDueDateMirror(getPostgresInstance(), boardId, cardId, changes.dueDate);
  }
  if (answer.applied.length)
    log.info(`Updated card ${cardId} on board ${boardId}: ${answer.applied.join(', ')}`);
  return {
    ok: true,
    cardId,
    applied: answer.applied,
    addedAssigneeIds: answer.addedAssigneeIds,
    assigneeNames: answer.assigneeNames,
    cardTitle: answer.cardTitle,
  };
}

/**
 * Apply board operations (columns, cards, labels, checklists, fields, views) in one
 * all-or-nothing write. Access must be checked by the caller (e.g. `hasWriteAccess`).
 */
export async function applyBoardLiveOps(
  boardId: string,
  ops: BoardOp[],
  userId: string
): Promise<BoardOpResult[]> {
  let answer: { results: BoardOpResult[] };
  try {
    answer = (await hocuspocusInternal('POST', boardPath(boardId, 'ops'), { ops, userId })) as {
      results: BoardOpResult[];
    };
  } catch (err) {
    throw asRefusal(boardId, err);
  }
  log.info(`Applied ${ops.length} op(s) to board ${boardId}`);
  // A deleted card must leave the reminder worker's mirror, or it reminds of a ghost.
  for (const op of ops) {
    if (op.op === 'delete_card') {
      await syncCardDueDateMirror(getPostgresInstance(), boardId, op.cardId, null);
    }
  }
  return answer.results;
}

/** Adds sticky notes to a whiteboard's live doc (chat and MCP `add_note`); answers their ids. */
export async function addWhiteboardNotes(
  boardId: string,
  notes: WhiteboardNotesBody['notes']
): Promise<string[]> {
  let answer: { ids: string[] };
  try {
    answer = (await hocuspocusInternal('POST', boardPath(boardId, 'whiteboard-notes'), {
      notes,
    })) as { ids: string[] };
  } catch (err) {
    throw asRefusal(boardId, err);
  }
  log.info(`Added ${answer.ids.length} sticky note(s) to whiteboard ${boardId}`);
  return answer.ids;
}
