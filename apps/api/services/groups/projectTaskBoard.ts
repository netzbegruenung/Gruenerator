/**
 * Das Aufgaben-Board eines Projekts (`groups.task_board_id`): ein ins Projekt
 * geteiltes Kanban-Board, dessen offene Karten die Projektseite („Aufgaben")
 * und die Chats im Projekt zeigen.
 *
 * Gelesen wird die Verknüpfung nur, solange das Board lebt (Papierkorb) und ins
 * Projekt geteilt ist — wer die Freigabe zurücknimmt, nimmt auch die Aufgaben
 * aus dem Projekt. Offen heißt: nicht in der Erledigt-Spalte, dieselbe Regel wie
 * Board und Tagesbriefing (`getBoardDoneStatusId`). Dringlichkeit ist die
 * Fälligkeit: Boards haben kein Prioritätsfeld.
 */
import { type GroupTaskBoardResponse, type ProjectBoardTask } from '@gruenerator/contracts';
import { boardAssigneeUserIds, getBoardDoneStatusId } from '@gruenerator/shared/utils';

import { embedUntrusted } from '../../routes/chat/services/untrustedContent.js';
import {
  FIELD_IDS,
  boardTypeOfContent,
  loadBoardState,
  resolveCardDisplay,
  type BoardState,
} from '../boards/BoardService.js';
import { dueDay, sortByDue } from '../boards/myOpenCards.js';

import { ARCHIVED_PROJECT_READ_ONLY, getPostgresAndCheckMembership } from './groupMembership.js';

/** Höchstens so viele Karten gehen an die Projektseite. */
export const PROJECT_TASK_LIMIT = 50;

/** Höchstens so viele Karten nennt der Prompt eines Projekt-Chats (je ~25 Token). */
export const PROJECT_TASK_PROMPT_LIMIT = 10;

const TITLE_MAX_CHARS = 120;

export type ProjectTaskBoard = Omit<GroupTaskBoardResponse, 'success' | 'boards'>;
type LinkableBoard = GroupTaskBoardResponse['boards'][number];

const NO_BOARD: ProjectTaskBoard = { board: null, tasks: [], openCount: 0 };

/** Ein Fehler, den die Person beheben kann (HTTP 400). */
export class ProjectTaskBoardError extends Error {}

/** Die offenen Karten eines geladenen Boards, die fälligsten zuerst. */
export function openBoardTasks(board: BoardState, userId: string): ProjectBoardTask[] {
  if (board.boardType === 'whiteboard') return [];
  const doneId = getBoardDoneStatusId(board.fields);
  const tasks: ProjectBoardTask[] = [];
  for (const row of board.rows) {
    if (row.archivedAt) continue;
    if (doneId !== null && row.cells[FIELD_IDS.STATUS] === doneId) continue;
    const card = resolveCardDisplay(board.fields, row);
    const title = card.cardTitle?.trim();
    if (!title) continue;
    tasks.push({
      cardId: row.id,
      title: title.slice(0, TITLE_MAX_CHARS),
      dueDate: dueDay(card.dueDate),
      status: card.statusLabel,
      assignees: card.assigneeNames,
      mine: boardAssigneeUserIds(row.cells[FIELD_IDS.ASSIGNEE]).includes(userId),
    });
  }
  return sortByDue(tasks);
}

type Postgres = Awaited<ReturnType<typeof getPostgresAndCheckMembership>>['postgres'];

async function readTaskBoard(
  postgres: Postgres,
  groupId: string,
  userId: string,
  limit: number
): Promise<ProjectTaskBoard> {
  const linked = await postgres.queryOne<{ id: string }>(
    `SELECT cd.id::text AS id
       FROM groups g
       JOIN collaborative_documents cd ON cd.id = g.task_board_id
      WHERE g.id = $1::uuid AND g.deleted_at IS NULL
        AND cd.deleted_at IS NULL AND cd.is_deleted = false
        AND EXISTS (
          SELECT 1 FROM group_content_shares gcs
           WHERE gcs.group_id = g.id
             AND gcs.content_type = 'collaborative_documents'
             AND gcs.content_id = cd.id::text
        )`,
    [groupId],
    { table: 'groups' }
  );
  if (!linked) return NO_BOARD;

  const board = await loadBoardState(linked.id, userId);
  if (!board || board.boardType === 'whiteboard') return NO_BOARD;
  const tasks = openBoardTasks(board, userId);
  return {
    board: { id: board.id, title: board.title },
    tasks: tasks.slice(0, limit),
    openCount: tasks.length,
  };
}

