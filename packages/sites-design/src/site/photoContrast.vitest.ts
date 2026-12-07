import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Text auf Fotos (#6271): axe meldet ihn nur als „unentschieden“ (bgOverlap),
 * weil der Kontrast vom Bild abhängt. Gemessen wird deshalb der ungünstigste
 * Fall — ein rein weißes Foto unter der Abdunklung — gegen weißen Text.
 */
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const hexRgb = (hex: string): Rgb => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const overWhite = (fg: Rgb, alpha: number): Rgb =>
  fg.map((c) => c * alpha + 255 * (1 - alpha)) as Rgb;

describe('Text auf Fotos, ungünstigster Fall (weißes Foto)', () => {
  it('action tiles reach 3:1 for their large text', () => {
    const source = read('./sections/ActionsSection.tsx');
    const match = /after:bg-\[rgb\(0_0_0\/([\d.]+)\)\]/.exec(source);
    expect(match).not.toBeNull();
    expect(contrast(WHITE, overWhite([0, 0, 0], Number(match![1])))).toBeGreaterThanOrEqual(3);
  });

  it.each(
    [
      ...read('../styles/tokens.css').matchAll(
        /--site-palette-scrim:\s*color-mix\(in srgb, #([0-9a-f]{6}) (\d+)%, transparent\)/gi
      ),
    ].map((m) => [m[1]!, Number(m[2])] as const)
  )('the photo scrim #%s at %i%% keeps white text at 4.5:1', (hex, percent) => {
    expect(contrast(WHITE, overWhite(hexRgb(hex), percent / 100))).toBeGreaterThanOrEqual(4.5);
  });
});
