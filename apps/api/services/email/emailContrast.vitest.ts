import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * WCAG 1.4.3 für die E-Mail-Vorlagen (#6271). Die Mails tragen ihre Farben
 * inline, kein Browser-Lauf misst sie. Der Wächter liest deshalb den Quelltext:
 * jede Textfarbe muss auf dem dunkelsten hellen Hintergrund, der in den
 * Vorlagen vorkommt, 4,5:1 erreichen. Weißer Text steht nur auf den
 * Primärgrün-Knöpfen und ist ausgenommen.
 */
const source = readFileSync(fileURLToPath(new URL('./templates.ts', import.meta.url)), 'utf8');

function expand(hex: string): string {
  const h = hex.replace('#', '').toLowerCase();
  return h.length === 3 ? [...h].map((c) => c + c).join('') : h;
}

function luminance(hex: string): number {
  const h = expand(hex);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const hexes = (pattern: RegExp) => [...source.matchAll(pattern)].map((m) => `#${expand(m[1]!)}`);

const textColors = [...new Set(hexes(/(?:^|[;"'\s])color:\s*#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g))];
const lightBackgrounds = hexes(/background-color:\s*#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g).filter(
  (hex) => luminance(hex) > 0.7
);
const darkestLight = lightBackgrounds.sort((a, b) => luminance(a) - luminance(b))[0]!;

describe('E-Mail-Vorlagen: Textkontrast', () => {
  it('finds the colours it checks', () => {
    expect(textColors.length).toBeGreaterThan(5);
    expect(darkestLight).toBeDefined();
  });

  it.each(textColors.filter((c) => c !== '#ffffff'))(
    '%s reaches 4.5:1 on the darkest light background',
    (color) => {
      expect(contrast(color, darkestLight)).toBeGreaterThanOrEqual(4.5);
    }
  );
});
