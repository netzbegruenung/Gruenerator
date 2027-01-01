/**
 * Reads an iCalendar file of somebody else into the entries of a range. The text
 * is untrusted: some recurrence rules never leave `ical.js`' `next()`
 * (FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30), so the whole run sits under a time limit
 * that interrupts it, besides the caps on steps and entries.
 */
import vm from 'node:vm';

import ICAL from 'ical.js';

import { berlinDay, daysBetween, shiftDay } from '../../briefing/time.js';

export interface IcsEntry {
  /** The UID plus the beginning, unique within one calendar. */
  key: string;
  title: string;
  allDay: boolean;
  /** An instant, for all-day entries a day. */
  start: string;
  /** Exclusive, in the same form as `start`. */
  end: string;
}

export interface ParsedIcs {
  entries: IcsEntry[];
  /** False when a limit was reached or a series or time zone could not be read. */
  complete: boolean;
}

const MAX_EVENTS = 5_000;
const MAX_ENTRIES = 2_000;
const MAX_SERIES_STEPS = 20_000;
const MAX_STEPS = 200_000;
const MAX_TEXT = 300;
const MAX_ZONES = 1_000;
const MAX_ZONE_NAME = 64;
const BUDGET_MS = 1_000;
const HOME_ZONE = 'Europe/Berlin';
const DAY_MS = 86_400_000;

type Range = { from: Date; to: Date };

const formatters = new Map<string, Intl.DateTimeFormat>();
/** Names of the file being parsed that `Intl` does not know; emptied after it. */
const unknownZones = new Set<string>();

/** Null for a name `Intl` does not know, such as „W. Europe Standard Time“. */
function formatter(name: string): Intl.DateTimeFormat | null {
  if (name.length > MAX_ZONE_NAME) return null;
  // `Intl` ignores case, so one entry serves every spelling.
  const zone = name.toLowerCase();
  const cached = formatters.get(zone);
  if (cached) return cached;
  if (unknownZones.has(zone)) return null;
  let created: Intl.DateTimeFormat;
  try {
    created = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    });
  } catch {
    unknownZones.add(zone);
    return null;
  }
  // The names come from the file: drop the oldest instead of growing without end.
  if (formatters.size >= MAX_ZONES) formatters.delete(formatters.keys().next().value!);
  // A real copy: a slice of the file as key would keep the whole file.
  formatters.set(Buffer.from(zone).toString(), created);
  return created;
}

function offsetAt(instant: number, format: Intl.DateTimeFormat): number {
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
  for (const { type, value } of format.formatToParts(instant)) parts[type] = Number(value);
  const wall = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day!,
    parts.hour!,
    parts.minute!,
    parts.second!
  );
  return wall - instant;
}

/**
 * The instant of an `ical.js` time. A known `TZID` is resolved with `Intl`, an
 * unknown one with the file's own VTIMEZONE; without either the time is NaN,
 * never a guess. A time without any `TZID` is Berlin, never the zone of the server.
 */
function instantOf(time: ICAL.Time, tzid: string | null): number {
  const wall = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
  const zone = time.zone?.tzid;
  if (zone === 'UTC' || zone === 'Z') return wall;
  let format = tzid ? formatter(tzid) : null;
  if (!format) {
    if (zone && zone !== 'floating') return time.toUnixTime() * 1000;
    if (tzid) return Number.NaN;
    format = formatter(HOME_ZONE)!;
  }
  const first = wall - offsetAt(wall, format);
  return wall - offsetAt(first, format);
}

const dayOf = (time: ICAL.Time) =>
  new Date(Date.UTC(time.year, time.month - 1, time.day)).toISOString().slice(0, 10);

function tzidOf(component: ICAL.Component, name: string): string | null {
  const value = component.getFirstProperty(name)?.getParameter('tzid');
  return typeof value === 'string' ? value : null;
}

interface Event {
  component: ICAL.Component;
  uid: string;
  start: ICAL.Time;
  tzid: string | null;
  /** Length: days for all-day events, milliseconds otherwise. */
  length: number;
  title: string;
  cancelled: boolean;
}

