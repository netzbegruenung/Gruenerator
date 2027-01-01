import { describe, expect, it } from 'vitest';

import { classifyTone, samplePlacement, sideLuminance } from './photoTone';

const W = 10;
const H = 10;
const fill = (pixel: (x: number, y: number) => number) => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = pixel(x, y);
      data.set([v, v, v, 255], (y * W + x) * 4);
    }
  return data;
};

describe('photo tone', () => {
  it('classifies bright, dark and busy photos', () => {
    expect(classifyTone(0.7, 0.05)).toBe('hell');
    expect(classifyTone(0.45, 0.25)).toBe('hell');
    expect(classifyTone(0.45, 0.1)).toBe('mittel');
    expect(classifyTone(0.1, 0.05)).toBe('dunkel');
    expect(classifyTone(0.1, 0.3)).toBe('mittel');
    expect(classifyTone(0.35, 0.1)).toBe('mittel');
  });

  it('measures only the text side', () => {
    // Left half white, right half black.
    const img = fill((x) => (x < 5 ? 255 : 0));
    expect(sideLuminance(img, W, H, 'links').mean).toBeGreaterThan(0.5);
    expect(sideLuminance(img, W, H, 'rechts').mean).toBeLessThan(0.5);
    expect(
      sideLuminance(
        fill(() => 255),
        W,
        H,
        'unten'
      )
    ).toEqual({ mean: 1, stdev: 0 });
    expect(
      sideLuminance(
        fill((_, y) => (y < 4 ? 255 : 0)),
        W,
        H,
        'unten'
      ).mean
    ).toBeLessThan(0.2);
    expect(
      sideLuminance(
        fill((_, y) => (y < 4 ? 255 : 0)),
        W,
        H,
        'oben'
      ).mean
    ).toBeGreaterThan(0.5);
  });

  it('treats a mid-grey photo as mittel, not dunkel', () => {
    const { mean, stdev } = sideLuminance(
      fill(() => 128),
      W,
      H,
      'links'
    );
    expect(classifyTone(mean, stdev)).toBe('mittel');
  });

  it('reports a busy photo with a high spread', () => {
    const { stdev } = sideLuminance(
      fill((x, y) => ((x + y) % 2 ? 255 : 0)),
      W,
      H,
      'links'
    );
    expect(stdev).toBeGreaterThan(0.4);
  });
});

it('samples the photo where the composer moves it for the faces', () => {
  const wide = { width: 200, height: 100 };
  const face = { x: 0.8, y: 0.3, w: 0.1, h: 0.2 };
  const centred = samplePlacement(wide, 'unten', 68, null);
  const moved = samplePlacement(wide, 'unten', 68, { foto: 'x', aspekt: 2, gesicht: face });
  expect(centred.x).toBeCloseTo((54 - 136) / 2);
  // The person at the right edge pulls the crop there, the photo still covers.
  expect(moved.x).toBeLessThan(centred.x);
  expect(moved.x + moved.width).toBeGreaterThanOrEqual(54);
});
