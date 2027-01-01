import { describe, expect, it } from 'vitest';

import {
  bestPollOption,
  bestPollOptions,
  formatPollDay,
  formatPollSlot,
  formatPollSpan,
  pollDayParts,
  pollSlotToIcs,
  pollTime,
} from './schedulePolls.js';

const slot = { day: '2031-01-14', startTime: '18:00', endTime: '20:00' };
const event = { ...slot, uid: 'o1', title: 'Vorstand', location: null, url: 'https://x.test/t' };
const now = new Date('2030-12-01T10:00:00Z');

describe('formatPollSlot', () => {
  it('names day and time, and the whole day without a time', () => {
    expect(formatPollSlot(slot)).toBe('Dienstag, 14. Januar 2031, 18:00–20:00 Uhr');
    expect(formatPollSlot({ ...slot, startTime: null, endTime: null })).toMatch(/, ganztägig$/);
  });

  it('says Jänner in Austria', () => {
    expect(formatPollDay('2031-01-14', 'de-AT')).toContain('Jänner');
  });
});

describe('formatPollDay', () => {
  it('has a comma after the short weekday, with a year and without', () => {
    const thisYear = new Date().getFullYear();
    expect(formatPollDay('2031-01-14', 'de-DE', 'short')).toBe('Di., 14. Januar 2031');
    expect(formatPollDay(`${thisYear}-01-14`, 'de-DE', 'short')).toMatch(/^\w{2}\., 14\. Januar$/);
  });
});

describe('formatPollSpan', () => {
  it.each([
    [['2031-01-11', '2031-01-11', '2031-01-24'], '3 Termine, 11.–24. Januar 2031'],
    [['2031-01-28', '2031-02-03'], '2 Termine, 28. Januar – 3. Februar 2031'],
    [['2031-12-29', '2032-01-02'], '2 Termine, 29. Dezember 2031 – 2. Januar 2032'],
    [['2031-01-11', '2031-01-11'], '2 Termine, 11. Januar 2031'],
    [['2031-01-11'], '1 Termin, 11. Januar 2031'],
  ])('%j', (days, text) => {
    expect(formatPollSpan(days)).toBe(text);
  });

  it('leaves out this year and says Jänner in Austria', () => {
    const year = new Date().getFullYear();
    expect(formatPollSpan([`${year}-01-11`, `${year}-01-24`], 'de-AT')).toBe(
      '2 Termine, 11.–24. Jänner'
    );
  });
});

describe('the calendar tile', () => {
  it('splits the day and shortens the time', () => {
    expect(pollDayParts('2031-01-04')).toEqual({ weekday: 'Sa', date: '4', month: 'Jan' });
    expect(pollDayParts('2031-01-04', 'de-AT').month).toBe('Jän');
    expect(pollTime(slot)).toBe('18:00–20:00');
    expect(pollTime({ ...slot, endTime: null })).toBe('ab 18:00');
    expect(pollTime({ ...slot, startTime: null, endTime: null })).toBe('Ganztägig');
  });
});

describe('bestPollOption', () => {
  const option = (id: string, yes: number, maybe: number) => ({ id, yes, maybe });

  it('takes the most yes, and the most maybe among those', () => {
    expect(bestPollOption([option('a', 1, 5), option('b', 2, 0)])?.id).toBe('b');
    expect(bestPollOption([option('a', 2, 1), option('b', 2, 2)])?.id).toBe('b');
  });

  it('names none on a tie or while nobody can come', () => {
    expect(bestPollOption([option('a', 2, 1), option('b', 2, 1)])).toBeNull();
    expect(bestPollOption([option('a', 0, 0)])).toBeNull();
    expect(bestPollOption([])).toBeNull();
  });

  it('lists all that are equally good, in their order', () => {
    const options = [option('a', 2, 1), option('b', 1, 9), option('c', 2, 1), option('d', 2, 0)];
    expect(bestPollOptions(options).map(({ id }) => id)).toEqual(['a', 'c']);
    expect(bestPollOptions([option('a', 0, 1), option('b', 0, 0)])).toHaveLength(1);
    expect(bestPollOptions([option('a', 0, 0), option('b', 0, 0)])).toEqual([]);
  });
});

describe('pollSlotToIcs', () => {
  it('writes local time with its time zone', () => {
    const ics = pollSlotToIcs(event, now);
    expect(ics).toContain('DTSTART;TZID=Europe/Berlin:20310114T180000\r\n');
    expect(ics).toContain('DTEND;TZID=Europe/Berlin:20310114T200000\r\n');
    expect(ics).toContain('DTSTAMP:20301201T100000Z\r\n');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('lasts an hour without an end, also past midnight', () => {
    const ics = pollSlotToIcs({ ...event, startTime: '23:30', endTime: null }, now);
    expect(ics).toContain('DTEND;TZID=Europe/Berlin:20310115T003000');
  });

  it('ends a whole day on the next one', () => {
    const ics = pollSlotToIcs({ ...event, day: '2031-12-31', startTime: null, endTime: null }, now);
    expect(ics).toContain('DTSTART;VALUE=DATE:20311231');
    expect(ics).toContain('DTEND;VALUE=DATE:20320101');
  });

  it('escapes text, so a title cannot add lines of its own', () => {
    const ics = pollSlotToIcs({ ...event, title: 'A, B; C\nATTACH:x' }, now);
    expect(ics).toContain('SUMMARY:A\\, B\\; C\\nATTACH:x\r\n');
  });

  it('folds long lines at 75 bytes without splitting a character', () => {
    const title = 'Grüße '.repeat(30);
    const ics = pollSlotToIcs({ ...event, title }, now);
    const encoder = new TextEncoder();
    for (const line of ics.split('\r\n')) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(ics.replaceAll('\r\n ', '')).toContain(title);
  });
});
