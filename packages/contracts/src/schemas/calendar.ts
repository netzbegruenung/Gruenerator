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
  'event',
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
  /** The calendar the entry is in; null outside own calendars. */
  calendarId: z.string().nullable(),
  /** Whether the person may change or delete it here; true only for appointments. */
  editable: z.boolean(),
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

/*
 * Own appointments and calendars: apps/api/services/calendar/events/.
 */
export const CALENDAR_MAX_OWN = 20;
export const CALENDAR_EVENT_MAX_DAYS = 366;

export const calendarColorSchema = z.enum([
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
]);
export type CalendarColor = z.infer<typeof calendarColorSchema>;

export const ownCalendarSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: calendarColorSchema,
});
export type OwnCalendar = z.infer<typeof ownCalendarSchema>;

export const ownCalendarCreateSchema = z.object({
  name: z.string().trim().min(1, 'Bitte gib einen Namen an').max(60),
  color: calendarColorSchema,
});
export type OwnCalendarCreate = z.infer<typeof ownCalendarCreateSchema>;
export const ownCalendarUpdateSchema = ownCalendarCreateSchema.partial();
export type OwnCalendarUpdate = z.infer<typeof ownCalendarUpdateSchema>;

/** „Termine“ is `own` without a calendar. */
export const calendarEventPlaceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('own'), calendarId: z.string().uuid().nullable() }),
  z.object({ kind: z.literal('project'), groupId: z.string().uuid() }),
]);
export type CalendarEventPlace = z.infer<typeof calendarEventPlaceSchema>;

/** Wall time in Europe/Berlin, `YYYY-MM-DDTHH:mm`; the server turns it into an instant. */
const berlinTimeSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, 'Ungültige Uhrzeit')
  .refine((value) => isoDaySchema.safeParse(value.slice(0, 10)).success, 'Ungültiges Datum');

/** When an appointment is, as a request sends it; the end is checked on the server. */
export const calendarEventWhenInputSchema = z.discriminatedUnion('allDay', [
  z.object({ allDay: z.literal(true), firstDay: isoDaySchema, lastDay: isoDaySchema }),
  z.object({ allDay: z.literal(false), startsAt: berlinTimeSchema, endsAt: berlinTimeSchema }),
]);
export type CalendarEventWhenInput = z.infer<typeof calendarEventWhenInputSchema>;

/** Empty text is no text. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

const eventTitleSchema = z.string().trim().min(1, 'Bitte gib einen Titel an').max(200);

export const calendarEventCreateSchema = z.object({
  title: eventTitleSchema,
  location: optionalText(300).default(null),
  description: optionalText(5000).default(null),
  place: calendarEventPlaceSchema,
  when: calendarEventWhenInputSchema,
});
export type CalendarEventCreate = z.infer<typeof calendarEventCreateSchema>;

/** Only what is sent is changed. */
export const calendarEventUpdateSchema = z.object({
  title: eventTitleSchema.optional(),
  location: optionalText(300).optional(),
  description: optionalText(5000).optional(),
  place: calendarEventPlaceSchema.optional(),
  when: calendarEventWhenInputSchema.optional(),
});
export type CalendarEventUpdate = z.infer<typeof calendarEventUpdateSchema>;

const eventBaseSchema = z.object({
  id: z.string(),
  title: z.string(),
  location: z.string().nullable(),
  description: z.string().nullable(),
  place: calendarEventPlaceSchema,
  canEdit: z.boolean(),
});

export const calendarEventSchema = z.discriminatedUnion('allDay', [
  eventBaseSchema.extend({ allDay: z.literal(true), firstDay: z.string(), lastDay: z.string() }),
  /** Instants. */
  eventBaseSchema.extend({ allDay: z.literal(false), startsAt: z.string(), endsAt: z.string() }),
]);
export type CalendarEvent = z.infer<typeof calendarEventSchema>;
