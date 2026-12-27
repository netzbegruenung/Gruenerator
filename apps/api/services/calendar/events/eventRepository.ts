/**
 * Own appointments. Who may do what is answered by `eventAccess.ts`; titles,
 * places and notes never reach a log.
 */
import {
  CALENDAR_EVENT_MAX_DAYS,
  type CalendarEntry,
  type CalendarEvent,
  type CalendarEventCreate,
  type CalendarEventPlace,
  type CalendarEventUpdate,
  type CalendarEventWhenInput,
  type CalendarReminder,
} from '@gruenerator/contracts';
import { appointmentPath, buildGroupSlug } from '@gruenerator/shared/utils';

import { type CalendarEventRow } from '../../../database/schema/calendarEvents.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { berlinClock, berlinInstant, daysBetween, shiftDay } from '../../briefing/time.js';
import { isRowId } from '../../trash/ownedRowTrash.js';

import { CalendarError } from './calendarError.js';
import {
  assertMayWriteToProject,
  assertOwnCalendar,
  editRights,
  type EventOwnership,
  eventProjectSql,
  isActiveMember,
  readableEventsSql,
} from './eventAccess.js';
import { type KnownEvent, noteProjectChange } from './eventNotices.js';
import { defaultReminder, readReminder, writeReminder } from './reminderRepository.js';

/** The most one request returns. */
export const CALENDAR_MAX_EVENTS = 500;

export const CALENDAR_EVENT_TRASH = { table: 'calendar_events', columns: 'id, title' };

type Row = Pick<
  CalendarEventRow,
  | 'id'
  | 'user_id'
  | 'calendar_id'
  | 'title'
  | 'location'
  | 'description'
  | 'starts_at'
  | 'ends_at'
  | 'first_day'
  | 'last_day'
> &
  EventOwnership & {
    /** As stored; `project_id` is null once the author is out of the project. */
    group_id: string | null;
    group_name: string | null;
    slug_suffix: string | null;
  };

// Days as text: pg would turn a DATE into an instant of the server's zone.
const SELECT = `
  SELECT e.id, e.user_id, e.group_id, e.calendar_id, e.title, e.location, e.description,
         e.starts_at, e.ends_at, e.first_day::text AS first_day, e.last_day::text AS last_day,
         g.id AS project_id, g.name AS group_name, g.slug_suffix
    FROM calendar_events e
    LEFT JOIN groups g ON g.id = ${eventProjectSql} AND g.deleted_at IS NULL
   WHERE e.deleted_at IS NULL`;

const notFound = () => new CalendarError(404, 'Termin nicht gefunden.');
const forbidden = () =>
  new CalendarError(403, 'Du darfst diesen Termin nicht ändern oder löschen.');

async function readRow(userId: string, eventId: string): Promise<Row> {
  if (!isRowId(eventId)) throw notFound();
  const [row] = await getPostgresInstance().query<Row>(
    `${SELECT} AND e.id = $1 AND ${readableEventsSql('$2')}`,
    [eventId, userId]
  );
  if (!row) throw notFound();
  return row;
}

async function editableRow(userId: string, eventId: string): Promise<Row> {
  const row = await readRow(userId, eventId);
  if (!(await editRights(userId, [row]))(row)) throw forbidden();
  return row;
}

const placeOf = (row: Row): CalendarEventPlace =>
  row.project_id
    ? { kind: 'project', groupId: row.project_id }
    : { kind: 'own', calendarId: row.calendar_id };

export async function getEvent(userId: string, eventId: string): Promise<CalendarEvent> {
  const row = await readRow(userId, eventId);
  const [mayEdit, reminder] = await Promise.all([
    editRights(userId, [row]),
    readReminder(userId, row.id),
  ]);
  const base = {
    id: row.id,
    title: row.title,
    location: row.location,
    description: row.description,
    place: placeOf(row),
    canEdit: mayEdit(row),
    reminder,
  };
  return row.first_day !== null
    ? { ...base, allDay: true, firstDay: row.first_day, lastDay: row.last_day! }
    : {
        ...base,
        allDay: false,
        startsAt: row.starts_at!.toISOString(),
        endsAt: row.ends_at!.toISOString(),
      };
}

