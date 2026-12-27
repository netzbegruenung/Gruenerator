/**
 * Wochentage und Feiertage zum Ablesen statt zum Rechnen: ohne sie legte der
 * Chat den Ostersamstag 2027 auf den 3. April und den nächsten Freitag auf
 * einen Sonntag (27.12.2026).
 */
import { shiftDay, weekdayOf } from '../briefing/time.js';

type Locale = 'de-DE' | 'de-AT';

const PAST_DAYS = 7;
/** So viele Tage ab heute stehen einzeln da, danach nur noch die Montage. */
const DAYS = 21;
const MONDAYS = 23;
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

const pad = (n: number) => String(n).padStart(2, '0');

/** Ostersonntag, gregorianisch (Meeus/Jones/Butcher). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${pad(Math.floor(n / 31))}-${pad((n % 31) + 1)}`;
}

const isoWeekday = (day: string) => (weekdayOf(day) + 6) % 7;

const lastSunday = (year: number, month: string) =>
  shiftDay(`${year}-${month}-31`, -((isoWeekday(`${year}-${month}-31`) + 1) % 7));

/** Landesweite Feiertage und die Tage, nach denen Menschen Termine benennen. */
export function namedDays(year: number, locale: Locale): [day: string, name: string][] {
  const easter = easterSunday(year);
  const at = locale === 'de-AT';
  const fixed: [string, string][] = at
    ? [
        ['01-01', 'Neujahr'],
        ['01-06', 'Heilige Drei Könige'],
        ['05-01', 'Staatsfeiertag'],
        ['08-15', 'Mariä Himmelfahrt'],
        ['10-26', 'Nationalfeiertag'],
        ['11-01', 'Allerheiligen'],
        ['12-08', 'Mariä Empfängnis'],
        ['12-24', 'Heiliger Abend (kein Feiertag)'],
        ['12-25', 'Christtag'],
        ['12-26', 'Stefanitag'],
        ['12-31', 'Silvester (kein Feiertag)'],
      ]
    : [
        ['01-01', 'Neujahr'],
        ['05-01', 'Tag der Arbeit'],
        ['10-03', 'Tag der Deutschen Einheit'],
        ['12-24', 'Heiligabend (kein Feiertag)'],
        ['12-25', '1. Weihnachtstag'],
        ['12-26', '2. Weihnachtstag'],
        ['12-31', 'Silvester (kein Feiertag)'],
      ];
  const moving: [number, string][] = [
    [-2, at ? 'Karfreitag (kein Feiertag)' : 'Karfreitag'],
    [-1, 'Ostersamstag (kein Feiertag)'],
    [0, 'Ostersonntag'],
    [1, 'Ostermontag'],
    [39, 'Christi Himmelfahrt'],
    [49, 'Pfingstsonntag'],
    [50, 'Pfingstmontag'],
    [60, at ? 'Fronleichnam' : 'Fronleichnam (nur in einigen Bundesländern Feiertag)'],
  ];
  return [
    ...fixed.map(([date, name]): [string, string] => [`${year}-${date}`, name]),
    ...moving.map(([offset, name]): [string, string] => [shiftDay(easter, offset), name]),
    [lastSunday(year, '03'), 'Beginn der Sommerzeit'] as [string, string],
    [lastSunday(year, '10'), 'Ende der Sommerzeit'] as [string, string],
  ].sort(([a], [b]) => (a < b ? -1 : 1));
}

const NEAR = [' heute', ' morgen', ' übermorgen'];
const LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

const germanDay = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return `${WEEKDAYS[isoWeekday(day)]} ${date}.${month}.${year}`;
};

function dayLine(today: string, offset: number): string {
  const day = shiftDay(today, offset);
  const near = NEAR[offset] ?? '';
  const weeks = offset < 7 ? '' : offset < 14 ? ' in einer Woche' : ' in zwei Wochen';
  const spoken = offset === 0 ? '' : ` (${LONG[isoWeekday(day)]}${weeks})`;
  return `${germanDay(day)} = ${day}${near}${spoken}`;
}

/**
 * `today` als „YYYY-MM-DD". Form und Reihenfolge sind gemessen (Gemma, voller
 * Chat-Prompt, 27.12.2026): eine Zeile je Tag mit deutschem Datum und
 * Redewendung, und diese Zeilen zuletzt. Mit Feiertagen und Montagen dahinter
 * stimmten 10 von 15 Antworten, so 15 von 15.
 */
export function dayTable(today: string, locale: Locale): string {
  const past = Array.from({ length: PAST_DAYS }, (_, i) =>
    germanDay(shiftDay(today, i - PAST_DAYS))
  );
  const firstMonday = shiftDay(today, DAYS + ((7 - isoWeekday(shiftDay(today, DAYS))) % 7));
  const mondays = Array.from({ length: MONDAYS }, (_, i) => shiftDay(firstMonday, i * 7));
  const year = Number(today.slice(0, 4));
  const end = shiftDay(today, 366);
  const named = [...namedDays(year, locale), ...namedDays(year + 1, locale)]
    .filter(([day]) => day >= today && day < end)
    .map(([day, name]) => `${WEEKDAYS[isoWeekday(day)]} ${day} ${name}`);
  return [
    'KALENDERBLATT — Wochentage und Feiertage hier ablesen, nie selbst rechnen:',
    `Vergangen: ${past.join(', ')}`,
    `Weitere Montage: ${mondays.join(', ')}`,
    `Feiertage und besondere Tage: ${named.join('; ')}`,
    ...Array.from({ length: DAYS }, (_, i) => dayLine(today, i)),
    'Bevor du ein Datum oder einen Wochentag nennst oder einträgst, lies es in dieser Liste ab.',
  ].join('\n');
}
