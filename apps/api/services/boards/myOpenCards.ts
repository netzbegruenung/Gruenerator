/**
 * Die offenen Board-Karten, die einer Person zugewiesen sind — die „Aufgaben"
 * des Tagesbriefings.
 *
 * Offen heißt: nicht in der Erledigt-Spalte des Boards (`getBoardDoneStatusId`,
 * dieselbe Regel wie das Web-Board). Zugewiesen heißt: die Profil-Id steht in
 * der Zuständigkeitszelle — ein nackter Anzeigename ohne Id zählt nicht, weil
 * Namen nicht eindeutig sind.
 *
 * Das Chat-Werkzeug `boards_tasks.my_tasks` liest standardmäßig dieselbe Menge
 * und mit `mine: false` breiter (alles mit Datum oder Zuweisung).
 */
import { boardAssigneeUserIds, getBoardDoneStatusId } from '@gruenerator/shared/utils';

import { createLogger } from '../../utils/logger.js';

import { FIELD_IDS, listUserBoards, loadBoardState, type BoardState } from './BoardService.js';

const log = createLogger('myOpenCards');

/** Höchstens so viele zuletzt bearbeitete Boards werden geöffnet (Yjs-Decode je Board). */
export const MY_OPEN_CARDS_MAX_BOARDS = 12;

const BOARDS_PER_BATCH = 8;

export interface MyOpenCard {
  boardId: string;
  boardTitle: string;
  cardId: string;
  title: string;
  /** `YYYY-MM-DD` oder null. */
  dueDate: string | null;
}

/** `YYYY-MM-DD` aus einer Fälligkeitszelle, sonst null. */
export function dueDay(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return match ? match[1] : null;
}

/** Leere Zuständigkeit. Ein nackter Name oder ein Agent ist eine Zuweisung. */
function isUnassigned(raw: unknown): boolean {
  return typeof raw !== 'string' || ['', '[]', 'null'].includes(raw.trim());
}

/**
 * Die offenen, dieser Person zugewiesenen Karten eines geladenen Boards; mit
 * `includeUnassigned` auch die mit Datum, für die niemand eingetragen ist — ohne
 * Datum wäre es der ganze Ideenspeicher.
 */
export function openCardsAssignedTo(
  board: BoardState,
  userId: string,
  includeUnassigned = false
): MyOpenCard[] {
  if (board.boardType === 'whiteboard') return [];
  const doneId = getBoardDoneStatusId(board.fields);
  const cards: MyOpenCard[] = [];
  for (const row of board.rows) {
    if (row.archivedAt) continue;
    const status = row.cells[FIELD_IDS.STATUS];
    if (doneId !== null && status === doneId) continue;
    const assignee = row.cells[FIELD_IDS.ASSIGNEE];
    const dueDate = dueDay(row.cells[FIELD_IDS.DUE_DATE]);
    const mine =
      boardAssigneeUserIds(assignee).includes(userId) ||
      (includeUnassigned && dueDate !== null && isUnassigned(assignee));
    if (!mine) continue;
    const title = row.cells[FIELD_IDS.TITLE];
    if (typeof title !== 'string' || !title.trim()) continue;
    cards.push({
      boardId: board.id,
      boardTitle: board.title,
      cardId: row.id,
      title: title.trim(),
      dueDate,
    });
  }
  return cards;
}

/** Fällige zuerst (frühestes Datum vorn), Karten ohne Datum ans Ende. */
export function sortByDue<T extends { dueDate: string | null }>(cards: readonly T[]): T[] {
  return [...cards].sort((a, b) => {
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return 0;
  });
}

/**
 * Alle offenen, zugewiesenen Karten über die zuletzt bearbeiteten Boards der
 * Person. Ein Board, das nicht lädt, fehlt — es bricht nicht das Ganze.
 *
 * `ownUnassigned`: dazu Karten mit Datum, aber ohne Zuständige, auf Boards, die
 * der Person gehören. Wer allein arbeitet, weist sich selten selbst zu; auf geteilten
 * Boards wären es die Aufgaben anderer.
 *
 * `maxBoards`: wer es setzt, erfährt über `onBoardError` auch, dass es mehr Boards
 * gibt und die Liste deshalb unvollständig ist.
 */
export async function listMyOpenCards(
  userId: string,
  {
    ownUnassigned = false,
    onBoardError,
    maxBoards,
  }: { ownUnassigned?: boolean; onBoardError?: () => void; maxBoards?: number } = {}
): Promise<MyOpenCard[]> {
  const limit = maxBoards ?? MY_OPEN_CARDS_MAX_BOARDS;
  // One more than asked for shows whether something is left out.
  const listed = await listUserBoards(userId, maxBoards === undefined ? limit : limit + 1);
  if (listed.length > limit) onBoardError?.();
  const boards = listed.slice(0, limit);
  const loaded: (BoardState | null)[] = [];
  for (let i = 0; i < boards.length; i += BOARDS_PER_BATCH) {
    loaded.push(
      ...(await Promise.all(
        boards.slice(i, i + BOARDS_PER_BATCH).map((b) =>
          loadBoardState(b.id, userId).catch((error: unknown) => {
            log.warn(`Board ${b.id} not loadable for open cards: ${(error as Error).message}`);
            onBoardError?.();
            return null;
          })
        )
      ))
    );
  }
  const cards = loaded.flatMap((board, i) =>
    board ? openCardsAssignedTo(board, userId, ownUnassigned && boards[i].is_own === true) : []
  );
  return sortByDue(cards);
}
