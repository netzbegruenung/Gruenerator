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
  'subscription',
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
  /** The subscribed calendar an entry comes from; null for every other source. */
  calendarId: z.string().nullable(),
});
export type CalendarEntry = z.infer<typeof calendarEntrySchema>;

/** What a feed or a file can hold: only what lives in the Grünerator. */
export const calendarFeedSourceSchema = z.enum(['recording', 'poll', 'card']);
export type CalendarFeedSource = z.infer<typeof calendarFeedSourceSchema>;

/** `mine` is „Mein Kalender“, anything else a project's slug or uuid. */
export const calendarRefSchema = z.string().min(1).max(200);

const feedSourcesSchema = z
  .array(calendarFeedSourceSchema)
  .min(1, 'Wähle mindestens eine Art aus')
  .max(calendarFeedSourceSchema.options.length);

export const calendarFeedSchema = z.object({
  /** The secret link; whoever has it sees the entries. */
  url: z.string(),
  sources: z.array(calendarFeedSourceSchema),
});
export type CalendarFeed = z.infer<typeof calendarFeedSchema>;

export const calendarFeedQuerySchema = z.object({ calendar: calendarRefSchema });
export const calendarFeedCreateSchema = z.object({
  calendar: calendarRefSchema,
  sources: feedSourcesSchema,
});
export const calendarFileQuerySchema = z.object({
  calendar: calendarRefSchema,
  /** Comma separated; without it the file holds no recordings, like the feed. */
  sources: z
    .string()
    .transform((value) => value.split(','))
    .pipe(feedSourcesSchema)
    .optional(),
});

export const CALENDAR_MAX_SUBSCRIPTIONS = 20;
export const CALENDAR_MAX_FILE_BYTES = 2 * 1024 * 1024;

export const calendarSubscriptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** A link stays up to date, a file stays as it was. */
  kind: z.enum(['link', 'file']),
  /** Anything but `ok` is never to be read as „nothing there“. */
  status: z.enum(['ok', 'unavailable', 'incomplete']),
});
export type CalendarSubscription = z.infer<typeof calendarSubscriptionSchema>;

const calendarNameSchema = z.string().trim().min(1, 'Bitte gib einen Namen an').max(80);

export const calendarSubscriptionCreateSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('link'), name: calendarNameSchema, url: z.string().max(2048) }),
  z.object({
    kind: z.literal('file'),
    name: calendarNameSchema,
    content: z.string().max(CALENDAR_MAX_FILE_BYTES, 'Die Datei ist größer als 2 MB'),
  }),
]);
export type CalendarSubscriptionCreate = z.infer<typeof calendarSubscriptionCreateSchema>;

export const calendarSubscriptionRenameSchema = z.object({ name: calendarNameSchema });

export const calendarErrorSchema = z.object({ error: z.string() });

export const calendarViewSchema = z.object({
  entries: z.array(calendarEntrySchema),
  /** Sources that are missing or incomplete. Never to be read as „nothing there“. */
  unavailable: z.array(calendarSourceSchema),
  /** Connected external calendars; null if not asked or not known. */
  connected: z.array(calendarProviderSchema).nullable(),
  /** The subscribed calendars; empty if external ones were not asked for. */
  subscriptions: z.array(calendarSubscriptionSchema),
});
export type CalendarView = z.infer<typeof calendarViewSchema>;
