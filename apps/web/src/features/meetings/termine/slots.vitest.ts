import { SCHEDULE_POLL_OPTIONS_MAX } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  addRow,
  copyTimes,
  dateOf,
  dayOf,
  dayToCopy,
  diffSlots,
  newRow,
  nextTime,
  rowsProblem,
  type SlotRow,
  toggleDay,
  toRow,
  toSlots,
  withStart,
} from './slots';

const evening = { day: '2031-01-14', startTime: '18:00', endTime: '20:00' };

describe('dates in the form', () => {
  it('keeps the day when it goes through the calendar', () => {
    expect(dayOf(dateOf('2031-01-01'))).toBe('2031-01-01');
  });

  it('says what is missing', () => {
    expect(rowsProblem([])).toMatch(/mindestens einen Tag/);
    expect(rowsProblem([newRow({ ...evening, startTime: '' })])).toMatch(/Beginn/);
    expect(rowsProblem([newRow({ ...evening, endTime: '18:00' })])).toMatch(/nach dem Beginn/);
    expect(rowsProblem([newRow({ ...evening, startTime: '', endTime: '' })])).toBeNull();
  });

  it('stops at the most dates a poll can hold', () => {
    const rows = Array.from({ length: SCHEDULE_POLL_OPTIONS_MAX }, (_, i) =>
      newRow({ ...evening, startTime: `10:${i + 10}` })
    );
    expect(rowsProblem(rows)).toBeNull();
    expect(rowsProblem([...rows, newRow(evening)])).toMatch(/Mehr als/);
  });

  it('counts the same date once', () => {
    expect(toSlots([newRow(evening), newRow(evening)])).toEqual([evening]);
  });

  it('only sends what changed', () => {
    const saved = [
      { id: 'a', ...evening },
      { id: 'b', day: '2031-01-15', startTime: null, endTime: null },
    ];
    expect(diffSlots(saved, saved.map(toRow))).toEqual({ addOptions: [], removeOptionIds: [] });
    expect(diffSlots(saved, [toRow(saved[0]), newRow({ ...evening, day: '2031-01-16' })])).toEqual({
      addOptions: [{ ...evening, day: '2031-01-16' }],
      removeOptionIds: ['b'],
    });
  });
});

describe('editing dates', () => {
  const DAY = '2031-01-14';
  const at = (startTime: string, endTime: string, day = DAY) => newRow({ day, startTime, endTime });
  const texts = (rows: readonly SlotRow[]) =>
    rows.map((row) => `${row.day.slice(-2)} ${row.startTime}-${row.endTime}`);

  it('proposes a day at 18:00 for as long as chosen, and takes all of it back', () => {
    const rows = toggleDay([], DAY, 90);
    expect(texts(rows)).toEqual(['14 18:00-19:30']);
    expect(texts(toggleDay([], DAY, 0))).toEqual(['14 -']);
    expect(toggleDay([...rows, at('20:00', '21:00')], DAY, 120)).toEqual([]);
  });

  it('replaces only what a new date overlaps, on that day', () => {
    const rows = [at('10:00', '12:00'), at('12:00', '13:00'), at('11:00', '12:00', '2031-01-15')];
    expect(texts(addRow(rows, DAY, 11 * 60, 60))).toEqual([
      '14 11:00-12:00',
      '14 12:00-13:00',
      '15 11:00-12:00',
    ]);
    expect(texts(addRow(rows, DAY, 0, 0))).toEqual(['14 -', '15 11:00-12:00']);
    expect(texts(addRow([at('', '')], DAY, 600, 60))).toEqual(['14 10:00-11:00']);
  });

  it('never runs past midnight', () => {
    expect(texts(addRow([], DAY, 23 * 60, 120))).toEqual(['14 23:00-23:59']);
    expect(withStart(at('18:00', '20:00'), '23:00').endTime).toBe('23:59');
    expect(nextTime([at('22:00', '23:59')], DAY)).toBeNull();
  });

  it('keeps the length when the start moves, and an open end open', () => {
    expect(withStart(at('18:00', '20:00'), '19:30').endTime).toBe('21:30');
    expect(withStart(at('18:00', ''), '19:30').endTime).toBe('');
  });

  it('puts another time right after the last one, as long as that', () => {
    expect(nextTime([at('18:00', '19:30'), at('10:00', '11:00')], DAY)).toMatchObject({
      startTime: '19:30',
      endTime: '21:00',
    });
    expect(nextTime([at('', '')], DAY)).toBeNull();
  });

  it('copies the times of the first day, but not over whole days', () => {
    const rows = [
      at('18:00', '20:00'),
      at('20:00', '21:00'),
      at('10:00', '12:00', '2031-01-15'),
      at('', '', '2031-01-16'),
    ];
    expect(dayToCopy(rows)).toBe(DAY);
    const copied = copyTimes(rows, DAY);
    expect(texts(copied)).toEqual([
      '14 18:00-20:00',
      '14 20:00-21:00',
      '15 18:00-20:00',
      '15 20:00-21:00',
      '16 -',
    ]);
    expect(dayToCopy(copied)).toBeNull();
  });
});
