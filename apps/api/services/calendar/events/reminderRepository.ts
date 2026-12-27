/** What a person wants to be reminded of, and what new appointments start with. */
import {
  CALENDAR_DEFAULT_REMINDER,
  type CalendarReminder,
  calendarSettingsSchema,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';

export async function readReminder(
  userId: string,
  eventId: string
): Promise<CalendarReminder | null> {
  const [row] = await getPostgresInstance().query<{ lead: CalendarReminder }>(
    'SELECT lead FROM calendar_event_reminders WHERE event_id = $1 AND user_id = $2',
    [eventId, userId]
  );
  return row?.lead ?? null;
}

/** For an appointment the person was checked to read. */
export async function writeReminder(
  userId: string,
  eventId: string,
  lead: CalendarReminder | null
): Promise<void> {
  if (lead === null) {
    await getPostgresInstance().query(
      'DELETE FROM calendar_event_reminders WHERE event_id = $1 AND user_id = $2',
      [eventId, userId]
    );
    return;
  }
  await getPostgresInstance().query(
    `INSERT INTO calendar_event_reminders (event_id, user_id, lead) VALUES ($1, $2, $3)
     ON CONFLICT (event_id, user_id)
     DO UPDATE SET lead = EXCLUDED.lead, set_at = now(), sent_for = NULL`,
    [eventId, userId, lead]
  );
}

/** `profiles.user_defaults.calendar`; who never chose gets the usual one. */
export async function defaultReminder(userId: string): Promise<CalendarReminder | null> {
  const [row] = await getPostgresInstance().query<{ calendar: unknown }>(
    `SELECT user_defaults -> 'calendar' AS calendar FROM profiles WHERE id = $1`,
    [userId]
  );
  const stored = calendarSettingsSchema.safeParse(row?.calendar);
  return stored.success ? stored.data.defaultReminder : CALENDAR_DEFAULT_REMINDER;
}

export async function setDefaultReminder(
  userId: string,
  lead: CalendarReminder | null
): Promise<void> {
  await getPostgresInstance().query(
    `UPDATE profiles
        SET user_defaults = COALESCE(user_defaults, '{}'::jsonb)
              || jsonb_build_object('calendar', jsonb_build_object('defaultReminder', $2::text))
      WHERE id = $1`,
    [userId, lead]
  );
}
