import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BLOOM_FLOWERS, SharepicBloom } from './SharepicBloom';
import { BLOOM_STROKES } from './sharepicBloomPaths';

describe('SharepicBloom', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });
  afterEach(() => vi.useRealTimers());

  it('groups every stroke into exactly one of 8 flowers with distinct periods', () => {
    expect(BLOOM_FLOWERS).toHaveLength(8);
    expect(BLOOM_FLOWERS.reduce((n, f) => n + f.strokes.length, 0)).toBe(BLOOM_STROKES.length);
    expect(new Set(BLOOM_FLOWERS.map((f) => f.periodS)).size).toBe(8);
    for (const f of BLOOM_FLOWERS) {
      expect(f.periodS).toBeGreaterThanOrEqual(8);
      expect(f.periodS).toBeLessThanOrEqual(15);
    }
  });

  it('never resets the whole picture: one flower redraws while the others stay mounted', () => {
    const { container } = render(<SharepicBloom anchor="m-1" />);
    const before = [...container.querySelectorAll('g.bloom-flower')];
    expect(before).toHaveLength(8);
    const shortest = Math.min(...BLOOM_FLOWERS.map((f) => f.periodS));
    act(() => {
      vi.advanceTimersByTime(shortest * 1000 + 50);
    });
    const after = [...container.querySelectorAll('g.bloom-flower')];
    const replaced = after.filter((g, i) => g !== before[i]);
    expect(replaced.length).toBeGreaterThan(0);
    expect(replaced.length).toBeLessThan(8);
    expect(container.querySelectorAll('path.bloom-stroke')).toHaveLength(BLOOM_STROKES.length);
  });

  it('joins at the phase of the shared start time', () => {
    const first = render(<SharepicBloom anchor="m-2" />);
    const fresh = first.container.querySelector<SVGPathElement>('path.bloom-stroke')!;
    const freshDelay = parseFloat(fresh.style.animationDelay);
    first.unmount();
    vi.advanceTimersByTime(3000);
    const second = render(<SharepicBloom anchor="m-2" />);
    const joined = second.container.querySelector<SVGPathElement>('path.bloom-stroke')!;
    expect(parseFloat(joined.style.animationDelay)).toBeCloseTo(freshDelay - 3, 3);
  });
});
