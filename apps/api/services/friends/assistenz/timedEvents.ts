/**
 * Die Termine mit Uhrzeit, auf denen die Kalender-Prüfungen der Hinweise
 * laufen: heute und morgen, derselbe Termin aus mehreren Quellen einmal. Nennen
 * zwei Kalender verschiedene Enden, bleiben es zwei Einträge. Rein.
 */
import { berlinDay, shiftDay } from '../../briefing/time.js';

import { oneLine } from './composeBriefing.js';

import type { TimedEvent } from './types.js';

/** Ein Termin, wie eine Kalenderquelle ihn liefert. */
export interface RawAppointment {
  title: string;
  allDay: boolean;
  start: string;
  end: string;
  source: string;
  path: string | null;
  /** Im Kalender als „frei“ markiert. */
  free?: boolean;
}

export function mergeTimedEvents(
  raw: readonly RawAppointment[],
  day: string,
  now: Date
): TimedEvent[] {
  const tomorrow = shiftDay(day, 1);
  const merged: TimedEvent[] = [];
  for (const event of raw) {
    const title = oneLine(event.title);
    if (event.allDay || event.free || !title) continue;
    const start = new Date(event.start);
    const end = new Date(event.end);
    const startDay = berlinDay(start);
    if (startDay < day || startDay > tomorrow || end <= now) continue;
    // Eine Umfrage ohne Ende trägt ein angenommenes; am Eintrag ist nicht zu sehen, welche.
    const endRead = event.source !== 'poll';
    // Zwei gelesene Enden sind zwei Angaben; ein angenommenes widerspricht keiner.
    const known = merged.find(
      (e) =>
        e.start === start.toISOString() &&
        e.title === title &&
        (!endRead || !e.endRead || e.end === end.toISOString())
    );
    if (!known) {
      merged.push({
        title,
        day: startDay,
        start: start.toISOString(),
        end: end.toISOString(),
        endRead,
        sources: [event.source],
        path: event.path,
      });
      continue;
    }
    if (endRead && !known.endRead) Object.assign(known, { end: end.toISOString(), endRead });
    if (!known.sources.includes(event.source)) known.sources.push(event.source);
    known.path ??= event.path;
  }
  return merged.sort((a, b) => a.start.localeCompare(b.start));
}
