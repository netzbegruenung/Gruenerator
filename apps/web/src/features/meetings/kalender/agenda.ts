import { type EventApi } from '@fullcalendar/react';
import { addDays } from '@gruenerator/shared/utils';

const startDay = (event: EventApi) => event.startStr.slice(0, 10);

/** The last day an entry covers; FullCalendar's end is the first moment after it. */
function lastDay(event: EventApi): string {
  const { endStr } = event;
  if (!endStr) return startDay(event);
  const day = endStr.slice(0, 10);
  const isUpToMidnight = event.allDay || endStr.slice(11, 16) === '00:00';
  const last = isUpToMidnight ? addDays(day, -1) : day;
  return last < startDay(event) ? startDay(event) : last;
}

/** The entries of every day from `from` to before `to`, day-long ones first. */
export function entriesByDay(events: EventApi[], from: string, to: string) {
  const days = new Map<string, EventApi[]>();
  const sorted = [...events].sort(
    (a, b) =>
      Number(b.allDay) - Number(a.allDay) ||
      a.startStr.localeCompare(b.startStr) ||
      a.title.localeCompare(b.title)
  );
  for (const event of sorted) {
    const last = lastDay(event);
    for (let day = startDay(event); day <= last && day < to; day = addDays(day, 1)) {
      if (day < from) continue;
      days.set(day, [...(days.get(day) ?? []), event]);
    }
  }
  return new Map([...days].sort(([a], [b]) => a.localeCompare(b)));
}

/** A day as the browser's UTC date, to format it without a time zone getting in the way. */
const formatter = (locale: string, options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
  return (day: string) => format.format(new Date(day));
};

export const dayFormats = (locale: string) => ({
  weekday: formatter(locale, { weekday: 'short' }),
  day: formatter(locale, { day: 'numeric' }),
  full: formatter(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
  month: formatter(locale, { month: 'long', year: 'numeric' }),
});
