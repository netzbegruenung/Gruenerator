/**
 * The calendar as a list, for the project widget and the app. Days and times are those of
 * Europe/Berlin, whatever the device is set to.
 */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarEntry, type CalendarSource } from '@gruenerator/contracts';

/** What one entry of a source is, and what is said when the source is missing (web and app). */
export const CALENDAR_SOURCE_TEXT: Record<CalendarSource, { name: string; unavailable: string }> = {
  recording: {
    name: 'Aufnahme',
    unavailable: 'Aufnahmen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  poll: {
    name: SCHEDULE_POLL_COPY.name,
    unavailable: `${SCHEDULE_POLL_COPY.plural} sind gerade nicht lesbar. Sie fehlen hier.`,
  },
  card: {
    name: 'Aufgabe',
    unavailable: 'Aufgaben sind gerade nicht vollständig lesbar. Einige fehlen vielleicht.',
  },
  event: {
    name: 'Termin',
    unavailable: 'Nicht alle Termine konnten geladen werden. Einige fehlen vielleicht.',
  },
  'google-calendar': {
    name: 'Google Kalender',
    unavailable: 'Google Kalender ist gerade nicht lesbar. Termine von dort fehlen.',
  },
  'microsoft-calendar': {
    name: 'Outlook',
    unavailable: 'Outlook ist gerade nicht lesbar. Termine von dort fehlen.',
  },
  subscription: {
    name: 'Abonnierter Kalender',
    unavailable:
      'Ein abonnierter Kalender ist gerade nicht vollständig lesbar. Einige Termine fehlen vielleicht.',
  },
};

const BERLIN = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function berlin(instant: string | Date): { day: string; time: string } {
  const parts = BERLIN.formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((found) => found.type === type)?.value ?? '';
  return {
    day: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
}

/** `YYYY-MM-DD` of the calendar, for the first day of a range. */
export const berlinDay = (date: Date): string => berlin(date).day;

/** The day `days` after a `YYYY-MM-DD` day. */
export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/** Without what has ended; what is still running stays. */
export function upcomingEntries(entries: CalendarEntry[], now: Date): CalendarEntry[] {
  const today = berlin(now).day;
  return entries.filter(({ allDay, end }) =>
    // The end of an all-day entry is the first day after it.
    allDay ? end > today : Date.parse(end) > now.getTime()
  );
}

/** By day from `from` on; an entry of several days once, on the first day that is visible. */
export function agendaDays<T extends CalendarEntry>(
  entries: T[],
  from: string
): { day: string; entries: T[] }[] {
  const days = new Map<string, T[]>();
  for (const entry of entries) {
    const start = entry.allDay ? entry.start : berlin(entry.start).day;
    const day = start > from ? start : from;
    const list = days.get(day);
    if (list) list.push(entry);
    else days.set(day, [entry]);
  }
  return [...days]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, list]) => ({ day, entries: list }));
}

/** `YYYY-MM-DD` as „12.1.“ */
const shortDay = (day: string) => `${Number(day.slice(8, 10))}.${Number(day.slice(5, 7))}.`;

/**
 * „18:00–20:00“ or „Ganztägig“; over several days they follow: „18:00–10:00 (12.1.–14.1.)“.
 * The first clock time stays in front, the app shows only that.
 */
export function entryTimeLabel({ allDay, start, end }: CalendarEntry): string {
  if (allDay) return 'Ganztägig';
  const from = berlin(start);
  const to = berlin(end);
  const times = `${from.time}–${to.time}`;
  // Until midnight is not into the next day.
  const lastDay = berlin(new Date(Math.max(Date.parse(end) - 1, Date.parse(start)))).day;
  return lastDay === from.day ? times : `${times} (${shortDay(from.day)}–${shortDay(to.day)})`;
}
