/** The dates in the form: rows the person edits, and the slots they stand for. */
import { SCHEDULE_POLL_OPTIONS_MAX, type SchedulePollSlot } from '@gruenerator/contracts';

export interface SlotRow {
  key: string;
  day: string;
  /** Empty: the whole day. */
  startTime: string;
  /** Empty: open end. */
  endTime: string;
}

/** Minutes; 0 is the whole day. */
export const DURATIONS = [
  { minutes: 30, label: '30 Min.' },
  { minutes: 60, label: '1 Std.' },
  { minutes: 90, label: '1,5 Std.' },
  { minutes: 120, label: '2 Std.' },
  { minutes: 0, label: 'Ganztägig' },
] as const;
export type Duration = (typeof DURATIONS)[number]['minutes'];

const FIRST_START = 18 * 60;
/** Dates do not run past midnight. */
const LAST_MINUTE = 24 * 60 - 1;
/** What a date with an open end takes up in the week. */
const OPEN_END_MINUTES = 30;

const two = (n: number) => String(n).padStart(2, '0');

/** The calendar works with local dates, the server with days. */
export const dayOf = (date: Date): string =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export function dateOf(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

export const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export const mondayOf = (date: Date): Date => addDays(date, -((date.getDay() + 6) % 7));

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export const timeOf = (minutes: number): string => {
  const capped = Math.min(minutes, LAST_MINUTE);
  return `${two(Math.floor(capped / 60))}:${two(capped % 60)}`;
};

/** What a person types as a time: „9“, „930“, „9.30“, „09:30 Uhr“. Null when it is none. */
export function parseTime(text: string): string | null {
  const match = /^(\d{1,2})(?:[:.]?(\d{2}))?(?:\s*uhr)?$/i.exec(text.trim());
  if (!match) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2] ?? 0)];
  return hours < 24 && minutes < 60 ? `${two(hours)}:${two(minutes)}` : null;
}

const QUARTERS = Array.from({ length: 24 * 4 }, (_, i) => timeOf(i * 15));

/** The times on offer, always with the current or the typed one, even if it is no quarter hour. */
export function timeChoices({
  value,
  after,
  typed,
}: {
  value: string;
  after: string;
  typed: string;
}): string[] {
  const time = parseTime(typed);
  if (time) {
    // „9“ also offers 9:15, 9:30 and 9:45.
    const isHour = time.endsWith(':00');
    return [
      time,
      ...QUARTERS.filter((q) => isHour && q !== time && q.startsWith(time.slice(0, 2))),
    ];
  }
  const offered = QUARTERS.filter((quarter) => quarter > after);
  return value && !offered.includes(value) ? [...offered, value].sort() : offered;
}

export const newRow = (slot: Omit<SlotRow, 'key'>): SlotRow => ({
  key: crypto.randomUUID(),
  ...slot,
});

export const toRow = (slot: SchedulePollSlot): SlotRow =>
  newRow({ day: slot.day, startTime: slot.startTime ?? '', endTime: slot.endTime ?? '' });

const toSlot = ({ day, startTime, endTime }: SlotRow): SchedulePollSlot => ({
  day,
  startTime: startTime || null,
  endTime: endTime || null,
});

export const sortRows = (rows: readonly SlotRow[]): SlotRow[] =>
  [...rows].sort((a, b) =>
    `${a.day}${a.startTime}${a.endTime}`.localeCompare(`${b.day}${b.startTime}${b.endTime}`)
  );

/** From and to in minutes; null for a whole day. */
export function spanOf(row: SlotRow): { from: number; to: number } | null {
  if (!row.startTime) return null;
  const from = minutesOf(row.startTime);
  const to = row.endTime ? minutesOf(row.endTime) : 0;
  return { from, to: to > from ? to : from + OPEN_END_MINUTES };
}

/** A new date. It replaces what it overlaps on that day, and a whole day replaces everything. */
export function addRow(
  rows: readonly SlotRow[],
  day: string,
  start: number,
  duration: Duration
): SlotRow[] {
  const isFree = (row: SlotRow) => {
    if (row.day !== day) return true;
    const span = spanOf(row);
    return duration > 0 && span !== null && (span.from >= start + duration || span.to <= start);
  };
  return sortRows([
    ...rows.filter(isFree),
    newRow(
      duration === 0
        ? { day, startTime: '', endTime: '' }
        : { day, startTime: timeOf(start), endTime: timeOf(start + duration) }
    ),
  ]);
}

