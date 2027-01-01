import { describe, expect, it } from 'vitest';

import { nextScrollCollapse, OPEN, type ScrollCollapse } from './scrollCollapse';

const scroll = (ys: number[], from: ScrollCollapse = OPEN) =>
  ys.reduce((state, y) => nextScrollCollapse(state, y), from);

describe('nextScrollCollapse', () => {
  it('stays open for less than 24 px down', () => {
    expect(scroll([10, 20, 24]).collapsed).toBe(false);
  });

  it('collapses after more than 24 px down', () => {
    expect(scroll([10, 20, 30]).collapsed).toBe(true);
  });

  it('counts from where the direction last turned, not from the top', () => {
    const down = scroll([100, 200, 300]);
    expect(down.collapsed).toBe(true);
    // Up 20 px: not yet open; up past 24 px from the turn (300): open.
    expect(scroll([280], down).collapsed).toBe(true);
    expect(scroll([280, 270], down).collapsed).toBe(false);
  });

  it('opens near the top of the page', () => {
    const down = scroll([100, 200]);
    expect(scroll([5], { ...down, turn: 0 }).collapsed).toBe(false);
  });
});
