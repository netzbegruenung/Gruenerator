/**
 * Tasks of a meeting → cards on a board. One way: nothing comes back.
 *
 * `exportId` makes it safe to repeat. The card ids derive from it and
 * Hocuspocus skips ids it already has, so an answer lost on the way does not
 * double the cards; the row in `meeting_exports` is written only once they exist.
 */
import { type ExportMeetingBody, type MeetingTask } from '@gruenerator/contracts';
import { v5 as uuidv5 } from 'uuid';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { addBoardCards } from '../boards/boardLiveWrites.js';
import {
  createBoardDocument,
  postProcessBoardStructure,
  removeNewBoardDocument,
  seedNewBoardStructure,
} from '../boards/BoardService.js';

import { lastExport, listWritableBoards } from './meetingBoards.js';
import { getMeetingForWork } from './meetingRepository.js';

const log = createLogger('MeetingExport');

export const cardTitle = (task: Pick<MeetingTask, 'text' | 'person'>): string =>
  task.person ? `${task.person}: ${task.text}` : task.text;

export type ExportResult =
  | { kind: 'ok'; boardId: string; boardTitle: string }
  | { kind: 'confirm'; boardTitle: string }
  | { kind: 'not_found' }
  | { kind: 'board_gone' }
  | { kind: 'failed' };

export async function exportTasks(
  meetingId: string,
  userId: string,
  body: ExportMeetingBody
): Promise<ExportResult> {
  // A second request with the same id waits here for the first.
  return getPostgresInstance().transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [body.exportId]);
    return runExport(meetingId, userId, body);
  });
}

async function runExport(
  meetingId: string,
  userId: string,
  { exportId, target, confirmed }: ExportMeetingBody
): Promise<ExportResult> {
  const db = getPostgresInstance();
  const meeting = await getMeetingForWork(meetingId, userId);
  const tasks = meeting?.row.analysis.tasks ?? [];
  if (!meeting || tasks.length === 0) return { kind: 'not_found' };

  const [done] = await db.query<{ board_id: string; board_title: string }>(
    `SELECT e.board_id, e.board_title FROM meeting_exports e
      WHERE e.id = $1 AND e.meeting_id = $2 AND e.user_id = $3`,
    [exportId, meetingId, userId]
  );
  if (done) return { kind: 'ok', boardId: done.board_id, boardTitle: done.board_title };

  if (!confirmed) {
    const earlier = await lastExport(meetingId, userId);
    if (earlier) return { kind: 'confirm', boardTitle: earlier.boardTitle };
  }

  const cards = tasks.map((task, i) => ({
    id: uuidv5(String(i), exportId),
    title: cardTitle(task),
  }));
  let board: { id: string; title: string };
  try {
    if (target.kind === 'new') {
      board = await createFilledBoard(meeting.row.title, cards, userId);
    } else {
      const known = (await listWritableBoards(userId)).find((b) => b.id === target.boardId);
      if (!known) return { kind: 'board_gone' };
      await addBoardCards(known.id, cards, userId);
      board = known;
    }
  } catch (error) {
    log.warn(`Meeting ${meetingId}: export failed (${(error as Error).message})`);
    reportBackgroundError(error, { job: 'meeting-export', meetingId });
    return { kind: 'failed' };
  }
  await db.query(
    `INSERT INTO meeting_exports (id, meeting_id, user_id, board_id, board_title)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
    [exportId, meetingId, userId, board.id, board.title]
  );
  return { kind: 'ok', boardId: board.id, boardTitle: board.title };
}

async function createFilledBoard(
  title: string,
  cards: { id: string; title: string }[],
  userId: string
): Promise<{ id: string; title: string }> {
  const board = await createBoardDocument(title, userId);
  try {
    const structure = {
      title,
      statusOptions: [
        { id: 'offen', name: 'Offen' },
        { id: 'in-arbeit', name: 'In Arbeit' },
        { id: 'erledigt', name: 'Erledigt' },
      ],
      rows: cards.map((card) => ({ ...card, status: 'offen', description: '' })),
    };
    await seedNewBoardStructure(board.id, postProcessBoardStructure(structure, userId));
    return board;
  } catch (error) {
    await removeNewBoardDocument(board.id);
    throw error;
  }
}
