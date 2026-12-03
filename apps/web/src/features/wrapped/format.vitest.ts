import { describe, expect, it } from 'vitest';

import { parseCountable } from './format';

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
