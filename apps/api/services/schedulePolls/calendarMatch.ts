/**
 * Termine einer Terminumfrage gegen die verbundenen Kalender einer Person.
 *
 * Ob jemand belegt ist, sagen die freien Zeiten des Anbieters, nicht die Liste
 * der Einträge: nur sie kennen „als frei markiert". Die Einträge erklären das
 * Ergebnis bloß. Gerechnet wird hier, nicht im Modell.
 */
import { type CalendarResponse, type SchedulePollSlot } from '@gruenerator/contracts';

import { berlinClock, berlinDay, berlinInstant, shiftDay } from '../briefing/time.js';

export type CalendarData = Pick<CalendarResponse, 'events' | 'free'>;
type CalendarEvent = CalendarData['events'][number];

export type SlotFit = 'frei' | 'knapp' | 'belegt';
export interface SlotMatch {
  fit: SlotFit;
  /** Einträge, die den Termin berühren oder knapp davor oder danach liegen. */
  events: string[];
}

/** Weniger Luft als das vor oder nach dem Termin heißt „knapp". */
export const TIGHT_MINUTES = 30;
/** Ohne Ende zählt eine Stunde, wie in der Kalenderdatei (`pollSlotToIcs`). */
const DEFAULT_MINUTES = 60;
/** Ein ganztägiger Termin meint den Tag, nicht die Nacht. */
const DAY_START = '08:00';
const DAY_END = '20:00';
const EVENTS_MAX = 5;
const TITLE_MAX = 120;
/** So viel liest ein Aufruf auf einmal; `free/busy` von Google endet bei rund drei Monaten. */
const WINDOW_DAYS = 31;

const MINUTE = 60_000;

function bounds(slot: SchedulePollSlot): { start: number; end: number } {
  const start = berlinInstant(slot.day, slot.startTime ?? DAY_START).getTime();
  if (!slot.startTime) return { start, end: berlinInstant(slot.day, DAY_END).getTime() };
  return {
    start,
    end: slot.endTime
      ? berlinInstant(slot.day, slot.endTime).getTime()
      : start + DEFAULT_MINUTES * MINUTE,
  };
}

/** Die Zeiträume, die alle Termine samt Luft davor und danach abdecken. */
export function calendarWindows(slots: readonly SchedulePollSlot[]): { start: Date; end: Date }[] {
  const days = [...new Set(slots.map((slot) => slot.day))].sort();
  const windows: { first: string; last: string }[] = [];
  for (const day of days) {
    const current = windows.at(-1);
    if (current && day < shiftDay(current.first, WINDOW_DAYS - 2)) current.last = day;
    else windows.push({ first: day, last: day });
  }
  // Ein Tag Rand: Termine um Mitternacht brauchen ihre Luft auch dort.
  return windows.map(({ first, last }) => ({
    start: berlinInstant(shiftDay(first, -1), '12:00'),
    end: berlinInstant(shiftDay(last, 1), '12:00'),
  }));
}

function touches(event: CalendarEvent, slot: SchedulePollSlot, from: number, to: number): boolean {
  // Ganztägige Einträge sind Tage, keine Zeitpunkte; das Ende gehört nicht mehr dazu.
  if (event.allDay)
    return event.start.slice(0, 10) <= slot.day && slot.day < event.end.slice(0, 10);
  return Date.parse(event.start) < to && Date.parse(event.end) > from;
}

function describe(event: CalendarEvent, day: string): string {
  const title = event.title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) || 'ohne Titel';
  if (event.allDay) return `ganztägig „${title}“`;
  const clock = (iso: string) => {
    const at = new Date(iso);
    const on = berlinDay(at);
    return on === day ? berlinClock(at) : `${on} ${berlinClock(at)}`;
  };
  return `${clock(event.start)}–${clock(event.end)} „${title}“`;
}

export function matchSlot(slot: SchedulePollSlot, calendars: readonly CalendarData[]): SlotMatch {
  const { start, end } = bounds(slot);
  const air = slot.startTime ? TIGHT_MINUTES * MINUTE : 0;
  const freeThroughout = (from: number, to: number) =>
    calendars.every(({ free }) =>
      free.some((f) => Date.parse(f.start) <= from && Date.parse(f.end) >= to)
    );
  // Ein einzelner Eintrag am Tag macht einen ganzen Tag nicht unmöglich.
  const taken = slot.startTime
    ? !freeThroughout(start, end)
    : calendars.some(
        ({ free }) => !free.some((f) => Date.parse(f.start) < end && Date.parse(f.end) > start)
      );
  const fit: SlotFit = taken ? 'belegt' : freeThroughout(start - air, end + air) ? 'frei' : 'knapp';
  const near = calendars
    .flatMap(({ events }) => events)
    .filter((event) => touches(event, slot, start - air, end + air))
    .map((event) => describe(event, slot.day));
  // Derselbe Eintrag kommt doppelt, wenn zwei Zeiträume oder beide Kalender ihn tragen.
  return { fit, events: [...new Set(near)].slice(0, EVENTS_MAX) };
}
