/**
 * Writes iCalendar files (RFC 5545): one date of a Terminumfrage
 * (schedulePolls.ts) and a whole calendar, as a file or as a subscribed feed.
 */
import { type CalendarEntry } from '@gruenerator/contracts';

export const escapeIcsText = (text: string) =>
  text.replace(/[\\;,]/g, (char) => `\\${char}`).replace(/\r\n|\r|\n/g, '\\n');

/** RFC 5545: at most 75 bytes a line, continued with a space, never inside a character. */
function fold(line: string): string {
  let out = '';
  let start = 0;
  let bytes = 0;
  // Counted by code point and copied in slices: a feed folds millions of characters.
  for (let i = 0; i < line.length;) {
    const code = line.codePointAt(i)!;
    const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (bytes + size > 75) {
      out += `${line.slice(start, i)}\r\n `;
      start = i;
      bytes = 1;
    }
    bytes += size;
    i += size === 4 ? 2 : 1;
  }
  return out + line.slice(start);
}

// A line break inside a value would start a property of its own. Text is escaped
// before this; ids and links are free text that is not.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000a-\u001f\u007f]/g;

/** The lines between the header and the end, as a whole file. */
export function icsFile(lines: readonly string[]): string {
  const all = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gruenerator//DE',
    ...lines,
    'END:VCALENDAR',
  ];
  return `${all.map((line) => fold(line.replace(CONTROL_CHARS, ''))).join('\r\n')}\r\n`;
}

/** `20270112T170000Z` */
export const icsInstant = (at: Date) => `${at.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;

const icsDay = (day: string) => day.replaceAll('-', '');

/** What a written entry may say beyond the fields the calendar shows. */
export type IcsEntry = CalendarEntry & {
  location?: string | null;
  description?: string | null;
  /** Instant of the last change. */
  modified?: string;
};

/**
 * A calendar of the Grünerator. Times are written in UTC, so no time zone has to
 * be described; `origin` turns the paths of the app into links.
 */
export function calendarToIcs(
  { name, entries, origin }: { name: string; entries: readonly IcsEntry[]; origin: string },
  now: Date = new Date()
): string {
  const stamp = icsInstant(now);
  return icsFile([
    `X-WR-CALNAME:${escapeIcsText(name)}`,
    ...entries.flatMap((entry) => [
      'BEGIN:VEVENT',
      // Stable, so fetching the calendar again changes entries instead of adding them.
      `UID:${entry.id}@gruenerator`,
      `DTSTAMP:${stamp}`,
      ...(entry.allDay
        ? [`DTSTART;VALUE=DATE:${icsDay(entry.start)}`, `DTEND;VALUE=DATE:${icsDay(entry.end)}`]
        : [
            `DTSTART:${icsInstant(new Date(entry.start))}`,
            // RFC 5545: an end has to be later than the beginning.
            ...(entry.end > entry.start ? [`DTEND:${icsInstant(new Date(entry.end))}`] : []),
          ]),
      `SUMMARY:${escapeIcsText(entry.title)}`,
      ...(entry.location ? [`LOCATION:${escapeIcsText(entry.location)}`] : []),
      ...(entry.description ? [`DESCRIPTION:${escapeIcsText(entry.description)}`] : []),
      ...(entry.modified ? [`LAST-MODIFIED:${icsInstant(new Date(entry.modified))}`] : []),
      ...(entry.path ? [`URL:${origin}${entry.path}`] : []),
      'END:VEVENT',
    ]),
  ]);
}