/** A click on a day in the month: propose it, or take back everything on it. */
export const toggleDay = (rows: readonly SlotRow[], day: string, duration: Duration): SlotRow[] =>
  rows.some((row) => row.day === day)
    ? rows.filter((row) => row.day !== day)
    : addRow(rows, day, FIRST_START, duration);

/** A new start takes the end along, so the date stays as long as it was. */
export function withStart(row: SlotRow, startTime: string): SlotRow {
  const length = row.endTime ? minutesOf(row.endTime) - minutesOf(row.startTime) : 0;
  return {
    ...row,
    startTime,
    ...(length > 0 && { endTime: timeOf(minutesOf(startTime) + length) }),
  };
}

/** Another time on the same day, right after the last one and as long; null when none fits. */
export function nextTime(rows: readonly SlotRow[], day: string): SlotRow | null {
  const last = sortRows(rows.filter((row) => row.day === day && row.startTime)).pop();
  if (!last || rowProblem(last)) return null;
  const from = minutesOf(last.startTime);
  const length = last.endTime ? minutesOf(last.endTime) - from : 60;
  const start = from + length;
  if (start >= LAST_MINUTE) return null;
  return newRow({
    day,
    startTime: timeOf(start),
    endTime: last.endTime && timeOf(start + length),
  });
}

const timesOn = (rows: readonly SlotRow[], day: string) =>
  rows.filter((row) => row.day === day && row.startTime);

/** The first day with times, if other days have other times. */
export function dayToCopy(rows: readonly SlotRow[]): string | null {
  const sorted = sortRows(rows);
  const timed = [...new Set(sorted.filter((row) => row.startTime).map((row) => row.day))];
  const times = (day: string) =>
    timesOn(sorted, day)
      .map((row) => `${row.startTime}-${row.endTime}`)
      .join();
  const [first] = timed;
  return timed.some((day) => times(day) !== times(first)) ? first : null;
}

/** Gives every day with times those of `day`. Whole days stay as they are. */
export function copyTimes(rows: readonly SlotRow[], day: string): SlotRow[] {
  const others = new Set(rows.filter((row) => row.startTime && row.day !== day).map((r) => r.day));
  return sortRows([
    ...rows.filter((row) => !row.startTime || row.day === day),
    ...[...others].flatMap((other) =>
      timesOn(rows, day).map(({ startTime, endTime }) => newRow({ day: other, startTime, endTime }))
    ),
  ]);
}

export function rowProblem(row: SlotRow): string | null {
  if (row.endTime && !row.startTime) return 'Zu einem Ende gehört auch ein Beginn.';
  if (row.endTime && row.endTime <= row.startTime) return 'Das Ende muss nach dem Beginn liegen.';
  return null;
}

/** What is wrong with the rows, for the person; null when they can be saved. */
export function rowsProblem(rows: readonly SlotRow[]): string | null {
  if (rows.length === 0) return 'Wähle mindestens einen Tag aus.';
  if (toSlots(rows).length > SCHEDULE_POLL_OPTIONS_MAX) {
    return `Mehr als ${SCHEDULE_POLL_OPTIONS_MAX} Termine gehen nicht.`;
  }
  return rows.map(rowProblem).find(Boolean) ?? null;
}

const slotKey = (slot: SchedulePollSlot) => `${slot.day}|${slot.startTime}|${slot.endTime}`;

export const rowKey = (row: SlotRow): string => slotKey(toSlot(row));

/** The same date twice counts once. */
export function toSlots(rows: readonly SlotRow[]): SchedulePollSlot[] {
  return [...new Map(rows.map(toSlot).map((slot) => [slotKey(slot), slot])).values()];
}

/** How many people answered each saved date, by `rowKey`. */
export const answersByRow = (
  saved: readonly (SchedulePollSlot & { yes: number; maybe: number; no: number })[]
): Map<string, number> => new Map(saved.map((o) => [slotKey(o), o.yes + o.maybe + o.no]));

/** What changed against the saved dates. An untouched date keeps its id and its answers. */
export function diffSlots(
  saved: readonly (SchedulePollSlot & { id: string })[],
  rows: readonly SlotRow[]
): { addOptions: SchedulePollSlot[]; removeOptionIds: string[] } {
  const slots = toSlots(rows);
  const wanted = new Set(slots.map(slotKey));
  const existing = new Set(saved.map(slotKey));
  return {
    addOptions: slots.filter((slot) => !existing.has(slotKey(slot))),
    removeOptionIds: saved.filter((slot) => !wanted.has(slotKey(slot))).map(({ id }) => id),
  };
}
