import { describe, expect, it } from 'vitest';

import { mergeTimedEvents, type RawAppointment } from './timedEvents.js';

// Donnerstag, 7. Jan. 2027, 07:30 in Berlin.
const NOW = new Date('2027-01-07T06:30:00Z');
const DAY = '2027-01-07';

const raw = (over: Partial<RawAppointment> = {}): RawAppointment => ({
  title: 'Vorstand',
  allDay: false,
  start: '2027-01-07T17:00:00.000Z',
  end: '2027-01-07T19:00:00.000Z',
  source: 'google-calendar',
  path: null,
  ...over,
});
const merge = (...events: RawAppointment[]) => mergeTimedEvents(events, DAY, NOW);

describe('mergeTimedEvents', () => {
  it('macht aus demselben Termin in zwei Kalendern einen Eintrag mit beiden Quellen', () => {
    expect(
      merge(raw(), raw({ source: 'microsoft-calendar', start: '2027-01-07T18:00:00+01:00' }))
    ).toEqual([
      {
        title: 'Vorstand',
        day: DAY,
        start: '2027-01-07T17:00:00.000Z',
        end: '2027-01-07T19:00:00.000Z',
        endRead: true,
        sources: ['google-calendar', 'microsoft-calendar'],
        path: null,
      },
    ]);
  });

  it('hält zwei Enden desselben Beginns auseinander', () => {
    expect(
      merge(raw(), raw({ source: 'microsoft-calendar', end: '2027-01-07T20:00:00.000Z' })).map(
        (e) => [e.end, e.sources]
      )
    ).toEqual([
      ['2027-01-07T19:00:00.000Z', ['google-calendar']],
      ['2027-01-07T20:00:00.000Z', ['microsoft-calendar']],
    ]);
  });

  it('lässt ganztägige, freie, titellose, vergangene und spätere Termine weg', () => {
    expect(
      merge(
        raw({ allDay: true, start: DAY, end: '2027-01-08' }),
        raw({ free: true }),
        raw({ title: '  ' }),
        raw({ start: '2027-01-07T04:00:00Z', end: '2027-01-07T06:00:00Z' }),
        raw({ start: '2027-01-09T09:00:00Z', end: '2027-01-09T10:00:00Z' }),
        // Begann gestern und läuft noch.
        raw({ start: '2027-01-06T20:00:00Z', end: '2027-01-07T08:00:00Z' })
      )
    ).toEqual([]);
  });

  it('nimmt morgen mit und sortiert nach Beginn', () => {
    expect(
      merge(
        raw({ title: 'Morgen', start: '2027-01-08T09:00:00Z', end: '2027-01-08T10:00:00Z' }),
        raw({ title: 'Heute' })
      ).map((e) => [e.title, e.day])
    ).toEqual([
      ['Heute', DAY],
      ['Morgen', '2027-01-08'],
    ]);
  });

  it('hält das Ende einer festgelegten Umfrage für angenommen, außer ein Kalender nennt es', () => {
    const poll = raw({
      source: 'poll',
      end: '2027-01-07T18:00:00.000Z',
      path: '/termine/umfrage/x',
    });
    expect(merge(poll)[0]).toMatchObject({ endRead: false, path: '/termine/umfrage/x' });
    expect(merge(poll, raw())[0]).toMatchObject({
      endRead: true,
      end: '2027-01-07T19:00:00.000Z',
      sources: ['poll', 'google-calendar'],
      path: '/termine/umfrage/x',
    });
  });
});