/** The columns of a time, checked. */
function timeColumns(when: CalendarEventWhenInput) {
  const tooLong = () =>
    new CalendarError(400, `Ein Termin kann höchstens ${CALENDAR_EVENT_MAX_DAYS} Tage lang sein.`);
  const backwards = () => new CalendarError(400, 'Das Ende liegt vor dem Beginn.');
  if (when.allDay) {
    const length = daysBetween(when.firstDay, when.lastDay);
    if (length < 0) throw backwards();
    if (length >= CALENDAR_EVENT_MAX_DAYS) throw tooLong();
    return { starts_at: null, ends_at: null, first_day: when.firstDay, last_day: when.lastDay };
  }
  const instant = (value: string) => berlinInstant(value.slice(0, 10), value.slice(11));
  const wallMs = Date.parse(`${when.endsAt}Z`) - Date.parse(`${when.startsAt}Z`);
  if (wallMs < 0) throw backwards();
  const starts_at = instant(when.startsAt);
  // A beginning in the skipped hour is read an hour later. Should that pass the
  // end, the end moves with it.
  const skipped = berlinClock(starts_at) !== when.startsAt.slice(11);
  const typed = instant(when.endsAt);
  const ends_at = skipped && typed < starts_at ? new Date(starts_at.getTime() + wallMs) : typed;
  if (ends_at < starts_at) throw backwards();
  if (ends_at.getTime() - starts_at.getTime() > CALENDAR_EVENT_MAX_DAYS * 86_400_000) {
    throw tooLong();
  }
  return { starts_at, ends_at, first_day: null, last_day: null };
}

const placeColumns = (place: CalendarEventPlace) => ({
  group_id: place.kind === 'project' ? place.groupId : null,
  calendar_id: place.kind === 'own' ? place.calendarId : null,
});

/**
 * Everything `createEvent` refuses, without writing; gives the time columns.
 * Also for who asks before writing.
 */
export async function checkEventCreate(userId: string, { place, when }: CalendarEventCreate) {
  if (place.kind === 'project') await assertMayWriteToProject(userId, place.groupId);
  else if (place.calendarId) await assertOwnCalendar(userId, place.calendarId);
  return timeColumns(when);
}

export async function createEvent(
  userId: string,
  input: CalendarEventCreate
): Promise<CalendarEvent> {
  const time = await checkEventCreate(userId, input);
  const { place } = input;
  const reminder =
    input.reminder !== undefined
      ? input.reminder
      : place.kind === 'own'
        ? await defaultReminder(userId)
        : null;

  const columns = {
    user_id: userId,
    title: input.title,
    location: input.location,
    description: input.description,
    ...placeColumns(place),
    ...time,
  };
  const names = Object.keys(columns);
  const [row] = await unlessCalendarGone(
    getPostgresInstance().query<{ id: string }>(
      `WITH event AS (
         INSERT INTO calendar_events (${names.join(', ')})
         VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')})
         RETURNING id, user_id
       ), reminder AS (
         INSERT INTO calendar_event_reminders (event_id, user_id, lead)
         SELECT id, user_id, $${names.length + 1}::text FROM event
          WHERE $${names.length + 1}::text IS NOT NULL
       )
       SELECT id FROM event`,
      [...Object.values(columns), reminder]
    )
  );
  await noteProjectChange(userId, row.id, null, columns.group_id);
  return getEvent(userId, row.id);
}

/** The calendar was deleted after it was checked. */
async function unlessCalendarGone<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (!(error as Error).message.includes('calendar_events_calendar_id_fkey')) throw error;
    throw new CalendarError(404, 'Kalender nicht gefunden.');
  }
}

