import { describe, expect, it } from 'vitest';

import { priorityBoost } from './priority.js';

describe('priorityBoost', () => {
  it('gives high a small lift and low a smaller drop', () => {
    expect(priorityBoost('high')).toBe(0.02);
    expect(priorityBoost('low')).toBe(-0.01);
  });

  it('is zero for normal and for a missing priority', () => {
    expect(priorityBoost('normal')).toBe(0);
    expect(priorityBoost(null)).toBe(0);
    expect(priorityBoost(undefined)).toBe(0);
  });
});
