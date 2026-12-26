import { describe, expect, it } from 'vitest';

import { berlinInstant } from '../briefing/time.js';

import { calendarWindows, matchSlot } from './calendarMatch.js';

const DAY = '2027-01-12';
const slot = (startTime: string | null, endTime: string | null = null, day = DAY) => ({
  day,
  startTime,
  endTime,
});
const at = (time: string, day = DAY) => berlinInstant(day, time).toISOString();
const event = (title: string, from: string, to: string) => ({
  id: title,
  title,
  start: at(from),
  end: at(to),
  allDay: false,
});
/** Frei von Mitternacht bis Mitternacht, bis auf einen Block. */
const busy = (from: string, to: string, title = 'Fraktion') => ({
  events: [event(title, from, to)],
  free: [
    { start: at('00:00', '2027-01-11'), end: at(from) },
    { start: at(to), end: at('00:00', '2027-01-14') },
  ],
});
const empty = {
  events: [],
  free: [{ start: at('00:00', '2027-01-11'), end: at('00:00', '2027-01-14') }],
};

describe('berlinInstant', () => {
  it('knows summer and winter time', () => {
    expect(berlinInstant('2027-01-12', '18:00').toISOString()).toBe('2027-01-12T17:00:00.000Z');
    expect(berlinInstant('2027-07-12', '18:00').toISOString()).toBe('2027-07-12T16:00:00.000Z');
    expect(berlinInstant('2027-07-12', '00:30').toISOString()).toBe('2027-07-11T22:30:00.000Z');
  });
});

describe('matchSlot', () => {
  it.each([
    ['17:00', '18:01', 'belegt'],
    ['17:00', '18:00', 'knapp'],
    ['20:29', '21:00', 'knapp'],
    ['16:00', '17:30', 'frei'],
    ['20:30', '22:00', 'frei'],
  ])('18:00–20:00 next to %s–%s is %s', (from, to, fit) => {
    expect(matchSlot(slot('18:00', '20:00'), [busy(from, to)]).fit).toBe(fit);
  });

  it('counts an hour without an end', () => {
    expect(matchSlot(slot('18:00'), [busy('18:59', '20:00')]).fit).toBe('belegt');
    expect(matchSlot(slot('18:00'), [busy('19:00', '20:00')]).fit).toBe('knapp');
  });

  it('names what is in the way, and only that', () => {
    const calendar = busy('17:00', '18:15');
    calendar.events.push(event('Frühstück', '08:00', '09:00'));
    expect(matchSlot(slot('18:00', '20:00'), [calendar, empty])).toEqual({
      fit: 'belegt',
      events: ['17:00–18:15 „Fraktion“'],
    });
  });

  it('is free only when every calendar is', () => {
    expect(matchSlot(slot('18:00'), [empty, busy('18:00', '19:00')]).fit).toBe('belegt');
    expect(matchSlot(slot('18:00'), [empty, empty])).toEqual({ fit: 'frei', events: [] });
  });

  it('shows an all-day entry marked as free, on its own days only', () => {
    const holiday = { id: 'u', title: 'Urlaub', start: DAY, end: '2027-01-13', allDay: true };
    const calendar = { ...empty, events: [holiday] };
    expect(matchSlot(slot('18:00'), [calendar])).toEqual({
      fit: 'frei',
      events: ['ganztägig „Urlaub“'],
    });
    expect(matchSlot(slot('18:00', null, '2027-01-13'), [calendar]).events).toEqual([]);
  });

  it('takes a whole day as tight with one entry and as busy only when it is full', () => {
    expect(matchSlot(slot(null), [busy('10:00', '11:00')]).fit).toBe('knapp');
    expect(matchSlot(slot(null), [busy('07:00', '21:00')]).fit).toBe('belegt');
    expect(matchSlot(slot(null), [busy('21:00', '22:00')]).fit).toBe('frei');
  });
});

describe('calendarWindows', () => {
  it('covers every day with room around it and splits what is far apart', () => {
    const windows = calendarWindows(
      ['2027-03-20', DAY, '2027-01-14', DAY].map((day) => slot('23:30', null, day))
    );
    expect(windows).toEqual([
      { start: berlinInstant('2027-01-11', '12:00'), end: berlinInstant('2027-01-15', '12:00') },
      { start: berlinInstant('2027-03-19', '12:00'), end: berlinInstant('2027-03-21', '12:00') },
    ]);
  });

  it('never reads more than a month at once', () => {
    const days = Array.from({ length: 50 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)
    );
    for (const { start, end } of calendarWindows(days.map((day) => slot('18:00', null, day)))) {
      expect(end.getTime() - start.getTime()).toBeLessThanOrEqual(31 * 86_400_000);
    }
  });
});
