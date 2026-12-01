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

  it('rejects a region that runs off the slide', () => {
    expect(sharepicRegionSchema.safeParse({ page: 0, x: 0.8, y: 0, w: 0.3, h: 0.1 }).success).toBe(
      false
    );
    expect(
      sharepicRegionSchema.safeParse({ page: 0, x: 0.6, y: 0.7, w: 0.4, h: 0.3 }).success
    ).toBe(true);
  });
});
