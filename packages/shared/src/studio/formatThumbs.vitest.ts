import { describe, expect, it } from 'vitest';

import { FORMAT_THUMBS, THUMB_PALETTES, thumbColor, type ThumbLocale } from './formatThumbs';
import { STUDIO_FORMATS } from './formats';

describe('FORMAT_THUMBS', () => {
  it('draws every format of the strip', () => {
    for (const f of STUDIO_FORMATS) expect(FORMAT_THUMBS[f.id].shapes.length).toBeGreaterThan(0);
  });

  it('draws each format in its own proportions', () => {
    for (const f of STUDIO_FORMATS) {
      const d = FORMAT_THUMBS[f.id];
      expect(d.width / d.height, f.id).toBeCloseTo(f.ratio[0] / f.ratio[1], 1);
    }
  });

  it('resolves every colour in both palettes', () => {
    for (const locale of ['de-DE', 'de-AT'] as ThumbLocale[]) {
      for (const d of Object.values(FORMAT_THUMBS)) {
        for (const s of d.shapes) {
          for (const c of [s.fill, s.stroke]) {
            if (c)
              expect(thumbColor(c, THUMB_PALETTES[locale])).toMatch(/^(#[0-9A-Fa-f]{3,6}|none)$/);
          }
        }
      }
    }
  });

  it('keeps the CD colours', () => {
    expect(THUMB_PALETTES['de-DE'].dark).toBe('#005538');
    expect(THUMB_PALETTES['de-AT'].dark).toBe('#257639');
  });
});
