/**
 * The calendar of the „Termine“ area: apps/api/services/calendar/calendarView.ts.
 */
import { z } from 'zod';

import { calendarProviderSchema } from './connections.js';
import { isoDaySchema } from './schedulePolls.js';

export const CALENDAR_MAX_DAYS = 42;

export const calendarSourceSchema = z.enum([
  'recording',
  'poll',
  'card',
  'google-calendar',
  'microsoft-calendar',
]);
export type CalendarSource = z.infer<typeof calendarSourceSchema>;

const daysFrom = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** Calendar days in Europe/Berlin; `to` is the first day that is not part of the range. */
export const calendarRangeSchema = z
  .object({ from: isoDaySchema, to: isoDaySchema })
  .refine(({ from, to }) => to > from, 'Das Ende muss nach dem Beginn liegen')
  .refine(
    ({ from, to }) => daysFrom(from, to) <= CALENDAR_MAX_DAYS,
    `Höchstens ${CALENDAR_MAX_DAYS} Tage`
  );

export const calendarEntrySchema = z.object({
  /** `<source>:<id at the source>` */
  id: z.string(),
  source: calendarSourceSchema,
  title: z.string(),
  allDay: z.boolean(),
  /** An instant, for all-day entries a day (`YYYY-MM-DD`). */
  start: z.string(),
  /** Exclusive, in the same form as `start`. */
  end: z.string(),
  /** Where the app opens it; null for external calendars. */
  path: z.string().nullable(),
});
export type CalendarEntry = z.infer<typeof calendarEntrySchema>;

export const calendarErrorSchema = z.object({ error: z.string() });

export const calendarViewSchema = z.object({
  entries: z.array(calendarEntrySchema),
  /** Sources that are missing or incomplete. Never to be read as „nothing there“. */
  unavailable: z.array(calendarSourceSchema),
  /** Connected external calendars; null if not asked or not known. */
  connected: z.array(calendarProviderSchema).nullable(),
});
export type CalendarView = z.infer<typeof calendarViewSchema>;
