import { beforeAll, describe, expect, it, vi } from 'vitest';

import { parseIcs } from './parseIcs.js';

const calendar = (...events: string[][]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...events.flatMap((lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT']),
    'END:VCALENDAR',
  ].join('\r\n');

const range = (from: string, to: string) => ({
  from: new Date(`${from}T00:00:00+01:00`),
  to: new Date(`${to}T00:00:00+01:00`),
});

const outlookZone = [
  'BEGIN:VTIMEZONE',
  'TZID:W. Europe Standard Time',
  'BEGIN:STANDARD',
  'DTSTART:16010101T030000',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10',
  'END:STANDARD',
  'BEGIN:DAYLIGHT',
  'DTSTART:16010101T020000',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3',
  'END:DAYLIGHT',
  'END:VTIMEZONE',
];

describe('parseIcs', () => {
  beforeAll(() => {
    process.env.TZ = 'UTC';
  });

  it('expands a series across the clock change, without exceptions and with the moved date', () => {
    const text = calendar(
      [
        'UID:jf',
        'SUMMARY:Jour fixe',
        'DTSTART;TZID=Europe/Berlin:20270322T180000',
        'DTEND;TZID=Europe/Berlin:20270322T190000',
        'RRULE:FREQ=WEEKLY;COUNT=4',
        'EXDATE;TZID=Europe/Berlin:20270405T180000',
      ],
      [
        'UID:jf',
        'SUMMARY:Jour fixe verschoben',
        'RECURRENCE-ID;TZID=Europe/Berlin:20270412T180000',
        'DTSTART;TZID=Europe/Berlin:20270413T200000',
        'DTEND;TZID=Europe/Berlin:20270413T210000',
      ]
    );
    const { entries, complete } = parseIcs(text, range('2027-03-01', '2027-05-01'));
    expect(complete).toBe(true);
    expect(entries.map((e) => [e.title, e.start]).sort((a, b) => a[1].localeCompare(b[1]))).toEqual(
      [
        ['Jour fixe', '2027-03-22T17:00:00.000Z'],
        ['Jour fixe', '2027-03-29T16:00:00.000Z'],
        ['Jour fixe verschoben', '2027-04-13T18:00:00.000Z'],
      ]
    );
  });

  it('takes a TZID without VTIMEZONE and a time without any zone as written there', () => {
    const text = calendar(
      ['UID:a', 'DTSTART;TZID=America/New_York:20270112T120000'],
      ['UID:b', 'DTSTART:20270112T180000', 'DURATION:PT2H'],
      ['UID:c', 'DTSTART:20270112T180000Z']
    );
    expect(parseIcs(text, range('2027-01-11', '2027-01-18')).entries.map((e) => e.start)).toEqual([
      '2027-01-12T17:00:00.000Z',
      '2027-01-12T17:00:00.000Z',
      '2027-01-12T18:00:00.000Z',
    ]);
    expect(parseIcs(text, range('2027-01-11', '2027-01-18')).entries[1].end).toBe(
      '2027-01-12T19:00:00.000Z'
    );
  });

  it('keeps all-day events as days with an exclusive end', () => {
    const text = calendar(
      ['UID:a', 'DTSTART;VALUE=DATE:20270112'],
      ['UID:b', 'DTSTART;VALUE=DATE:20270109', 'DTEND;VALUE=DATE:20270113'],
      ['UID:c', 'DTSTART;VALUE=DATE:20270110', 'DTEND;VALUE=DATE:20270111']
    );
    expect(parseIcs(text, range('2027-01-11', '2027-01-18')).entries).toMatchObject([
      { title: 'Ohne Titel', allDay: true, start: '2027-01-12', end: '2027-01-13' },
      { allDay: true, start: '2027-01-09', end: '2027-01-13' },
    ]);
  });

  it('reads an Outlook zone from its VTIMEZONE', () => {
    const text = calendar([
      'UID:o',
      'DTSTART;TZID=W. Europe Standard Time:20270712T180000',
      'DTEND;TZID=W. Europe Standard Time:20270712T190000',
    ]).replace('BEGIN:VEVENT', `${outlookZone.join('\r\n')}\r\nBEGIN:VEVENT`);
    expect(parseIcs(text, range('2027-07-12', '2027-07-13')).entries).toMatchObject([
      { start: '2027-07-12T16:00:00.000Z', end: '2027-07-12T17:00:00.000Z' },
    ]);
  });

  it('leaves out cancelled events and cancelled occurrences', () => {
    const text = calendar(
      ['UID:x', 'DTSTART:20270112T100000Z', 'STATUS:CANCELLED'],
      ['UID:s', 'DTSTART:20270111T100000Z', 'RRULE:FREQ=DAILY;COUNT=2'],
      ['UID:s', 'RECURRENCE-ID:20270112T100000Z', 'DTSTART:20270112T100000Z', 'STATUS:CANCELLED']
    );
    expect(parseIcs(text, range('2027-01-11', '2027-01-18')).entries.map((e) => e.start)).toEqual([
      '2027-01-11T10:00:00.000Z',
    ]);
  });

  it.each([
    ['a series by the second since 1900', 'FREQ=SECONDLY'],
    ['a rule that never leaves next()', 'FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30'],
    ['a rule that never leaves next()', 'FREQ=SECONDLY;BYMONTH=2;BYMONTHDAY=30'],
  ])('gives up on %s (%s) and keeps the rest', (_name, rule) => {
    const text = calendar(
      ['UID:ok', 'DTSTART:20270112T100000Z'],
      ['UID:bad', 'DTSTART:19000130T100000Z', `RRULE:${rule}`]
    );
    const started = Date.now();
    const result = parseIcs(text, range('2027-01-11', '2027-01-18'), 500);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(result.complete).toBe(false);
    expect(result.entries.map((e) => e.key)).toContain('ok:2027-01-12T10:00:00.000Z');
  });

  it('caps the number of entries', () => {
    const text = calendar(['UID:m', 'DTSTART:20270112T000000Z', 'RRULE:FREQ=MINUTELY']);
    const result = parseIcs(text, range('2027-01-11', '2027-01-18'));
    expect(result).toMatchObject({ complete: false });
    expect(result.entries).toHaveLength(2_000);
  });

  it('throws on a broken file without quoting it', () => {
    for (const text of ['geheim', 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\ngeheim']) {
      expect(() => parseIcs(text, range('2027-01-11', '2027-01-18'))).toThrow(
        /^Die Kalenderdatei ist nicht lesbar$/
      );
    }
  });

  it.each([
    ['nothing', ''],
    ['blank lines', '\r\n\r\n'],
  ])('takes %s for a broken file, not for an empty calendar', (_name, text) => {
    expect(() => parseIcs(text, range('2027-01-01', '2027-02-01'))).toThrow('nicht lesbar');
  });

  it('keeps the first date of a series that only has RDATE', () => {
    const text = calendar([
      'UID:r',
      'SUMMARY:Sitzung',
      'DTSTART;TZID=Europe/Berlin:20270105T180000',
      'DTEND;TZID=Europe/Berlin:20270105T190000',
      'RDATE;TZID=Europe/Berlin:20270119T180000,20270105T180000',
      'RDATE;TZID=Europe/London:20270112T170000',
    ]);
    const { entries, complete } = parseIcs(text, range('2027-01-01', '2027-02-01'));
    expect(complete).toBe(true);
    expect(entries.map((e) => e.start).sort()).toEqual([
      '2027-01-05T17:00:00.000Z',
      '2027-01-12T17:00:00.000Z',
      '2027-01-19T17:00:00.000Z',
    ]);
  });

  it('leaves out a time in a zone nobody describes and says so', () => {
    const text = calendar(
      ['UID:a', 'SUMMARY:Unklar', 'DTSTART;TZID=Nowhere/Town:20270105T180000'],
      [
        'UID:b',
        'SUMMARY:Ende unklar',
        'DTSTART:20270105T180000Z',
        'DTEND;TZID=Nowhere/Town:20270105T190000',
      ],
      ['UID:c', 'SUMMARY:Klar', 'DTSTART:20270106T180000Z']
    );
    const { entries, complete } = parseIcs(text, range('2027-01-01', '2027-02-01'));
    expect(entries.map((e) => e.title)).toEqual(['Klar']);
    expect(complete).toBe(false);
  });

  it('looks a zone name up once, however it is written and whether it exists', () => {
    const spy = vi.spyOn(Intl, 'DateTimeFormat');
    const names = ['Asia/Tokyo', 'asia/tokyo', 'ASIA/TOKYO', 'Not/AZone', 'Not/AZone'];
    const text = calendar(
      ...names.map((name, i) => [`UID:${i}`, `DTSTART;TZID=${name}:20270105T180000`])
    );
    parseIcs(text, range('2027-01-01', '2027-02-01'));
    const zones = spy.mock.calls.map(([, options]) => options?.timeZone?.toLowerCase());
    spy.mockRestore();
    expect(zones.filter((zone) => zone === 'asia/tokyo')).toHaveLength(1);
    expect(zones.filter((zone) => zone === 'not/azone')).toHaveLength(1);
  });

  it('keeps no unknown zone name beyond the file it came from', () => {
    const spy = vi.spyOn(Intl, 'DateTimeFormat');
    const text = calendar(['UID:a', 'DTSTART;TZID=Not/Kept:20270105T180000']);
    parseIcs(text, range('2027-01-01', '2027-02-01'));
    parseIcs(text, range('2027-01-01', '2027-02-01'));
    const asked = spy.mock.calls.filter(([, o]) => o?.timeZone?.toLowerCase() === 'not/kept');
    spy.mockRestore();
    expect(asked).toHaveLength(2);
  });
});
