/**
 * Dates of a Terminumfrage as text and as a calendar file. Days and times are
 * wall-clock time in Germany and Austria, so nothing here converts time zones.
 */
import { type SchedulePollSlot } from '@gruenerator/contracts';

type Locale = 'de-DE' | 'de-AT';

/** „Dienstag, 12. Januar“ („Jänner“ for de-AT), with the year once it is another one. */
export function formatPollDay(
  day: string,
  locale: Locale = 'de-DE',
  weekday: 'long' | 'short' = 'long'
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday,
    day: 'numeric',
    month: 'long',
    ...(day.slice(0, 4) !== String(new Date().getFullYear()) && { year: 'numeric' }),
  }).format(new Date(`${day}T00:00:00Z`));
}

/** „Dienstag, 12. Januar, 18:00–20:00 Uhr“; without a start time „…, ganztägig“. */
export function formatPollSlot(slot: SchedulePollSlot, locale: Locale = 'de-DE'): string {
  const time = slot.startTime
    ? `${[slot.startTime, slot.endTime].filter(Boolean).join('–')} Uhr`
    : 'ganztägig';
  return `${formatPollDay(slot.day, locale)}, ${time}`;
}

/**
 * „28 Termine, 11.–24. Januar 2027“, the year once it is another one. `days` holds
 * one entry a date, in order. By hand, because Hermes has no `formatRange`.
 */
export function formatPollSpan(days: readonly string[], locale: Locale = 'de-DE'): string {
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return '';
  const year = (day: string) => day.slice(0, 4);
  const hasYear = [first, last].some((day) => year(day) !== String(new Date().getFullYear()));
  const format = (day: string, withYear: boolean) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      ...(withYear && { year: 'numeric' }),
    }).format(new Date(`${day}T00:00:00Z`));
  const end = format(last, hasYear);
  const span =
    first === last
      ? end
      : first.slice(0, 7) === last.slice(0, 7)
        ? `${Number(first.slice(8))}.–${end}`
        : `${format(first, year(first) !== year(last))} – ${end}`;
  return `${days.length === 1 ? '1 Termin' : `${days.length} Termine`}, ${span}`;
}

/** „18:00–20:00“, „ab 18:00“ with an open end, or „Ganztägig“. */
export function pollTime({ startTime, endTime }: SchedulePollSlot): string {
  if (!startTime) return 'Ganztägig';
  return endTime ? `${startTime}–${endTime}` : `ab ${startTime}`;
}

/** Weekday, date and month for a calendar tile: „Di“, „12“, „Jan“. */
export function pollDayParts(
  day: string,
  locale: Locale = 'de-DE'
): { weekday: string; date: string; month: string } {
  const at = new Date(`${day}T00:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(at);
  return {
    weekday: part({ weekday: 'short' }).replace('.', ''),
    date: String(at.getUTCDate()),
    month: part({ month: 'short' }).replace('.', ''),
  };
}

/** The date with the most yes, then the most maybe. None without a clear winner. */
export function bestPollOption<T extends { yes: number; maybe: number }>(
  options: readonly T[]
): T | null {
  const [first, second] = [...options].sort((a, b) => b.yes - a.yes || b.maybe - a.maybe);
  if (!first || first.yes + first.maybe === 0) return null;
  return second?.yes === first.yes && second.maybe === first.maybe ? null : first;
}

/** All dates nobody beats, in their order; a tie has several. None before the first yes or maybe. */
export function bestPollOptions<T extends { yes: number; maybe: number }>(
  options: readonly T[]
): T[] {
  const [first] = [...options].sort((a, b) => b.yes - a.yes || b.maybe - a.maybe);
  if (!first || first.yes + first.maybe === 0) return [];
  return options.filter(({ yes, maybe }) => yes === first.yes && maybe === first.maybe);
}

const TIME_ZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Berlin',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const escapeText = (text: string) =>
  text.replace(/[\\;,]/g, (char) => `\\${char}`).replace(/\r\n|\r|\n/g, '\\n');

/** RFC 5545: at most 75 bytes a line, continued with a space, never inside a character. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      out += '\r\n ';
      bytes = 1;
    }
    out += char;
    bytes += size;
  }
  return out;
}

/** `20270112T180000`, `hours` later. */
function stamp(day: string, time: string, hours = 0): string {
  const at = new Date(`${day}T${time}:00Z`);
  at.setUTCHours(at.getUTCHours() + hours);
  return at.toISOString().slice(0, 19).replace(/[-:]/g, '');
}

/** One date as an .ics file; without an end time it lasts an hour. */
export function pollSlotToIcs(
  event: SchedulePollSlot & {
    /** Stable, so importing the file twice does not make two entries. */
    uid: string;
    title: string;
    location: string | null;
    url: string;
  },
  now: Date = new Date()
): string {
  const { day, startTime, endTime } = event;
  const when = startTime
    ? [
        `DTSTART;TZID=Europe/Berlin:${stamp(day, startTime)}`,
        `DTEND;TZID=Europe/Berlin:${endTime ? stamp(day, endTime) : stamp(day, startTime, 1)}`,
      ]
    : [
        `DTSTART;VALUE=DATE:${stamp(day, '00:00').slice(0, 8)}`,
        `DTEND;VALUE=DATE:${stamp(day, '00:00', 24).slice(0, 8)}`,
      ];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gruenerator//DE',
    ...TIME_ZONE,
    'BEGIN:VEVENT',
    `UID:${event.uid}@gruenerator`,
    `DTSTAMP:${now.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`,
    ...when,
    `SUMMARY:${escapeText(event.title)}`,
    ...(event.location ? [`LOCATION:${escapeText(event.location)}`] : []),
    `URL:${event.url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
