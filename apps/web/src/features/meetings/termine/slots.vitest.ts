import { SCHEDULE_POLL_OPTIONS_MAX } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { dateOf, dayOf, diffSlots, newRow, rowsProblem, toRow, toSlots, withDays } from './slots';

const evening = { day: '2031-01-14', startTime: '18:00', endTime: '20:00' };

describe('dates in the form', () => {
  it('keeps the day when it goes through the calendar', () => {
    expect(dayOf(dateOf('2031-01-01'))).toBe('2031-01-01');
  });

  it('gives a new day the times of the last one and sorts by date', () => {
    const rows = withDays([newRow(evening)], ['2031-01-14', '2031-01-12']);
    expect(rows.map(({ day, startTime }) => [day, startTime])).toEqual([
      ['2031-01-12', '18:00'],
      ['2031-01-14', '18:00'],
    ]);
  });

  it('drops every time of a day that is no longer selected', () => {
    const rows = [newRow(evening), newRow({ ...evening, startTime: '19:00' })];
    expect(withDays(rows, [])).toEqual([]);
  });

  it('says what is missing', () => {
    expect(rowsProblem([])).toMatch(/mindestens einen Tag/);
    expect(rowsProblem([newRow({ ...evening, startTime: '' })])).toMatch(/Beginn/);
    expect(rowsProblem([newRow({ ...evening, endTime: '18:00' })])).toMatch(/nach dem Beginn/);
    expect(rowsProblem([newRow({ ...evening, startTime: '', endTime: '' })])).toBeNull();
  });

  it('stops at the most dates a poll can hold', () => {
    const rows = Array.from({ length: SCHEDULE_POLL_OPTIONS_MAX }, () => newRow(evening));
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
