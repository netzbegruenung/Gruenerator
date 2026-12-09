import { WIDE_FORMATS, wideFormatIdSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { getBrandTheme } from '../brand/theme';

import { layoutTextLines } from './chromeParts';
import { composeBanner } from './composeBanner';
import { expectBrandFontsBound } from './fontRoleCheck';

/** Monospace stand-in: half the font size per character. */
const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const LOCALES = ['de-DE', 'de-AT'] as const;

describe('composeBanner', () => {
  for (const format of wideFormatIdSchema.options) {
    for (const locale of LOCALES) {
      it(`keeps every text of ${format} (${locale}) inside the page`, () => {
        const banner = composeBanner(format, locale, { measure });
        const { width, height } = WIDE_FORMATS[format];
        const [slide] = banner.slides;
        expect(banner.format).toBe(format);
        expect(banner.templateType).toBe(locale === 'de-AT' ? 'freeform-at' : 'freeform');
        expectBrandFontsBound(banner.slides, getBrandTheme(locale).fonts);

        expect(slide.additionalTexts.map((t) => t.id)).toEqual([
          'bn-dachzeile',
          'bn-headline',
          'bn-subline',
        ]);
        let previousBottom = 0;
        for (const text of slide.additionalTexts) {
          const lines = layoutTextLines(
            measure,
            text.text,
            text.width!,
            text.fontSize,
            text.fontFamily,
            text.fontStyle ?? 'normal',
            text.accent ?? null
          ).length;
          const bottom = text.y + lines * text.fontSize * (text.lineHeight ?? 1.2);
          expect(text.x).toBeGreaterThan(0);
          expect(text.x + text.width!).toBeLessThan(width);
          // Stacked without overlap, top to bottom.
          expect(text.y).toBeGreaterThanOrEqual(previousBottom);
          expect(bottom).toBeLessThanOrEqual(height);
          previousBottom = bottom;
        }
        // Every element is in the layer order exactly once.
        const ids = [...slide.additionalTexts, ...slide.assetInstances].map((e) => e.id);
        expect([...slide.layerOrder].sort()).toEqual([...ids].sort());
      });
    }
  }

  it('draws the flower only in Germany, the logo in both', () => {
    const assets = (locale: 'de-DE' | 'de-AT') =>
      composeBanner('newsletter-header', locale, { measure }).slides[0].assetInstances.map(
        (a) => a.id
      );
    expect(assets('de-DE')).toEqual(['bn-blume', 'bn-logo']);
    expect(assets('de-AT')).toEqual(['bn-logo']);
  });
});
