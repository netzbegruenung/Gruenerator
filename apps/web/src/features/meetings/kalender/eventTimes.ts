/**
 * The times of the appointment form: wall-clock time in Europe/Berlin, as the inputs hold it
 * and the API takes it. Arithmetic is done as if it were UTC, so no time zone interferes.
 */
import { type EventApi } from '@fullcalendar/react';
import {
  type CalendarEntry,
  type CalendarEvent,
  type CalendarEventWhenInput,
} from '@gruenerator/contracts';
import { addDays, appointmentPath } from '@gruenerator/shared/utils';

export interface EventTimes {
  allDay: boolean;
  startDay: string;
  startTime: string;
  endDay: string;
  /** Kept while all day, so switching back restores it. */
  endTime: string;
}

const HOUR = 3_600_000;
const wallClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  dateStyle: 'short',
  timeStyle: 'short',
});

/** `YYYY-MM-DDTHH:mm` of an instant, in Berlin. */
export const berlinWall = (instant: string | Date): string =>
  wallClock.format(new Date(instant)).replace(' ', 'T');

/** A wall time as a number, NaN while an input is empty or unfinished. */
export const stamp = (day: string, time: string): number => Date.parse(`${day}T${time}Z`);

const parts = (ms: number) => {
  const iso = new Date(ms).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
};

const timesOf = (allDay: boolean, start: string, end: string): EventTimes => ({
  allDay,
  startDay: start.slice(0, 10),
  startTime: start.slice(11, 16),
  endDay: end.slice(0, 10),
  endTime: end.slice(11, 16),
});

/** Where the length of an appointment starts anew: a day or a time FullCalendar names. */
export function newTimes(start: string, end: string | null, allDay: boolean): EventTimes {
  if (allDay) {
    const last = end ? addDays(end.slice(0, 10), -1) : start;
    return timesOf(true, `${start.slice(0, 10)}T09:00`, `${last.slice(0, 10)}T10:00`);
  }
  const from = stamp(start.slice(0, 10), start.slice(11, 16));
  const to = end ? stamp(end.slice(0, 10), end.slice(11, 16)) : from;
  // A click selects a single slot of half an hour; an appointment takes an hour.
  const until = parts(to - from > HOUR / 2 ? to : from + HOUR);
  return timesOf(false, start, `${until.day}T${until.time}`);
}

/** The next full hour on `day`, for „Neu“. */
export function defaultTimes(day: string, now = new Date()): EventTimes {
  const hour = Math.min(Number(berlinWall(now).slice(11, 13)) + 1, 23);
  const at = String(hour).padStart(2, '0');
  return newTimes(`${day}T${at}:00`, null, false);
}

export function timesOfEvent(event: CalendarEvent): EventTimes {
  return event.allDay
    ? timesOf(true, `${event.firstDay}T09:00`, `${event.lastDay}T10:00`)
    : timesOf(false, berlinWall(event.startsAt), berlinWall(event.endsAt));
}

export const endsBeforeStart = ({ allDay, startDay, startTime, endDay, endTime }: EventTimes) =>
  allDay ? endDay < startDay : stamp(endDay, endTime) < stamp(startDay, startTime);

export const isComplete = ({ allDay, startDay, startTime, endDay, endTime }: EventTimes) =>
  allDay
    ? !!startDay && !!endDay
    : !Number.isNaN(stamp(startDay, startTime) + stamp(endDay, endTime));

/**
 * The end after the start moved, so the length stays. `from` is the last complete start; an
 * input is empty while it is typed into.
 */
export function keepLength(times: EventTimes, from: number): EventTimes {
  const moved = stamp(times.startDay, times.startTime) - from;
  const end = stamp(times.endDay, times.endTime) + moved;
  if (Number.isNaN(end)) return times;
  const { day, time } = parts(end);
  return { ...times, endDay: day, endTime: time };
}

export const whenOf = (times: EventTimes): CalendarEventWhenInput =>
  times.allDay
    ? { allDay: true, firstDay: times.startDay, lastDay: times.endDay }
    : {
        allDay: false,
        startsAt: `${times.startDay}T${times.startTime}`,
        endsAt: `${times.endDay}T${times.endTime}`,
      };

/** When an appointment is after it was dragged or resized in the calendar. */
export function movedWhen(
  { allDay, startStr, endStr }: Pick<EventApi, 'allDay' | 'startStr' | 'endStr'>,
  before: Pick<CalendarEntry, 'allDay' | 'start' | 'end'>,
  isResized: boolean
): CalendarEventWhenInput {
  if (allDay) {
    const firstDay = startStr.slice(0, 10);
    return {
      allDay,
      firstDay,
      lastDay: endStr ? addDays(endStr.slice(0, 10), -1) : firstDay,
    };
  }
  const startsAt = startStr.slice(0, 16);
  // One without a length stays without when moved: FullCalendar draws it an hour long.
  const isPoint = !isResized && !before.allDay && before.start === before.end;
  return { allDay, startsAt, endsAt: isPoint || !endStr ? startsAt : endStr.slice(0, 16) };
}

/** An appointment as the server confirmed it, for the calendar to show before it asks again. */
export interface EventChange {
  id: string;
  /** Null: deleted. */
  entry: CalendarEntry | null;
  /** The project it lies in. */
  groupId: string | null;
}

export function changeOf(event: CalendarEvent): EventChange {
  const { id, title, allDay, place, canEdit } = event;
  const groupId = place.kind === 'project' ? place.groupId : null;
  return {
    id,
    groupId,
    entry: {
      id: `event:${id}`,
      source: 'event',
      title,
      allDay,
      start: event.allDay ? event.firstDay : event.startsAt,
      end: event.allDay ? addDays(event.lastDay, 1) : event.endsAt,
      path: appointmentPath(groupId, id),
      calendarId: place.kind === 'own' ? place.calendarId : null,
      editable: canEdit,
    },
  };
}
