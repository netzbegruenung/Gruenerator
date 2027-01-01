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
  'subscription',
]);
export type CalendarSource = z.infer<typeof calendarSourceSchema>;

const daysFrom = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/**
 * A page's year view: 54 weeks, a year with its first and last week filled up. One request,
 * because each one loads all open cards and parses every subscribed file again.
 */
export const CALENDAR_PAGE_MAX_DAYS = 378;

/** Calendar days in Europe/Berlin; `to` is the first day that is not part of the range. */
const rangeOfAtMost = (maxDays: number) =>
  z
    .object({ from: isoDaySchema, to: isoDaySchema })
    .refine(({ from, to }) => to > from, 'Das Ende muss nach dem Beginn liegen')
    .refine(({ from, to }) => daysFrom(from, to) <= maxDays, `Höchstens ${maxDays} Tage`);

/** What the chat and MCP tools read. */
export const calendarRangeSchema = rangeOfAtMost(CALENDAR_MAX_DAYS);
/** What a calendar page asks for. */
export const calendarPageRangeSchema = rangeOfAtMost(CALENDAR_PAGE_MAX_DAYS);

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
  /** The own or subscribed calendar the entry is in; null for every other source. */
  calendarId: z.string().nullable(),
  /** Whether the person may change or delete it here; true only for appointments. */
  editable: z.boolean(),
});
export type CalendarEntry = z.infer<typeof calendarEntrySchema>;

/** What a feed or a file can hold: only what lives in the Grünerator. */
export const calendarFeedSourceSchema = z.enum(['recording', 'poll', 'card', 'event']);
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

export const CALENDAR_SUBSCRIPTION_NAME_MAX = 80;
export const CALENDAR_LINK_MAX = 2048;

const calendarNameSchema = z
  .string()
  .trim()
  .min(1, 'Bitte gib einen Namen an')
  .max(CALENDAR_SUBSCRIPTION_NAME_MAX);

export const calendarSubscriptionCreateSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('link'),
    name: calendarNameSchema,
    url: z.string().max(CALENDAR_LINK_MAX),
  }),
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

/*
 * Own appointments and calendars: apps/api/services/calendar/events/.
 */
export const CALENDAR_MAX_OWN = 20;
export const CALENDAR_EVENT_MAX_DAYS = 366;
/** The name of an own calendar. */
export const CALENDAR_NAME_MAX = 60;
export const CALENDAR_EVENT_TITLE_MAX = 200;
export const CALENDAR_EVENT_LOCATION_MAX = 300;
export const CALENDAR_EVENT_DESCRIPTION_MAX = 5000;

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
  name: z.string().trim().min(1, 'Bitte gib einen Namen an').max(CALENDAR_NAME_MAX),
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

const eventTitleSchema = z
  .string()
  .trim()
  .min(1, 'Bitte gib einen Titel an')
  .max(CALENDAR_EVENT_TITLE_MAX);

/**
 * How long before its beginning a person is reminded of an appointment. An all-day one
 * reminds on the evening before, whatever the lead.
 */
export const calendarReminderSchema = z.enum(['10m', '30m', '1h', '1d']);
export type CalendarReminder = z.infer<typeof calendarReminderSchema>;
export const CALENDAR_DEFAULT_REMINDER: CalendarReminder = '30m';

/** Null: no reminder. */
export const calendarEventReminderSchema = z.object({
  reminder: calendarReminderSchema.nullable(),
});

/** What new own appointments start with. */
export const calendarSettingsSchema = z.object({
  defaultReminder: calendarReminderSchema.nullable(),
});
export type CalendarSettings = z.infer<typeof calendarSettingsSchema>;

export const calendarEventCreateSchema = z.object({
  title: eventTitleSchema,
  location: optionalText(CALENDAR_EVENT_LOCATION_MAX).default(null),
  description: optionalText(CALENDAR_EVENT_DESCRIPTION_MAX).default(null),
  place: calendarEventPlaceSchema,
  when: calendarEventWhenInputSchema,
  /** For oneself. Without it an own appointment takes the default, a project's none. */
  reminder: calendarReminderSchema.nullish(),
});
export type CalendarEventCreate = z.infer<typeof calendarEventCreateSchema>;

/** Only what is sent is changed. */
export const calendarEventUpdateSchema = z.object({
  title: eventTitleSchema.optional(),
  location: optionalText(CALENDAR_EVENT_LOCATION_MAX).optional(),
  description: optionalText(CALENDAR_EVENT_DESCRIPTION_MAX).optional(),
  place: calendarEventPlaceSchema.optional(),
  when: calendarEventWhenInputSchema.optional(),
  /** Only for oneself. */
  reminder: calendarReminderSchema.nullish(),
});
export type CalendarEventUpdate = z.infer<typeof calendarEventUpdateSchema>;

const eventBaseSchema = z.object({
  id: z.string(),
  title: z.string(),
  location: z.string().nullable(),
  description: z.string().nullable(),
  place: calendarEventPlaceSchema,
  canEdit: z.boolean(),
  /** The reminder of who asks. */
  reminder: calendarReminderSchema.nullable(),
});

export const calendarEventSchema = z.discriminatedUnion('allDay', [
  eventBaseSchema.extend({ allDay: z.literal(true), firstDay: z.string(), lastDay: z.string() }),
  /** Instants. */
  eventBaseSchema.extend({ allDay: z.literal(false), startsAt: z.string(), endsAt: z.string() }),
]);
export type CalendarEvent = z.infer<typeof calendarEventSchema>;
