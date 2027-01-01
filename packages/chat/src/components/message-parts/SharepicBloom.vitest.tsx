import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BLOOM_STROKE_LENGTHS } from '../../lib/sharepicBloomLengths';
import { BLOOM_STROKES } from '../../lib/sharepicBloomPaths';

import { BLOOM_FLOWERS, SharepicBloom } from './SharepicBloom';

const START = 1_000_000;
// Sunflower, the longest-lived flower; the group with key '' has no transform.
const SUN = BLOOM_FLOWERS.find((f) => f.key === '')!;
const SUN_MS = SUN.periodS * 1000;

const sunGroup = (c: HTMLElement) =>
  [...c.querySelectorAll<SVGGElement>('g.bloom-flower')].find((g) =>
    g.querySelector('.bloom-tint')
  )!;
/** Draw delay of the sunflower's earliest stroke, in seconds. */
const sunDelay = (c: HTMLElement) =>
  Math.min(
    ...[...sunGroup(c).querySelectorAll<SVGPathElement>('path.bloom-stroke')].map((p) =>
      parseFloat(p.style.animationDelay)
    )
  );

function setReducedMotion(on: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: on && q.includes('reduce'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

describe('SharepicBloom', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    setReducedMotion(false);
    // jsdom reports hidden documents by default.
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('groups every stroke into exactly one of 8 flowers with distinct periods', () => {
    expect(BLOOM_FLOWERS).toHaveLength(8);
    expect(BLOOM_FLOWERS.reduce((n, f) => n + f.strokes.length, 0)).toBe(BLOOM_STROKES.length);
    expect(new Set(BLOOM_FLOWERS.map((f) => f.periodS)).size).toBe(8);
    for (const f of BLOOM_FLOWERS) {
      expect(f.periodS).toBeGreaterThanOrEqual(8);
      expect(f.periodS).toBeLessThanOrEqual(15);
    }
  });

  it('has one positive path length per stroke, for the app renderer', () => {
    expect(BLOOM_STROKE_LENGTHS).toHaveLength(BLOOM_STROKES.length);
    expect(BLOOM_STROKE_LENGTHS.every((length) => length > 0)).toBe(true);
    for (const f of BLOOM_FLOWERS) expect(f.lengths).toHaveLength(f.strokes.length);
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

  it('a bloom mounted at t=20s continues where one mounted at t=0 and advanced 20s is', () => {
    const first = render(<SharepicBloom anchor="m-2" />);
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    const late = render(<SharepicBloom anchor="m-2" />);
    const delays = (c: HTMLElement) =>
      [...c.querySelectorAll('g.bloom-flower')].map((g) =>
        [...g.querySelectorAll<SVGElement>('path.bloom-stroke')].map((p) =>
          parseFloat(p.style.animationDelay)
        )
      );
    const advanced = delays(first.container);
    const mounted = delays(late.container);
    BLOOM_FLOWERS.forEach((flower, i) => {
      // Every period is below 20 s, so each flower of the first bloom was remounted at a
      // boundary with phase 0 and has run (20 s mod period) since; the late mount starts
      // that far into the cycle at once.
      const ranS = (20_000 % (flower.periodS * 1000)) / 1000;
      mounted[i].forEach((delay, j) => expect(delay).toBeCloseTo(advanced[i][j] - ranS, 2));
    });
  });

  it('later generations draw from their own start (phase after a remount)', () => {
    const { container } = render(<SharepicBloom anchor="m-3" />);
    expect(sunDelay(container)).toBeCloseTo(SUN.firstDelayS, 3);
    act(() => {
      vi.advanceTimersByTime(SUN_MS);
    });
    // Generation 1 begins exactly at its boundary: the earliest stroke starts at 0 s.
    expect(sunDelay(container)).toBeCloseTo(0, 3);
  });

  it.each([1.5, 2.5, 7.25])(
    'a late timer (clock jumps %s periods) lands on the right generation and phase',
    (periods) => {
      const { container } = render(<SharepicBloom anchor={`m-4-${periods}`} />);
      // The clock moves on while the pending timers have not fired, like a throttled tab.
      vi.setSystemTime(START + SUN_MS * periods);
      act(() => {
        vi.runOnlyPendingTimers();
      });
      const locS = ((Date.now() - START) % SUN_MS) / 1000;
      expect(locS).toBeGreaterThan(1);
      // Earliest stroke: firstDelay - lead (= firstDelay in generation >= 1) - locS.
      expect(sunDelay(container)).toBeCloseTo(-locS, 1);
    }
  );

  it('clears its timers on unmount', () => {
    const { unmount } = render(<SharepicBloom anchor="m-6" />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('schedules no timers under reduced motion', () => {
    setReducedMotion(true);
    render(<SharepicBloom anchor="m-7" />);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pauses timers while the tab is hidden and resumes from the clock when visible', () => {
    let hidden = true;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    const { container } = render(<SharepicBloom anchor="m-8" />);
    expect(vi.getTimerCount()).toBe(0);
    vi.setSystemTime(START + SUN_MS + 4_000);
    hidden = false;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => {
      vi.runOnlyPendingTimers();
    });
    const locS = ((Date.now() - START) % SUN_MS) / 1000;
    expect(sunDelay(container)).toBeCloseTo(-locS, 1);
  });
});
