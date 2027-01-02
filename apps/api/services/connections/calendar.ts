import { type CalendarProvider, type CalendarResponse } from '@gruenerator/contracts';
import axios, { type AxiosInstance } from 'axios';
import { z } from 'zod';

const googleCalendarUrl = 'https://www.googleapis.com/calendar/v3';
const outlookCalendarUrl = 'https://graph.microsoft.com/v1.0/me/calendarView';

const instant = z.iso.datetime({ offset: true });
const interval = z.object({ start: instant, end: instant });
const googleTime = z.union([z.object({ date: z.iso.date() }), z.object({ dateTime: instant })]);
const googleEvents = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        summary: z.string().optional(),
        transparency: z.string().optional(),
        start: googleTime,
        end: googleTime,
      })
    )
    .default([]),
  nextPageToken: z.string().optional(),
});
const googleBusy = z.object({
  calendars: z.record(
    z.string(),
    z.object({
      busy: z.array(interval),
      errors: z.array(z.unknown()).optional(),
    })
  ),
});

const graphTime = z.object({
  dateTime: z.union([z.iso.datetime({ local: true }), instant]),
  timeZone: z.literal('UTC'),
});
const outlookEvents = z.object({
  value: z.array(
    z.object({
      id: z.string(),
      subject: z.string().nullable(),
      start: graphTime,
      end: graphTime,
      isAllDay: z.boolean(),
      isCancelled: z.boolean(),
      showAs: z.string(),
    })
  ),
  '@odata.nextLink': z.string().optional(),
});

type Interval = CalendarResponse['free'][number];
/** `free`: the person shows as available during the appointment. */
export type CalendarEvent = CalendarResponse['events'][number] & { free?: boolean };
export type CalendarData = { events: CalendarEvent[]; free: Interval[] };

const iso = (value: string | number) => new Date(value).toISOString();
const graphIso = (value: string) =>
  iso(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`);

export function freeIntervals(start: string, end: string, busy: Interval[]): Interval[] {
  let cursor = Date.parse(start);
  const limit = Date.parse(end);
  const blocks = busy
    .map((block) => ({ start: Date.parse(block.start), end: Date.parse(block.end) }))
    .filter((block) => block.end > cursor && block.start < limit && block.start < block.end)
    .sort((a, b) => a.start - b.start);
  const free: Interval[] = [];
  for (const block of blocks) {
    if (block.start > cursor) free.push({ start: iso(cursor), end: iso(block.start) });
    cursor = Math.max(cursor, block.end);
  }
  if (cursor < limit) free.push({ start: iso(cursor), end: iso(limit) });
  return free;
}

async function googleBusyTimes(client: AxiosInstance, start: string, end: string) {
  const response = await client.post<unknown>(`${googleCalendarUrl}/freeBusy`, {
    timeMin: start,
    timeMax: end,
    items: [{ id: 'primary' }],
  });
  const [calendar] = Object.values(googleBusy.parse(response.data).calendars);
  if (!calendar || calendar.errors?.length) throw new Error('Google free/busy unavailable');
  return calendar.busy;
}

async function googleSchedule(
  token: string,
  start: string,
  end: string,
  eventsOnly: boolean
): Promise<CalendarData> {
  const client = axios.create({
    headers: { Authorization: `Bearer ${token}` },
    timeout: 10_000,
    maxRedirects: 0,
  });
  const busy = eventsOnly ? null : await googleBusyTimes(client, start, end);

  const events: CalendarEvent[] = [];
  let pageToken: string | null = null;
  for (let page = 0; page < 10; page++) {
    const response = await client.get<unknown>(`${googleCalendarUrl}/calendars/primary/events`, {
      params: {
        timeMin: start,
        timeMax: end,
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 250,
        fields: 'nextPageToken,items(id,summary,start,end,transparency)',
        ...(pageToken ? { pageToken } : {}),
      },
    });
    const parsed = googleEvents.parse(response.data);
    for (const event of parsed.items) {
      events.push({
        id: event.id,
        title: event.summary ?? '',
        start: 'date' in event.start ? event.start.date : iso(event.start.dateTime),
        end: 'date' in event.end ? event.end.date : iso(event.end.dateTime),
        allDay: 'date' in event.start,
        ...(event.transparency === 'transparent' && { free: true }),
      });
    }
    pageToken = parsed.nextPageToken ?? null;
    if (!pageToken) return { events, free: busy ? freeIntervals(start, end, busy) : [] };
  }
  throw new Error('Google calendar page limit reached');
}

async function outlookSchedule(token: string, start: string, end: string): Promise<CalendarData> {
  const client = axios.create({
    headers: { Authorization: `Bearer ${token}`, Prefer: 'outlook.timezone="UTC"' },
    timeout: 10_000,
    maxRedirects: 0,
  });
  const events: CalendarEvent[] = [];
  const busy: Interval[] = [];
  let url = outlookCalendarUrl;
  for (let page = 0; page < 10; page++) {
    const response = await client.get<unknown>(url, {
      params:
        page === 0
          ? {
              startDateTime: start,
              endDateTime: end,
              $select: 'id,subject,start,end,isAllDay,isCancelled,showAs',
              $top: 250,
            }
          : undefined,
    });
    const parsed = outlookEvents.parse(response.data);
    for (const event of parsed.value) {
      if (event.isCancelled) continue;
      const eventStart = graphIso(event.start.dateTime);
      const eventEnd = graphIso(event.end.dateTime);
      events.push({
        id: event.id,
        title: event.subject ?? '',
        start: eventStart,
        end: eventEnd,
        allDay: event.isAllDay,
        ...(event.showAs === 'free' && { free: true }),
      });
      if (event.showAs !== 'free') busy.push({ start: eventStart, end: eventEnd });
    }
    const next = parsed['@odata.nextLink'];
    if (!next) {
      events.sort((a, b) => a.start.localeCompare(b.start));
      return { events, free: freeIntervals(start, end, busy) };
    }
    const nextUrl = new URL(next);
    if (
      `${nextUrl.origin}${nextUrl.pathname}` !== outlookCalendarUrl ||
      nextUrl.username ||
      nextUrl.password
    ) {
      throw new Error('Unexpected Outlook calendar pagination URL');
    }
    url = nextUrl.href;
  }
  throw new Error('Outlook calendar page limit reached');
}

export function readCalendar(
  provider: CalendarProvider,
  token: string,
  start: string,
  end: string,
  /** For a view of the appointments: no availability is read, `free` stays empty. */
  { eventsOnly = false }: { eventsOnly?: boolean } = {}
) {
  return provider === 'google-calendar'
    ? googleSchedule(token, start, end, eventsOnly)
    : outlookSchedule(token, start, end);
}