/**
 * Writes only while the appointment is still where it was checked and the person
 * still reads it: else they might change what has become private meanwhile.
 */
async function writeRow(
  userId: string,
  row: Row,
  columns: ReadonlyArray<readonly [string, unknown]>
): Promise<void> {
  const set = columns.map(([name], i) => `${name} = $${i + 4}`);
  const written = await unlessCalendarGone(
    getPostgresInstance().query(
      `UPDATE calendar_events e
          SET ${[...set, 'updated_at = now()'].join(', ')}
        WHERE e.id = $1 AND e.deleted_at IS NULL AND e.group_id IS NOT DISTINCT FROM $2
          AND ${readableEventsSql('$3')}
        RETURNING e.id`,
      [row.id, row.group_id, userId, ...columns.map(([, value]) => value)]
    )
  );
  if (written.length > 0) return;
  await readRow(userId, row.id);
  throw new CalendarError(409, 'Der Termin wurde inzwischen verschoben. Bitte versuch es erneut.');
}

/** Who may move it where: origin is checked by `editableRow`, the target here. */
async function assertMayMove(userId: string, row: Row, place: CalendarEventPlace) {
  const isAuthor = row.user_id === userId;
  if (place.kind === 'own') {
    // An own calendar is the author's; nobody else pulls an appointment into theirs.
    if (!isAuthor) throw forbidden();
    if (place.calendarId) await assertOwnCalendar(userId, place.calendarId);
    return;
  }
  if (place.groupId === row.project_id) return;
  await assertMayWriteToProject(userId, place.groupId);
  if (!isAuthor && !(await isActiveMember(row.user_id, place.groupId))) {
    throw new CalendarError(403, 'Wer den Termin angelegt hat, ist nicht in diesem Projekt.');
  }
}

/** Everything `updateEvent` refuses, without writing. */
export async function checkEventUpdate(
  userId: string,
  eventId: string,
  patch: CalendarEventUpdate
) {
  const row = await editableRow(userId, eventId);
  if (patch.place) await assertMayMove(userId, row, patch.place);
  return { row, time: patch.when ? timeColumns(patch.when) : {} };
}

export async function updateEvent(
  userId: string,
  eventId: string,
  patch: CalendarEventUpdate
): Promise<CalendarEvent> {
  const { row, time } = await checkEventUpdate(userId, eventId, patch);

  const columns = Object.entries({
    title: patch.title,
    location: patch.location,
    description: patch.description,
    ...(patch.place ? placeColumns(patch.place) : {}),
    ...time,
  }).filter(([, value]) => value !== undefined);

  if (columns.length > 0) {
    await writeRow(userId, row, columns);
    const project = patch.place ? placeColumns(patch.place).group_id : row.project_id;
    await noteProjectChange(userId, eventId, knownInProject(row), project);
  }
  if (patch.reminder !== undefined) await writeReminder(userId, eventId, patch.reminder);
  return getEvent(userId, eventId);
}

export async function removeEvent(userId: string, eventId: string): Promise<void> {
  const row = await editableRow(userId, eventId);
  await writeRow(userId, row, [['deleted_at', new Date()]]);
  await noteProjectChange(userId, eventId, knownInProject(row), null);
}

/** After it came back from the Papierkorb. */
export async function noteRestored(userId: string, eventId: string): Promise<void> {
  const { project_id } = await readRow(userId, eventId);
  await noteProjectChange(userId, eventId, null, project_id);
}

/** Being reminded needs the right to read, not to change. */
export async function setEventReminder(
  userId: string,
  eventId: string,
  reminder: CalendarReminder | null
): Promise<CalendarEvent> {
  const event = await getEvent(userId, eventId);
  await writeReminder(userId, event.id, reminder);
  return { ...event, reminder };
}

