import { describe, expect, it } from 'vitest';

import { friendWeekdaysLabel } from './friendSettingsText.js';

describe('friendWeekdaysLabel', () => {
  it.each([
    [[0, 1, 2, 3, 4, 5, 6], 'täglich'],
    [[1, 2, 3, 4, 5], 'Mo–Fr'],
    [[1, 3], 'Mo, Mi'],
    [[1, 2, 6, 0], 'Mo, Di, Sa, So'],
  ])('%j → %s', (days, label) => {
    expect(friendWeekdaysLabel(days)).toBe(label);
  });
});
