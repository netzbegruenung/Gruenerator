import { describe, expect, it } from 'vitest';

import { dueLabel, localDay } from './boardTaskDue';

// 2026-12-04 ist ein Freitag.
const TODAY = '2026-12-04';

describe('dueLabel', () => {
  it('marks only missed dates as late', () => {
    expect(dueLabel('2026-12-01', TODAY)).toEqual({ text: 'überfällig', late: true });
    expect(dueLabel('2026-12-03', TODAY)).toEqual({ text: 'gestern', late: true });
    expect(dueLabel('2026-12-04', TODAY)).toEqual({ text: 'heute', late: false });
    expect(dueLabel('2026-12-05', TODAY)).toEqual({ text: 'morgen', late: false });
  });

  it('names the weekday within a week, else the date', () => {
    expect(dueLabel('2026-12-07', TODAY)).toEqual({ text: 'Mo', late: false });
    expect(dueLabel('2026-12-11', TODAY)).toEqual({ text: '11.12.', late: false });
    expect(dueLabel('2027-01-12', TODAY)).toEqual({ text: '12.1.', late: false });
  });
});

describe('localDay', () => {
  it('formats the local calendar day', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
