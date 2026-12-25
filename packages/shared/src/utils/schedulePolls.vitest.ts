import { describe, expect, it } from 'vitest';

import { formatPollDay, formatPollSlot, pollSlotToIcs } from './schedulePolls.js';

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
