/**
 * The month grid of the calendar. Days are `YYYY-MM-DD` in Europe/Berlin, months `YYYY-MM`.
 */
import { type CalendarEntry } from '@gruenerator/contracts';
import { addDays, berlinDay } from '@gruenerator/shared/utils';

export const monthOf = (day: string): string => day.slice(0, 7);

export function shiftMonth(month: string, by: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The weeks of a month, Monday first, filled up with the days around it. */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const next = `${shiftMonth(month, 1)}-01`;
  const weeks: string[][] = [];
  for (
    let monday = addDays(first, -((new Date(first).getUTCDay() + 6) % 7));
    monday < next;
    monday = addDays(monday, 7)
  ) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
  }
  return weeks;
}

/** The first day after these, as a range of the API ends. */
export const spanEnd = (days: string[]): string => addDays(days.at(-1) ?? '', 1);

const firstDay = ({ allDay, start }: CalendarEntry): string =>
  allDay ? start : berlinDay(new Date(start));

// Until midnight is not into the next day.
const lastDay = ({ allDay, start, end }: CalendarEntry): string =>
  allDay ? addDays(end, -1) : berlinDay(new Date(Math.max(Date.parse(end) - 1, Date.parse(start))));

export const coversDay = (entry: CalendarEntry, day: string): boolean =>
  firstDay(entry) <= day && day <= lastDay(entry);

/** Not over before this day; also what only starts later. */
export const lastsUntil = (entry: CalendarEntry, day: string): boolean => lastDay(entry) >= day;

/** As the server sorts: by day, the all-day entries of one first. */
const byStart = (a: CalendarEntry, b: CalendarEntry): number =>
  firstDay(a).localeCompare(firstDay(b)) ||
  Number(b.allDay) - Number(a.allDay) ||
  Date.parse(a.start) - Date.parse(b.start);

/** Two answers that overlap, each entry once. */
export function mergeEntries(a: CalendarEntry[], b: CalendarEntry[]): CalendarEntry[] {
  return [...new Map([...a, ...b].map((entry) => [entry.id, entry])).values()].sort(byStart);
}
