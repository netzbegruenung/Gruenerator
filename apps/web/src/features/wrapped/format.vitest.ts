import { describe, expect, it } from 'vitest';

import { dayRhythm, daysBetween, parseCountable, publishingPace } from './format';

describe('parseCountable', () => {
  it('reads grouped integers', () => {
    expect(parseCountable('1.284.000')).toEqual({ to: 1284000, decimals: 0, suffix: '' });
    expect(parseCountable('65')).toEqual({ to: 65, decimals: 0, suffix: '' });
  });

  it('keeps the unit and the decimals', () => {
    expect(parseCountable('1.240 kWh')).toEqual({ to: 1240, decimals: 0, suffix: ' kWh' });
    expect(parseCountable('2,5 kg')).toEqual({ to: 2.5, decimals: 1, suffix: ' kg' });
  });

  it('leaves words and dates alone', () => {
    expect(parseCountable('Chat')).toBeNull();
    expect(parseCountable('14. September')).toBeNull();
  });
});

describe('dayRhythm', () => {
  it('names the rhythm up to once a week', () => {
    expect(dayRhythm(120, 130)).toBe('Das ist fast jeder Tag.');
    expect(dayRhythm(65, 130)).toBe('Das ist etwa jeder zweite Tag.');
    expect(dayRhythm(20, 130)).toBe('Das ist etwa jeder siebte Tag.');
  });

  it('stays silent when a rhythm says nothing', () => {
    expect(dayRhythm(5, 130)).toBeNull();
    expect(dayRhythm(0, 130)).toBeNull();
  });
});

describe('publishingPace', () => {
  it('reads per day, then per week', () => {
    expect(publishingPace(499, 334)).toBe('Im Schnitt mehr als eine am Tag.');
    expect(publishingPace(300, 334)).toBe('Im Schnitt 6 pro Woche.');
    expect(publishingPace(50, 334)).toBe('Im Schnitt eine pro Woche.');
    expect(publishingPace(10, 334)).toBeNull();
  });

  it('counts the edition window', () => {
    expect(daysBetween('2026-01-01', '2026-12-01')).toBe(334);
    expect(daysBetween('2026-07-24', '2026-12-01')).toBe(130);
  });
});