const knownInProject = (row: Row) =>
  row.project_id ? { groupId: row.project_id, event: knownOf(row) } : null;

function knownOf(row: Row): KnownEvent {
  const { title, allDay, start, end } = entryOf(row, false);
  return { title, allDay, start, end, location: row.location };
}

/** For what the server sends by itself: no rights are checked, who gets it was decided before. */
export async function readForNotice(
  eventIds: readonly string[]
): Promise<Map<string, { event: KnownEvent; groupId: string | null; path: string | null }>> {
  const rows = await getPostgresInstance().query<Row>(`${SELECT} AND e.id = ANY($1::uuid[])`, [
    eventIds,
  ]);
  return new Map(
    rows.map((row) => [
      row.id,
      { event: knownOf(row), groupId: row.project_id, path: entryOf(row, false).path },
    ])
  );
}

function entryOf(row: Row, editable: boolean): CalendarEntry {
  const project =
    row.project_id && row.slug_suffix
      ? buildGroupSlug(row.group_name ?? '', row.slug_suffix)
      : row.project_id;
  return {
    id: `event:${row.id}`,
    source: 'event',
    title: row.title,
    ...(row.first_day !== null
      ? { allDay: true, start: row.first_day, end: shiftDay(row.last_day!, 1) }
      : { allDay: false, start: row.starts_at!.toISOString(), end: row.ends_at!.toISOString() }),
    path: appointmentPath(project, row.id),
    calendarId: row.project_id ? null : row.calendar_id,
    editable,
  };
}

/**
 * Appointments reaching into the days `from` to `to` (exclusive): with `groupId`
 * those of one project, else everything the person can read. Not `complete` when
 * there are more than one request returns; the own ones are kept first.
 */
export async function listEventEntries(
  userId: string,
  from: string,
  to: string,
  groupId: string | null,
  max: number = CALENDAR_MAX_EVENTS
): Promise<{ entries: CalendarEntry[]; complete: boolean }> {
  const params: unknown[] = [
    userId,
    berlinInstant(from, '00:00'),
    berlinInstant(to, '00:00'),
    from,
    to,
  ];
  if (groupId) params.push(groupId);
  const rows = await getPostgresInstance().query<Row>(
    `${SELECT}
      AND ${readableEventsSql('$1')}
        AND ((e.starts_at < $3 AND (e.ends_at > $2 OR e.starts_at >= $2))
          OR (e.first_day < $5::date AND e.last_day >= $4::date))
        ${groupId ? `AND e.group_id = $6 AND g.id = $6` : ''}
      ORDER BY (e.user_id = $1) DESC, COALESCE(e.starts_at, e.first_day::timestamptz), e.id
      LIMIT ${max + 1}`,
    params
  );
  const complete = rows.length <= max;
  rows.length = Math.min(rows.length, max);
  const mayEdit = await editRights(userId, rows);
  return { entries: rows.map((row) => entryOf(row, mayEdit(row))), complete };
}

/**
 * What the calendar file says beyond the entry, by entry id. An appointment the
 * person can no longer read is missing.
 */
export async function readEventDetails(
  userId: string,
  entryIds: readonly string[]
): Promise<Map<string, { location: string | null; description: string | null; modified: string }>> {
  if (entryIds.length === 0) return new Map();
  const rows = await getPostgresInstance().query<
    Pick<CalendarEventRow, 'id' | 'location' | 'description' | 'updated_at'>
  >(
    `SELECT e.id, e.location, e.description, e.updated_at
       FROM calendar_events e
      WHERE e.deleted_at IS NULL AND e.id = ANY($2) AND ${readableEventsSql('$1')}`,
    [userId, entryIds.map((id) => id.slice('event:'.length))]
  );
  return new Map(
    rows.map((row) => [
      `event:${row.id}`,
      {
        location: row.location,
        description: row.description,
        modified: row.updated_at.toISOString(),
      },
    ])
  );
}
