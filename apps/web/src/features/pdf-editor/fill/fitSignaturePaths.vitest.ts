import { describe, expect, it } from 'vitest';

import { fitSignaturePaths } from './fitSignaturePaths';

const box = { w: 104, h: 54 };

describe('fitSignaturePaths', () => {
  it('returns [] for empty input', () => {
    expect(fitSignaturePaths([], box)).toEqual([]);
    expect(fitSignaturePaths([[]], box)).toEqual([]);
  });

  it('keeps the aspect ratio and respects the 2 pt padding', () => {
    // 200 x 50 drawing into 100 x 50 usable space: width-limited, scale 0.5
    const [p] = fitSignaturePaths([[10, 20, 210, 70]], box);
    expect(p![2]! - p![0]!).toBeCloseTo(100);
    expect(p![3]! - p![1]!).toBeCloseTo(25);
    expect(p![0]).toBeCloseTo(2);
    expect(p![2]).toBeCloseTo(102);
  });

  it('centres the drawing in the box', () => {
    const [p] = fitSignaturePaths([[0, 0, 200, 50]], box);
    // height 25 centred in 54
    expect(p![1]).toBeCloseTo((54 - 25) / 2);
    expect(p![3]).toBeCloseTo((54 + 25) / 2);
  });

  it('centres a single point', () => {
    expect(fitSignaturePaths([[5, 5]], box)).toEqual([[52, 27]]);
  });
});
