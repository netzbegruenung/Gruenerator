/**
 * The own calendars of a person. „Termine“ is no row; deleting a calendar keeps
 * its appointments there (ON DELETE SET NULL).
 */
import {
  CALENDAR_MAX_OWN,
  type OwnCalendar,
  type OwnCalendarCreate,
  type OwnCalendarUpdate,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { isRowId } from '../../trash/ownedRowTrash.js';

import { CalendarError } from './calendarError.js';

const notFound = () => new CalendarError(404, 'Kalender nicht gefunden.');

export function listCalendars(userId: string): Promise<OwnCalendar[]> {
  return getPostgresInstance().query<OwnCalendar>(
    'SELECT id, name, color FROM calendars WHERE user_id = $1 ORDER BY created_at, id',
    [userId]
  );
}

export async function createCalendar(
  userId: string,
  { name, color }: OwnCalendarCreate
): Promise<OwnCalendar> {
  const created = await getPostgresInstance().transaction(async (tx) => {
    // Without the lock two requests would both count 19.
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`calendars:${userId}`]);
    const { rows } = await tx.query<OwnCalendar>(
      `INSERT INTO calendars (user_id, name, color)
       SELECT $1, $2, $3
        WHERE (SELECT count(*) FROM calendars WHERE user_id = $1) < $4
       RETURNING id, name, color`,
      [userId, name, color, CALENDAR_MAX_OWN]
    );
    return rows[0] ?? null;
  });
  // Outside the transaction: a throw inside it is logged as a failed database write.
  if (!created) {
    throw new CalendarError(409, `Du kannst höchstens ${CALENDAR_MAX_OWN} Kalender anlegen.`);
  }
  return created;
}

export async function updateCalendar(
  userId: string,
  calendarId: string,
  { name, color }: OwnCalendarUpdate
): Promise<OwnCalendar> {
  if (!isRowId(calendarId)) throw notFound();
  const [row] = await getPostgresInstance().query<OwnCalendar>(
    `UPDATE calendars
        SET name = COALESCE($3, name), color = COALESCE($4, color), updated_at = now()
      WHERE id = $1 AND user_id = $2
      RETURNING id, name, color`,
    [calendarId, userId, name ?? null, color ?? null]
  );
  if (!row) throw notFound();
  return row;
}

export async function deleteCalendar(userId: string, calendarId: string): Promise<void> {
  if (!isRowId(calendarId)) throw notFound();
  const rows = await getPostgresInstance().query(
    'DELETE FROM calendars WHERE id = $1 AND user_id = $2 RETURNING id',
    [calendarId, userId]
  );
  if (rows.length === 0) throw notFound();
}
