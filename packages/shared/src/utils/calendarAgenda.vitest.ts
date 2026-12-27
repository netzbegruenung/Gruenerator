import { type CalendarEntry } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  addDays,
  agendaDays,
  berlinDay,
  entryTimeLabel,
  upcomingEntries,
} from './calendarAgenda.js';

const timed = (id: string, start: string, end: string): CalendarEntry => ({
  id,
  source: 'poll',
  title: id,
  allDay: false,
  start,
  end,
  path: null,
  calendarId: null,
  editable: false,
});
/** `end` is the first day after the entry. */
const allDay = (id: string, start: string, end: string): CalendarEntry => ({
  ...timed(id, start, end),
  allDay: true,
});

const ids = (entries: CalendarEntry[]) => entries.map((entry) => entry.id);

describe('upcomingEntries', () => {
  it('drops what has ended and keeps what is still running', () => {
    const entries = [
      timed('over', '2027-01-12T08:00:00.000Z', '2027-01-12T10:00:00.000Z'),
      timed('running', '2027-01-12T09:00:00.000Z', '2027-01-12T11:00:00.000Z'),
      timed('later', '2027-01-12T17:00:00.000Z', '2027-01-12T19:00:00.000Z'),
    ];
    expect(ids(upcomingEntries(entries, new Date('2027-01-12T10:00:00.000Z')))).toEqual([
      'running',
      'later',
    ]);
  });

  it('ends an all-day entry with its last day in Berlin', () => {
    const entries = [
      allDay('yesterday', '2027-01-11', '2027-01-12'),
      allDay('today', '2027-01-12', '2027-01-13'),
    ];
    // 00:30 on the 12th in Berlin, still the 11th in UTC.
    expect(ids(upcomingEntries(entries, new Date('2027-01-11T23:30:00.000Z')))).toEqual(['today']);
    expect(ids(upcomingEntries(entries, new Date('2027-01-12T22:59:00.000Z')))).toEqual(['today']);
    expect(ids(upcomingEntries(entries, new Date('2027-01-12T23:00:00.000Z')))).toEqual([]);
  });
});

describe('agendaDays', () => {
  it('groups by the day in Berlin, on both sides of the clock change', () => {
    const days = agendaDays(
      [
        // Summer time: 00:30 on the 28th. Winter time: 23:30 on the 31st.
        timed('summer', '2027-03-28T22:30:00.000Z', '2027-03-28T23:00:00.000Z'),
        timed('winter', '2027-10-31T22:30:00.000Z', '2027-10-31T23:00:00.000Z'),
      ],
      '2027-03-01'
    );
    expect(days.map(({ day }) => day)).toEqual(['2027-03-29', '2027-10-31']);
  });

  it('lists an entry of several days once, on the first visible one', () => {
    const days = agendaDays(
      [
        allDay('conference', '2027-01-10', '2027-01-15'),
        timed('night', '2027-01-11T22:00:00.000Z', '2027-01-12T01:00:00.000Z'),
        allDay('retreat', '2027-01-20', '2027-01-23'),
        timed('talk', '2027-01-20T09:00:00.000Z', '2027-01-20T10:00:00.000Z'),
      ],
      '2027-01-12'
    );
    expect(days.map(({ day, entries }) => [day, ids(entries)])).toEqual([
      ['2027-01-12', ['conference', 'night']],
      ['2027-01-20', ['retreat', 'talk']],
    ]);
  });

  it('puts the days in order', () => {
    const days = agendaDays(
      [allDay('b', '2027-01-14', '2027-01-15'), allDay('a', '2027-01-13', '2027-01-14')],
      '2027-01-12'
    );
    expect(days.map(({ day }) => day)).toEqual(['2027-01-13', '2027-01-14']);
  });
});

describe('berlinDay', () => {
  it('is already tomorrow an hour before UTC is', () => {
    expect(berlinDay(new Date('2027-01-11T23:30:00.000Z'))).toBe('2027-01-12');
  });
});

describe('entryTimeLabel', () => {
  it('names the days of an appointment over several of them', () => {
    expect(entryTimeLabel(timed('k', '2027-01-12T17:00:00.000Z', '2027-01-14T09:00:00.000Z'))).toBe(
      '18:00–10:00 (12.1.–14.1.)'
    );
  });

  it('counts an end at midnight to the day before', () => {
    expect(entryTimeLabel(timed('n', '2027-01-12T21:00:00.000Z', '2027-01-12T23:00:00.000Z'))).toBe(
      '22:00–00:00'
    );
  });

  it('writes the time in Berlin, in summer and winter', () => {
    expect(entryTimeLabel(timed('w', '2027-01-12T17:00:00.000Z', '2027-01-12T19:00:00.000Z'))).toBe(
      '18:00–20:00'
    );
    expect(entryTimeLabel(timed('s', '2027-07-12T16:00:00.000Z', '2027-07-12T18:00:00.000Z'))).toBe(
      '18:00–20:00'
    );
  });

  it('keeps midnight as 00:00', () => {
    expect(entryTimeLabel(timed('m', '2027-01-11T23:00:00.000Z', '2027-01-12T00:00:00.000Z'))).toBe(
      '00:00–01:00'
    );
  });

  it('says „Ganztägig“ for a whole day', () => {
    expect(entryTimeLabel(allDay('d', '2027-01-12', '2027-01-13'))).toBe('Ganztägig');
  });
});

describe('addDays', () => {
  it('counts calendar days across a month, a year and the change of the clocks', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
  });
});
