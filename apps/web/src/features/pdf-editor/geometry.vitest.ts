import { describe, expect, it } from 'vitest';

import {
  pageCenterBox,
  screenDeltaToPage,
  toPageSpace,
  toScreenSpace,
  type PdfPageView,
} from './geometry';

const rotations = [0, 90, 180, 270] as const;

describe('geometry', () => {
  it.each(rotations)('round-trips a point at %i degrees and scale 1.5', (rotation) => {
    const view: PdfPageView = { width: 595, height: 842, rotation, scale: 1.5 };
    for (const p of [
      { x: 0, y: 0 },
      { x: 123.45, y: 678.9 },
      { x: 595, y: 842 },
    ]) {
      const back = toPageSpace(toScreenSpace(p, view), view);
      expect(back.x).toBeCloseTo(p.x, 2);
      expect(back.y).toBeCloseTo(p.y, 2);
    }
  });

  it('maps the screen origin of a 90 degree page of 595x842 to (0, 842)', () => {
    const view: PdfPageView = { width: 595, height: 842, rotation: 90, scale: 1 };
    const p = toPageSpace({ x: 0, y: 0 }, view);
    expect(p.x).toBeCloseTo(0, 5);
    expect(p.y).toBeCloseTo(842, 5);
  });

  it('turns a screen movement to the right into a page movement per rotation', () => {
    const at = (rotation: PdfPageView['rotation']) =>
      screenDeltaToPage(10, 0, { width: 595, height: 842, rotation, scale: 1 });
    expect(at(0)).toEqual({ x: 10, y: 0 });
    expect(at(90).y).toBeCloseTo(-10, 5);
    expect(at(180).x).toBeCloseTo(-10, 5);
    expect(at(270).y).toBeCloseTo(10, 5);
  });
});

describe('pageCenterBox', () => {
  it('centres a box and clamps it to the page', () => {
    expect(pageCenterBox({ width: 600, height: 800 }, 120, 24)).toEqual({
      x: 240,
      y: 388,
      w: 120,
      h: 24,
    });
    expect(pageCenterBox({ width: 100, height: 50 }, 120, 24)).toMatchObject({ x: 0, w: 100 });
  });
});
