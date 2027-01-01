import { readFileSync } from 'node:fs';

import { SITE_IMAGE_FOCUS_STEPS } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

const baseCss = readFileSync(new URL('./base.css', import.meta.url), 'utf8');

describe('base.css', () => {
  it('defines all 25 focus classes', () => {
    const found = [
      ...baseCss.matchAll(
        /\.site-focus-(\d+)-(\d+)\s*\{\s*object-position:\s*(\d+)% (\d+)%;\s*\}/g
      ),
    ];
    expect(found).toHaveLength(25);
    for (const x of SITE_IMAGE_FOCUS_STEPS) {
      for (const y of SITE_IMAGE_FOCUS_STEPS) {
        expect(found.some((m) => m.slice(1).join(',') === `${x},${y},${x},${y}`)).toBe(true);
      }
    }
  });

  it('keeps a neutral dark area behind a contact or hero-image photo while the image loads or fails', () => {
    expect(baseCss).toMatch(
      /\[data-block-type='contact'\]\[data-ground='photo'\],\s*\[data-block-type='heroImage'\]\[data-ground='photo'\]\s*\{\s*background-color:\s*rgb\(0 0 0 \/ 60%\);/
    );
  });

  it.each([
    ['.site-hero-scrim', 'var(--site-hero-scrim-alpha)'],
    ['.site-hero-header-scrim', 'var(--site-hero-header-scrim)'],
  ])('%s keeps the full alpha under the text, then eases out to transparent', (rule, alpha) => {
    const body = new RegExp(
      `\\${rule}\\s*\\{\\s*background-image:\\s*linear-gradient\\(([^;]*)\\);`
    ).exec(baseCss)?.[1];
    expect(body, rule).toBeDefined();
    const stops = body!.split(/,\s*(?=rgb|transparent)/).slice(1);
    // The text sits on the plain alpha; every later stop is a falling fraction of it.
    expect(stops[0]).toContain(`/ ${alpha})`);
    const factors = stops.slice(1, -1).map((stop) => Number(/\* ([\d.]+)\)\)/.exec(stop)?.[1]));
    expect(factors.length).toBeGreaterThanOrEqual(3);
    expect(factors.every((f) => f > 0 && f < 1)).toBe(true);
    expect(factors).toEqual([...factors].sort((a, b) => b - a));
    expect(stops.at(-1)?.trim()).toBe('transparent');
  });
});
