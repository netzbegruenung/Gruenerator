import { type CalendarEntry, CALENDAR_MAX_DAYS } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { coversDay, mergeEntries, monthWeeks, shiftMonth, spanEnd } from './calendarMonth';

const entry = (over: Partial<CalendarEntry>): CalendarEntry => ({
  id: 'event:1',
  source: 'event',
  title: 'Termin',
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T19:00:00.000Z',
  path: null,
  calendarId: null,
  editable: false,
  ...over,
});

describe('monthWeeks', () => {
  it.each([
    // Month, weeks, first and last day of the grid.
    ['2027-02', 4, '2027-02-01', '2027-02-28'],
    ['2027-01', 5, '2026-12-28', '2027-01-31'],
    ['2027-08', 6, '2027-07-26', '2027-09-05'],
    ['2026-12', 5, '2026-11-30', '2027-01-03'],
    // The clock goes forward on the 28th, back on the 31st: no day lost or doubled.
    ['2027-03', 5, '2027-03-01', '2027-04-04'],
    ['2027-10', 5, '2027-09-27', '2027-10-31'],
  ])('holds %s in %i weeks from Monday', (month, count, first, last) => {
    const weeks = monthWeeks(month);
    const days = weeks.flat();
    expect(weeks).toHaveLength(count);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(days[0]).toBe(first);
    expect(days.at(-1)).toBe(last);
    expect(new Set(days).size).toBe(count * 7);
    expect(days.length).toBeLessThanOrEqual(CALENDAR_MAX_DAYS);
    expect(spanEnd(days)).toBe(new Date(Date.parse(last) + 86_400_000).toISOString().slice(0, 10));
  });
});

describe('shiftMonth', () => {
  it('moves across the turn of the year', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2027-03', 1)).toBe('2027-04');
  });
});

describe('coversDay', () => {
  it('takes the days of Berlin, not those of UTC', () => {
    const late = entry({ start: '2027-01-12T23:30:00.000Z', end: '2027-01-13T00:30:00.000Z' });
    expect(coversDay(late, '2027-01-12')).toBe(false);
    expect(coversDay(late, '2027-01-13')).toBe(true);
    // In summer the day turns at 22:00 UTC.
    const summer = entry({ start: '2027-07-12T22:30:00.000Z', end: '2027-07-12T23:00:00.000Z' });
    expect(coversDay(summer, '2027-07-13')).toBe(true);
  });

  it('covers every day of an entry over several, without the day after it', () => {
    const days = entry({ allDay: true, start: '2027-01-12', end: '2027-01-14' });
    expect(['11', '12', '13', '14'].map((d) => coversDay(days, `2027-01-${d}`))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('does not reach into the next day by ending at midnight', () => {
    const evening = entry({ start: '2027-01-12T21:00:00.000Z', end: '2027-01-12T23:00:00.000Z' });
    expect(coversDay(evening, '2027-01-12')).toBe(true);
    expect(coversDay(evening, '2027-01-13')).toBe(false);
  });
});

describe('mergeEntries', () => {
  it('keeps each entry once, in the order of the server, the later answer winning', () => {
    const early = entry({
      id: 'card:1',
      start: '2027-01-12T07:00:00.000Z',
      end: '2027-01-12T08:00:00.000Z',
    });
    const allDay = entry({ id: 'card:2', allDay: true, start: '2027-01-12', end: '2027-01-13' });
    const old = entry({ title: 'Alt' });
    const next = entry({
      id: 'poll:1',
      start: '2027-02-20T07:00:00.000Z',
      end: '2027-02-20T08:00:00.000Z',
    });

    const merged = mergeEntries([early, old], [next, entry({ title: 'Neu' }), allDay]);

    expect(merged.map((e) => e.id)).toEqual(['card:2', 'card:1', 'event:1', 'poll:1']);
    expect(merged[2]?.title).toBe('Neu');
  });
});
