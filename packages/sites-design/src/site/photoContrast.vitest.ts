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

describe('Hero mit Spruch, ungünstigster Fall (weißes Foto)', () => {
  const tokens = read('../styles/tokens.css');
  const alpha = (name: string) => {
    const match = new RegExp(`--${name}:\\s*([\\d.]+);`).exec(tokens);
    expect(match, name).not.toBeNull();
    return Number(match![1]);
  };
  const palette = (name: string) =>
    [...tokens.matchAll(new RegExp(`--site-palette-${name}:\\s*#([0-9a-f]{6});`, 'gi'))].map((m) =>
      hexRgb(m[1]!)
    );

  const scrim = /--site-hero-scrim-rgb:\s*(\d+) (\d+) (\d+);/
    .exec(tokens)!
    .slice(1)
    .map(Number) as Rgb;

  it('the scrim behind the claim keeps the large claim and its highlight at 3:1', () => {
    const ground = overWhite(scrim, alpha('site-hero-scrim-large'));
    expect(contrast(WHITE, ground)).toBeGreaterThanOrEqual(3);
    const highlights = palette('highlight');
    expect(highlights).toHaveLength(2);
    for (const colour of highlights) expect(contrast(colour, ground)).toBeGreaterThanOrEqual(3);
  });

  it('the scrim behind the full-photo hero text keeps the tagline at 4.5:1 (#6528)', () => {
    // `vollbild` without a claim: greeting and tagline (body size) sit on the `text` scrim.
    const ground = overWhite(scrim, alpha('site-hero-scrim-text'));
    expect(contrast(WHITE, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it('the band under the header keeps its small text at 4.5:1', () => {
    const ground = overWhite(scrim, alpha('site-hero-header-scrim'));
    expect(contrast(WHITE, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it('the sunflower stands free on the band at 3:1, as a graphic needs', () => {
    const ground = overWhite(scrim, alpha('site-hero-header-scrim'));
    const yellow = /SUNFLOWER_YELLOW = 'site:text-\[#([0-9a-f]{6})\]'/.exec(
      read('./SiteHeader.tsx')
    );
    expect(yellow).not.toBeNull();
    expect(contrast(hexRgb(yellow![1]!), ground)).toBeGreaterThanOrEqual(3);
  });

  it('the card keeps white text at 4.5:1 and the highlight at 3:1 in both countries', () => {
    const deep = palette('deep');
    const highlights = palette('highlight');
    expect(deep).toHaveLength(2);
    deep.forEach((card, i) => {
      expect(contrast(WHITE, card)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(highlights[i]!, card)).toBeGreaterThanOrEqual(3);
    });
  });
});

describe('Visitenkarte „Bild“, ungünstigster Fall (weißes Foto)', () => {
  const tokens = read('../styles/tokens.css');
  const css = read('../styles/format-cards.css');

  const all = (pattern: RegExp, source: string) => [...source.matchAll(pattern)].map((m) => m[1]!);
  const tanne = all(/--site-format-tanne:\s*#([0-9a-f]{6});/gi, tokens).map(hexRgb);
  const alphas = (name: string) =>
    all(new RegExp(`--site-format-${name}:\\s*([\\d.]+);`, 'g'), tokens).map(Number);

  it.each(['scrim-text', 'glass'])('%s keeps white text at 4.5:1 in both countries', (name) => {
    const values = alphas(name);
    expect(tanne).toHaveLength(2);
    expect(values).toHaveLength(2);
    values.forEach((alpha, i) =>
      expect(contrast(WHITE, overWhite(tanne[i]!, alpha))).toBeGreaterThanOrEqual(4.5)
    );
  });

  it('the block beside the photo on a wide screen keeps white text at 4.5:1', () => {
    const alpha = Number(/background: color-mix\([^)]*\) (\d+)%/.exec(css)?.[1]) / 100;
    for (const ground of tanne)
      expect(contrast(WHITE, overWhite(ground, alpha))).toBeGreaterThanOrEqual(4.5);
  });

  it('the text of the block starts no higher than that stop of the gradient', () => {
    const stop = /var\(--site-format-scrim-text\)[^;]*?\)\s+([\d.]+)rem/.exec(css);
    const start = /\.site-bild-text\s*\{[^}]*?padding:\s*([\d.]+)rem/.exec(css);
    expect(Number(start?.[1])).toBeGreaterThanOrEqual(Number(stop?.[1]));
  });
});
