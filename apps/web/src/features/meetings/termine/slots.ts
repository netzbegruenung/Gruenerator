/** The dates in the form: rows the person edits, and the slots they stand for. */
import { SCHEDULE_POLL_OPTIONS_MAX, type SchedulePollSlot } from '@gruenerator/contracts';

export interface SlotRow {
  key: string;
  day: string;
  /** Empty: the whole day. */
  startTime: string;
  endTime: string;
}

const two = (n: number) => String(n).padStart(2, '0');

/** The calendar works with local dates, the server with days. */
export const dayOf = (date: Date): string =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export function dateOf(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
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
  [...rows].sort((a, b) => `${a.day}${a.startTime}`.localeCompare(`${b.day}${b.startTime}`));

/** After a click in the calendar: new days take over the times of the last row. */
export function withDays(rows: readonly SlotRow[], days: readonly string[]): SlotRow[] {
  const kept = rows.filter((row) => days.includes(row.day));
  const last = rows[rows.length - 1];
  const added = days
    .filter((day) => !rows.some((row) => row.day === day))
    .map((day) => newRow({ day, startTime: last?.startTime ?? '', endTime: last?.endTime ?? '' }));
  return sortRows([...kept, ...added]);
}

/** What is wrong with the rows, for the person; null when they can be saved. */
export function rowsProblem(rows: readonly SlotRow[]): string | null {
  if (rows.length === 0) return 'Wähle mindestens einen Tag aus.';
  if (rows.length > SCHEDULE_POLL_OPTIONS_MAX) {
    return `Mehr als ${SCHEDULE_POLL_OPTIONS_MAX} Termine gehen nicht.`;
  }
  if (rows.some((row) => row.endTime && !row.startTime)) {
    return 'Zu einem Ende gehört auch ein Beginn.';
  }
  if (rows.some((row) => row.endTime && row.endTime <= row.startTime)) {
    return 'Das Ende muss nach dem Beginn liegen.';
  }
  return null;
}

const slotKey = (slot: SchedulePollSlot) => `${slot.day}|${slot.startTime}|${slot.endTime}`;

/** The same date twice counts once. */
export function toSlots(rows: readonly SlotRow[]): SchedulePollSlot[] {
  return [...new Map(rows.map(toSlot).map((slot) => [slotKey(slot), slot])).values()];
}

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
