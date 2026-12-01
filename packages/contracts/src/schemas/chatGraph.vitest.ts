import { describe, expect, it } from 'vitest';

import { sharepicRegionSchema } from './chatGraph.js';

describe('sharepicRegionSchema', () => {
  it('accepts a normalised region', () => {
    expect(
      sharepicRegionSchema.safeParse({ page: 2, x: 0.1, y: 0.1, w: 0.4, h: 0.4 }).success
    ).toBe(true);
  });

  it('rejects values outside 0..1', () => {
    expect(sharepicRegionSchema.safeParse({ page: 0, x: 1.2, y: 0, w: 0.1, h: 0.1 }).success).toBe(
      false
    );
  });
});
