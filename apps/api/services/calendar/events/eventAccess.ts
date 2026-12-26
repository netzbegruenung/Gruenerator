/**
 * The one answer to who may see, change and place an appointment.
 *
 * It is read by its author and, in a project, by the active members, as long as
 * the author is one of them: whoever leaves a project (or whose project is in the
 * Papierkorb) keeps the appointment to themselves. It is changed by its author
 * and by project admins; in an archived project by nobody.
 */
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import {
  ARCHIVED_PROJECT_READ_ONLY,
  assertCanShareToGroup,
  getPostgresAndCheckMembership,
  SHARE_ADMINS_ONLY_MESSAGE,
} from '../../groups/groupMembership.js';
import { activeProjectsSql } from '../../meetings/meetingAccess.js';
import { isRowId } from '../../trash/ownedRowTrash.js';

import { CalendarError } from './calendarError.js';

/** The project appointment `e` is in; null once its author is out of it. */
export const eventProjectSql = `(
  SELECT mine.group_id FROM (${activeProjectsSql('e.user_id')}) mine
   WHERE mine.group_id = e.group_id)`;

/**
 * Whether person `$n` may read appointment `e`, apart from the Papierkorb. The
 * first line alone decides nothing more; it lets the indexes on author and
 * project find the rows.
 */
export const readableEventsSql = (userParam: string) => `(
  (e.user_id = ${userParam} OR e.group_id = ANY(ARRAY(${activeProjectsSql(userParam)})))
  AND (e.user_id = ${userParam} OR ${eventProjectSql} IS NOT NULL))`;

export interface EventOwnership {
  user_id: string;
  /** As `eventProjectSql` gives it. */
  project_id: string | null;
}

export async function isActiveMember(userId: string, groupId: string): Promise<boolean> {
  const rows = await getPostgresInstance().query(
    `SELECT 1 FROM (${activeProjectsSql('$1')}) mine WHERE mine.group_id = $2`,
    [userId, groupId]
  );
  return rows.length > 0;
}

/** `canEdit` for appointments the person can read; asks once per project. */
export async function editRights(
  userId: string,
  events: readonly EventOwnership[]
): Promise<(event: EventOwnership) => boolean> {
  const ids = [...new Set(events.flatMap((e) => (e.project_id ? [e.project_id] : [])))];
  const projects = new Map(
    await Promise.all(
      ids.map(async (id) => {
        // An author outside the project has no project id here, so the person is a member.
        const { isAdmin, isArchived } = await getPostgresAndCheckMembership(id, userId);
        return [id, { isAdmin, isArchived }] as const;
      })
    )
  );
  return (event) => {
    const project = event.project_id ? projects.get(event.project_id) : null;
    if (project?.isArchived) return false;
    return event.user_id === userId || project?.isAdmin === true;
  };
}

export async function mayEditEvent(userId: string, eventId: string): Promise<boolean> {
  if (!isRowId(eventId)) return false;
  const [event] = await getPostgresInstance().query<EventOwnership>(
    `SELECT e.user_id, ${eventProjectSql} AS project_id
       FROM calendar_events e
      WHERE e.id = $1 AND e.deleted_at IS NULL AND ${readableEventsSql('$2')}`,
    [eventId, userId]
  );
  return event ? (await editRights(userId, [event]))(event) : false;
}

/**
 * For a trashed appointment: null if the person cannot read it, else its author
 * and whether the person may delete (and so restore) it.
 */
export async function trashedEventRights(
  userId: string,
  eventId: string
): Promise<{ authorId: string; mayDelete: boolean } | null> {
  if (!isRowId(eventId)) return null;
  const [event] = await getPostgresInstance().query<EventOwnership>(
    `SELECT e.user_id, ${eventProjectSql} AS project_id
       FROM calendar_events e
      WHERE e.id = $1 AND e.deleted_at IS NOT NULL AND ${readableEventsSql('$2')}`,
    [eventId, userId]
  );
  if (!event) return null;
  return { authorId: event.user_id, mayDelete: (await editRights(userId, [event]))(event) };
}

/** The person may put something into this project: a member, and it takes new content. */
export async function assertMayWriteToProject(userId: string, groupId: string): Promise<void> {
  // Also keeps out the system project; foreign and unknown ones answer alike.
  if (!(await isActiveMember(userId, groupId))) {
    throw new CalendarError(404, 'Projekt nicht gefunden.');
  }
  try {
    await assertCanShareToGroup(groupId, userId);
  } catch (error) {
    // Only the refusals; a database error must not reach the person.
    const refusal = [ARCHIVED_PROJECT_READ_ONLY, SHARE_ADMINS_ONLY_MESSAGE].find(
      (text) => text === (error as Error).message
    );
    if (!refusal) throw error;
    throw new CalendarError(403, refusal);
  }
}

export async function assertOwnCalendar(userId: string, calendarId: string): Promise<void> {
  const rows = isRowId(calendarId)
    ? await getPostgresInstance().query('SELECT 1 FROM calendars WHERE id = $1 AND user_id = $2', [
        calendarId,
        userId,
      ])
    : [];
  if (rows.length === 0) throw new CalendarError(404, 'Kalender nicht gefunden.');
}
