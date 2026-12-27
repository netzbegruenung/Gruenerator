import { type CalendarEntry } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { calendarToIcs, type IcsEntry } from './ics.js';

const now = new Date('2027-01-01T08:00:00Z');
const entry = (over: Partial<CalendarEntry>): CalendarEntry => ({
  id: 'poll:abc',
  source: 'poll',
  title: 'Vorstand',
  allDay: false,
  start: '2027-01-12T17:00:00.000Z',
  end: '2027-01-12T18:00:00.000Z',
  path: '/termine/abc',
  calendarId: null,
  editable: false,
  ...over,
});
const write = (...entries: IcsEntry[]) =>
  calendarToIcs({ name: 'Mein Kalender', entries, origin: 'https://gruenerator.eu' }, now);

describe('calendarToIcs', () => {
  it('writes each entry with a stable UID, times in UTC and a link', () => {
    const ics = write(entry({}), entry({ id: 'card:1:2', source: 'card', path: null }));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('X-WR-CALNAME:Mein Kalender\r\n');
    expect(ics).toContain('UID:poll:abc@gruenerator\r\nDTSTAMP:20270101T080000Z\r\n');
    expect(ics).toContain('DTSTART:20270112T170000Z\r\nDTEND:20270112T180000Z\r\n');
    expect(ics).toContain('URL:https://gruenerator.eu/termine/abc\r\n');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/^URL:/gm)).toHaveLength(1);
  });

  it('writes all-day entries as days with an exclusive end', () => {
    const ics = write(entry({ allDay: true, start: '2027-01-12', end: '2027-01-14' }));
    expect(ics).toContain('DTSTART;VALUE=DATE:20270112\r\nDTEND;VALUE=DATE:20270114\r\n');
  });

  it('escapes text and folds lines at 75 bytes', () => {
    const ics = write(entry({ title: `A, B; C\nATTACH:x ${'ü'.repeat(80)}` }));
    expect(ics).toContain('SUMMARY:A\\, B\\; C\\nATTACH:x');
    expect(ics).not.toMatch(/^ATTACH/m);
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it('cuts no character in two and loses none when folding', () => {
    const title = 'a€😀ü'.repeat(60);
    const ics = write(entry({ title }));
    expect(ics.replaceAll('\r\n ', '')).toContain(`SUMMARY:${title}\r\n`);
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
      expect(line).not.toMatch(/\p{Surrogate}/u);
    }
  });

  it('lets no control character of an id or a path start a line', () => {
    const ics = write(
      entry({ id: 'card:1:x\r\nATTACH:a', path: '/boards/1?card=x\r\nATTACH:b\u0000' })
    );
    expect(ics).not.toMatch(/^ATTACH/m);
    expect(ics).toContain('UID:card:1:xATTACH:a@gruenerator\r\n');
    expect(ics).toContain('URL:https://gruenerator.eu/boards/1?card=xATTACH:b\r\n');
  });

  it('writes place, note and last change of an entry that has them, escaped', () => {
    const ics = write({
      ...entry({ id: 'event:1', source: 'event' }),
      location: 'Haus, 1. Stock; links',
      description: 'Zeile 1\nBEGIN:VALARM',
      modified: '2027-01-05T10:00:00.000Z',
    });
    expect(ics).toContain('LOCATION:Haus\\, 1. Stock\\; links\r\n');
    expect(ics).toContain('DESCRIPTION:Zeile 1\\nBEGIN:VALARM\r\n');
    expect(ics).toContain('LAST-MODIFIED:20270105T100000Z\r\n');
    expect(ics).not.toMatch(/^BEGIN:VALARM/m);
    expect(write(entry({}))).not.toMatch(/LOCATION|DESCRIPTION|LAST-MODIFIED/);
  });

  it('gives no end to an entry that ends when it begins', () => {
    const at = '2027-01-12T17:00:00.000Z';
    expect(write(entry({ start: at, end: at }))).not.toContain('DTEND');
  });
});
