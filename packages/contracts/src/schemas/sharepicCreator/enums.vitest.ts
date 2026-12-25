import { describe, expect, it } from 'vitest';

import { resolveSharepicSizes } from './enums.js';

describe('resolveSharepicSizes', () => {
  it('serves the two legacy sizes when the client declared nothing', () => {
    expect(resolveSharepicSizes(undefined)).toEqual(['4:5', '3:4']);
    expect(resolveSharepicSizes(null)).toEqual(['4:5', '3:4']);
    expect(resolveSharepicSizes([])).toEqual(['4:5', '3:4']);
  });

  it('takes what the client declared and drops sizes it invented', () => {
    expect(resolveSharepicSizes(['9:16', '4:5', '16:9'])).toEqual(['4:5', '9:16']);
    expect(resolveSharepicSizes(['4:5', '3:4', '1:1', '9:16'])).toEqual([
      '4:5',
      '3:4',
      '1:1',
      '9:16',
    ]);
  });

  it('falls back to the legacy sizes when nothing declared is known', () => {
    expect(resolveSharepicSizes(['16:9'])).toEqual(['4:5', '3:4']);
  });
});
