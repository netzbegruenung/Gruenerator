/**
 * The calendar of one project: its appointments, its shared recordings, its
 * decided Terminumfragen and the due cards of its task board. Every member sees the same; nothing
 * personal (external calendars, unshared recordings, other boards) is read.
 */
import {
  type CalendarEntry,
  calendarSourceSchema,
  type CalendarView,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { berlinInstant } from '../briefing/time.js';
import { loadProjectTaskBoard } from '../groups/projectTaskBoard.js';
import { activeProjectsSql } from '../meetings/meetingAccess.js';
import { listProjectMeetingsBetween } from '../meetings/meetingRepository.js';
import { listProjectDecidedPolls } from '../schedulePolls/pollRepository.js';

import {
  byStart,
  cardEntry,
  CARDS_TIMEOUT_MS,
  meetingEntry,
  pollEntry,
  SOURCE_TIMEOUT_MS,
  sourceAttempts,
} from './calendarView.js';
import { listEventEntries } from './events/eventRepository.js';

const log = createLogger('projectCalendar');

export async function isInProject(userId: string, groupId: string): Promise<boolean> {
  const rows = await getPostgresInstance().query(
    `SELECT 1 FROM (${activeProjectsSql('$1')}) mine WHERE mine.group_id = $2`,
    [userId, groupId]
  );
  return rows.length > 0;
}

async function cardEntries(
  userId: string,
  groupId: string,
  from: string,
  to: string
): Promise<CalendarEntry[]> {
  // All open cards: a limit would cut upcoming ones behind overdue ones.
  const { board, tasks } = await loadProjectTaskBoard(groupId, userId, Infinity);
  if (!board) return [];
  return tasks.flatMap(({ cardId, title, dueDate }) =>
    dueDate !== null && dueDate >= from && dueDate < to
      ? [cardEntry({ boardId: board.id, boardTitle: board.title, cardId, title, dueDate })]
      : []
  );
}

/**
 * `from` and `to` are days in Berlin, `to` is not part of the range. Null if the
 * person is not in the project; the system project has no calendar.
 */
export async function loadProjectCalendarView({
  userId,
  groupId,
  from,
  to,
  maxEvents,
}: {
  userId: string;
  groupId: string;
  from: string;
  to: string;
  /** Appointments at most; without it what a page shows. */
  maxEvents?: number;
}): Promise<CalendarView | null> {
  if (!(await isInProject(userId, groupId))) return null;

  const { attempt, failed } = sourceAttempts({ groupId }, log);

  const entries = await Promise.all([
    attempt('recording', ['recording'], SOURCE_TIMEOUT_MS, async () => {
      const meetings = await listProjectMeetingsBetween(
        groupId,
        berlinInstant(from, '00:00'),
        berlinInstant(to, '00:00')
      );
      return meetings.map(meetingEntry);
    }),
    attempt('poll', ['poll'], SOURCE_TIMEOUT_MS, async () =>
      (await listProjectDecidedPolls(groupId, from, to)).map(pollEntry)
    ),
    attempt('card', ['card'], CARDS_TIMEOUT_MS, () => cardEntries(userId, groupId, from, to)),
    attempt('event', ['event'], SOURCE_TIMEOUT_MS, async () => {
      const { entries: found, complete } = await listEventEntries(
        userId,
        from,
        to,
        groupId,
        maxEvents
      );
      if (!complete) failed.push('event');
      return found;
    }),
  ]);

  return {
    entries: entries.flatMap((found) => found ?? []).sort(byStart),
    unavailable: calendarSourceSchema.options.filter((source) => failed.includes(source)),
    connected: null,
    subscriptions: [],
  };
}