/** Ins Projekt geteilte, lebende Boards samt `content` (für die Board-Art). */
async function sharedBoards(
  postgres: Postgres,
  groupId: string,
  boardId: string | null
): Promise<Array<LinkableBoard & { content: unknown }>> {
  return postgres.query<LinkableBoard & { content: unknown }>(
    `SELECT cd.id::text AS id, COALESCE(cd.title, 'Ohne Titel') AS title, cd.content
       FROM collaborative_documents cd
      WHERE cd.document_subtype = 'boards'
        AND cd.deleted_at IS NULL AND cd.is_deleted = false
        AND ($2::uuid IS NULL OR cd.id = $2::uuid)
        AND EXISTS (
          SELECT 1 FROM group_content_shares gcs
           WHERE gcs.group_id = $1::uuid
             AND gcs.content_type = 'collaborative_documents'
             AND gcs.content_id = cd.id::text
        )
      ORDER BY cd.title`,
    [groupId, boardId],
    { table: 'collaborative_documents' }
  );
}

/** Nur Boards mit Karten führen Aufgaben; ein Whiteboard hat keine. */
function linkable(rows: Array<LinkableBoard & { content: unknown }>): LinkableBoard[] {
  return rows
    .filter((row) => boardTypeOfContent(row.content) !== 'whiteboard')
    .map(({ id, title }) => ({ id, title }));
}

/**
 * Das Aufgaben-Board eines Projekts samt offenen Karten. Wirft, wenn die Person
 * nicht Mitglied ist (der Handler macht daraus 403).
 */
export async function loadProjectTaskBoard(
  groupId: string,
  userId: string,
  limit: number = PROJECT_TASK_LIMIT
): Promise<ProjectTaskBoard> {
  const { postgres } = await getPostgresAndCheckMembership(groupId, userId);
  return readTaskBoard(postgres, groupId, userId, limit);
}

/** Wie `loadProjectTaskBoard`, dazu die Boards, die sich verknüpfen lassen (Projektseite). */
export async function loadProjectTaskBoardWithChoices(
  groupId: string,
  userId: string
): Promise<ProjectTaskBoard & { boards: LinkableBoard[] }> {
  const { postgres } = await getPostgresAndCheckMembership(groupId, userId);
  const [taskBoard, rows] = await Promise.all([
    readTaskBoard(postgres, groupId, userId, PROJECT_TASK_LIMIT),
    sharedBoards(postgres, groupId, null),
  ]);
  return { ...taskBoard, boards: linkable(rows) };
}

/**
 * Ein ins Projekt geteiltes Kanban-Board als Aufgaben-Board verknüpfen
 * (`boardId: null` löst die Verknüpfung). Nur Projekt-Admins, nicht im
 * archivierten Projekt.
 */
export async function setProjectTaskBoard(
  groupId: string,
  userId: string,
  boardId: string | null
): Promise<void> {
  const { postgres, isArchived } = await getPostgresAndCheckMembership(groupId, userId, true);
  if (isArchived) throw new ProjectTaskBoardError(ARCHIVED_PROJECT_READ_ONLY);

  if (boardId) {
    const rows = await sharedBoards(postgres, groupId, boardId);
    if (rows.length === 0) {
      throw new ProjectTaskBoardError('Dieses Board ist nicht in diesem Projekt.');
    }
    if (linkable(rows).length === 0) {
      throw new ProjectTaskBoardError(
        'Nur ein Board mit Karten kann die Aufgaben des Projekts führen.'
      );
    }
  }

  await postgres.exec(`UPDATE groups SET task_board_id = $1::uuid WHERE id = $2::uuid`, [
    boardId,
    groupId,
  ]);
}

/** Eine Karte als Prompt-Zeile. */
function taskLine(task: ProjectBoardTask): string {
  const parts = [task.title];
  if (task.dueDate) parts.push(`fällig ${task.dueDate}`);
  if (task.status) parts.push(task.status);
  if (task.assignees.length) parts.push(`zuständig: ${task.assignees.join(', ')}`);
  return `- ${parts.join(' · ')} (cardId=${task.cardId})`;
}

/**
 * Der Prompt-Abschnitt eines Projekt-Chats: welches Board die Aufgaben führt
 * und was gerade offen ist. Leer ohne Aufgaben-Board. Titel und Namen sind Text
 * der Mitglieder, deshalb eingebettet.
 */
export function formatProjectTaskBoard(taskBoard: ProjectTaskBoard | null | undefined): string {
  if (!taskBoard?.board) return '';
  const { board, tasks, openCount } = taskBoard;
  const lines = [`Board: ${board.title}`];
  if (tasks.length === 0) lines.push('Offen ist dort gerade nichts.');
  else {
    if (openCount > tasks.length) {
      lines.push(`Die ${tasks.length} fälligsten von ${openCount} offenen Karten:`);
    }
    lines.push(...tasks.map(taskLine));
  }
  return `\n\n## AUFGABEN DES PROJEKTS\n\nDas Projekt führt seine Aufgaben in einem Board (boardId=${board.id}). Die offenen Karten, die fälligsten zuerst:\n\n${embedUntrusted('projekt_aufgaben', lines.join('\n'))}\n\nFragen nach offenen Aufgaben, Fristen und Zuständigkeiten im Projekt beantwortest du aus dieser Liste. Für Details, weitere Karten oder Änderungen (anlegen, verschieben, erledigen, Frist setzen, zuweisen) nutze \`boards_tasks\` mit dieser boardId.`;
}
