/**
 * The calendar as a list, for the project widget and the app. Days and times are those of
 * Europe/Berlin, whatever the device is set to.
 */
import { type CalendarEntry } from '@gruenerator/contracts';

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
  const parts = Object.fromEntries(
    BERLIN.formatToParts(new Date(instant)).map(({ type, value }) => [type, value])
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** `YYYY-MM-DD` of the calendar, for the first day of a range. */
export const berlinDay = (date: Date): string => berlin(date).day;

/** Without what has ended; what is still running stays. */
export function upcomingEntries(entries: CalendarEntry[], now: Date): CalendarEntry[] {
  const today = berlin(now).day;
  return entries.filter(({ allDay, end }) =>
    // The end of an all-day entry is the first day after it.
    allDay ? end > today : Date.parse(end) > now.getTime()
  );
}

/** By day from `from` on; an entry of several days once, on the first day that is visible. */
export function agendaDays(
  entries: CalendarEntry[],
  from: string
): { day: string; entries: CalendarEntry[] }[] {
  const days = new Map<string, CalendarEntry[]>();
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

/** „18:00–20:00“ or „Ganztägig“. */
export function entryTimeLabel({ allDay, start, end }: CalendarEntry): string {
  return allDay ? 'Ganztägig' : `${berlin(start).time}–${berlin(end).time}`;
}
