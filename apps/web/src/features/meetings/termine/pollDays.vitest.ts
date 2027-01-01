import { expect, it } from 'vitest';

import { dayTitle, groupByDay, isoWeek, timeLabel } from './pollDays';
import { POLL } from './testPoll';

const option = (day: string, startTime: string | null, endTime: string | null = null) => ({
  ...POLL.options[0],
  id: `${day}${startTime}`,
  day,
  startTime,
  endTime,
});

it('counts weeks the ISO way, across the year', () => {
  expect(
    ['2027-01-01', '2027-01-03', '2027-01-04', '2027-01-12', '2026-12-31', '2024-12-30'].map(
      isoWeek
    )
  ).toEqual([53, 53, 1, 2, 53, 1]);
});

it('names the week only in a long poll over several weeks', () => {
  const days = (from: number, count: number) =>
    groupByDay(
      Array.from({ length: count }, (_, i) =>
        option(`2027-01-${String(from + i).padStart(2, '0')}`, '18:00')
      )
    ).map((day) => day.week);
  expect(days(8, 5)).toEqual([null, null, null, null, null]);
  expect(days(11, 7)).toEqual(Array(7).fill(null));
  expect(days(15, 6)).toEqual(['KW 2', null, null, 'KW 3', null, null]);
});

it('splits a day at noon from twelve times on', () => {
  const at = (hours: number[]) =>
    groupByDay(hours.map((h) => option('2027-01-12', `${String(h).padStart(2, '0')}:00`)))[0].parts;
  const twelve = Array.from({ length: 12 }, (_, i) => i + 8);
  expect(at(twelve).map(({ label, options }) => [label, options.length])).toEqual([
    ['Vormittag', 4],
    ['Ab Mittag', 8],
  ]);
  expect(at(twelve.slice(1))).toHaveLength(1);
  expect(at(twelve.map((h) => h + 4))).toHaveLength(1);
});

it('writes the time without words for an open end', () => {
  expect(timeLabel(option('2027-01-12', '18:00', '20:00'))).toBe('18:00–20:00');
  expect(timeLabel(option('2027-01-12', '18:00'))).toBe('18:00');
  expect(timeLabel(option('2027-01-12', null))).toBe('Ganztägig');
});

it('names the day as people say it, in Austria too', () => {
  expect(dayTitle('2027-01-12', 'de-DE')).toEqual({ weekday: 'Dienstag', date: '12. Januar' });
  expect(dayTitle('2027-01-12', 'de-AT', 'short')).toEqual({ weekday: 'Di', date: '12. Jänner' });
});