/** 'unreadable' when a time of it lies in a zone nobody describes. */
function readEvent(component: ICAL.Component, index: number): Event | 'unreadable' | null {
  const start = component.getFirstPropertyValue('dtstart');
  if (!(start instanceof ICAL.Time)) return null;
  const tzid = tzidOf(component, 'dtstart');
  const end = component.getFirstPropertyValue('dtend');
  const duration = component.getFirstPropertyValue('duration');
  let length = 0;
  if (end instanceof ICAL.Time) {
    length = start.isDate
      ? daysBetween(dayOf(start), dayOf(end))
      : instantOf(end, tzidOf(component, 'dtend')) - instantOf(start, tzid);
  } else if (duration instanceof ICAL.Duration) {
    length = start.isDate ? Math.round(duration.toSeconds() / 86_400) : duration.toSeconds() * 1000;
  }
  if (!start.isDate && Number.isNaN(instantOf(start, tzid) + length)) return 'unreadable';
  const summary = component.getFirstPropertyValue('summary');
  const uid = component.getFirstPropertyValue('uid');
  return {
    component,
    uid: typeof uid === 'string' ? uid.slice(0, MAX_TEXT) : `event-${index}`,
    start,
    tzid,
    length: start.isDate ? Math.max(length, 1) : Math.max(length, 0),
    title: (typeof summary === 'string' ? summary.trim().slice(0, MAX_TEXT) : '') || 'Ohne Titel',
    cancelled:
      String(component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED',
  };
}

/** The instants named by all properties `name`, to compare times of different zones. */
function instants(component: ICAL.Component, name: string): number[] {
  return component.getAllProperties(name).flatMap((property) => {
    const value = property.getParameter('tzid');
    const tzid = typeof value === 'string' ? value : null;
    return property.getValues().flatMap((value: unknown) => {
      const time = value instanceof ICAL.Period ? value.start : value;
      return time instanceof ICAL.Time ? [instantOf(time, tzid)] : [];
    });
  });
}

function collect(text: string, range: Range, out: IcsEntry[], state: { complete: boolean }) {
  const jcal = ICAL.parse(text) as unknown[];
  // Several calendars in one file come as a list of them; an empty text as none.
  const calendars = typeof jcal[0] === 'string' ? [jcal] : jcal;
  if (calendars.length === 0) throw new Error('not a calendar');
  const events: Event[] = [];
  for (const calendar of calendars) {
    const root = new ICAL.Component(calendar as unknown[]);
    if (root.name !== 'vcalendar') throw new Error('not a calendar');
    for (const component of root.getAllSubcomponents('vevent')) {
      if (events.length >= MAX_EVENTS) {
        state.complete = false;
        break;
      }
      const event = readEvent(component, events.length);
      if (event === 'unreadable') state.complete = false;
      else if (event) events.push(event);
    }
  }

  const [fromDay, toDay] = [berlinDay(range.from), berlinDay(range.to)];
  const [from, to] = [range.from.getTime(), range.to.getTime()];

  /** Puts one occurrence into the list if it reaches into the range. */
  const add = (event: Event, time: ICAL.Time, tzid = event.tzid): boolean => {
    let start: string;
    let end: string;
    if (time.isDate) {
      start = dayOf(time);
      end = shiftDay(start, event.length);
      if (end <= fromDay || start >= toDay) return true;
    } else {
      const begin = instantOf(time, tzid);
      if (Number.isNaN(begin)) {
        state.complete = false;
        return true;
      }
      const finish = begin + event.length;
      if (begin >= to || (finish <= from && begin < from)) return true;
      start = new Date(begin).toISOString();
      end = new Date(finish).toISOString();
    }
    if (out.length >= MAX_ENTRIES) {
      state.complete = false;
      return false;
    }
    out.push({ key: `${event.uid}:${start}`, title: event.title, allDay: time.isDate, start, end });
    return true;
  };

  // A changed occurrence is an event of its own and takes its place in the series.
  const replaced = new Map<string, Set<number>>();
  for (const event of events) {
    const moved = instants(event.component, 'recurrence-id');
    if (moved.length === 0) continue;
    const set = replaced.get(event.uid) ?? new Set();
    if (moved.some(Number.isNaN)) state.complete = false;
    moved.forEach((instant) => set.add(instant));
    replaced.set(event.uid, set);
  }

  let steps = 0;
  for (const event of events) {
    const { component } = event;
    const recurs =
      !component.hasProperty('recurrence-id') &&
      (component.hasProperty('rrule') || component.hasProperty('rdate'));
    if (!recurs) {
      if (!event.cancelled && !add(event, event.start)) return;
      continue;
    }
    if (event.cancelled) continue;
    if (instants(component, 'exdate').some(Number.isNaN)) state.complete = false;
    // `RecurExpansion` drops the first date of a series without a rule, and its
    // dates need no expanding: DTSTART and every RDATE, each in its own zone.
    if (!component.hasProperty('rrule')) {
      const excluded = new Set([
        ...instants(component, 'exdate'),
        ...(replaced.get(event.uid) ?? []),
      ]);
      const dates: [ICAL.Time, string | null][] = [[event.start, event.tzid]];
      for (const property of component.getAllProperties('rdate')) {
        const zone = property.getParameter('tzid');
        for (const value of property.getValues() as unknown[]) {
          const time = value instanceof ICAL.Period ? value.start : value;
          if (time instanceof ICAL.Time) {
            dates.push([time, typeof zone === 'string' ? zone : null]);
          }
        }
      }
      for (const [time, tzid] of dates) {
        if (steps >= MAX_STEPS) {
          state.complete = false;
          break;
        }
        steps++;
        const instant = instantOf(time, tzid);
        if (excluded.has(instant) && !Number.isNaN(instant)) continue;
        excluded.add(instant);
        if (!add(event, time, tzid)) return;
      }
      continue;
    }
    const skipped = new Set([...instants(component, 'exdate'), ...(replaced.get(event.uid) ?? [])]);
    // Past this, no occurrence can reach the range any more.
    const last = to + DAY_MS;
    try {
      const expansion = new ICAL.RecurExpansion({ component, dtstart: event.start });
      for (let step = 0; ; step++) {
        if (step >= MAX_SERIES_STEPS || steps >= MAX_STEPS) {
          state.complete = false;
          break;
        }
        steps++;
        const time = expansion.next();
        if (!time) break;
        const instant = instantOf(time, event.tzid);
        if (instant >= last) break;
        if (
          skipped.has(instant) ||
          instant + (time.isDate ? event.length * DAY_MS : event.length) < from - DAY_MS
        )
          continue;
        if (!add(event, time)) return;
      }
    } catch {
      state.complete = false;
    }
  }
}

/** Throws when the text is not a calendar. */
export function parseIcs(text: string, range: Range, budgetMs = BUDGET_MS): ParsedIcs {
  const entries: IcsEntry[] = [];
  const state = { complete: true };
  try {
    // The only way to stop a synchronous loop inside a library on this thread.
    vm.runInNewContext(
      'run()',
      { run: () => collect(text, range, entries, state) },
      {
        timeout: Math.max(Math.ceil(budgetMs), 1),
      }
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
      // The library's message quotes lines of the file.
      throw new Error('Die Kalenderdatei ist nicht lesbar');
    }
    state.complete = false;
  } finally {
    unknownZones.clear();
  }
  return { entries, complete: state.complete };
}
