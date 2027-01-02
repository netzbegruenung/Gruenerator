import { describe, expect, it } from '@jest/globals';

import { colors, darkTheme, lightTheme } from './colors';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const GREEN_TEXT = ['textGreen', 'link'] as const;
const SURFACES = ['background', 'backgroundAlt', 'backgroundSand', 'surface', 'card'] as const;

describe.each([
  ['light', lightTheme],
  ['dark', darkTheme],
] as const)('%s theme', (_name, theme) => {
  it.each(GREEN_TEXT.flatMap((t) => SURFACES.map((s) => [t, s] as const)))(
    '%s on %s reaches 4.5:1',
    (text, surface) => {
      expect(ratio(theme[text], theme[surface])).toBeGreaterThanOrEqual(4.5);
    }
  );

  // Input fields are filled with buttonBackground; their placeholder is textSecondary (#6271).
  it.each(['text', 'textSecondary'] as const)('%s on buttonBackground reaches 4.5:1', (text) => {
    expect(ratio(theme[text], theme.buttonBackground)).toBeGreaterThanOrEqual(4.5);
  });
});

// The Friends page and its cards (`PAGE` in app/(focused)/friends.tsx).
it.each([
  [lightTheme.eucalyptus, '#ffffff'],
  [darkTheme.eucalyptus, '#2a302d'],
])('eucalyptus %s on a Friends card %s reaches 4.5:1', (text, card) => {
  expect(ratio(text, card)).toBeGreaterThanOrEqual(4.5);
});

it('keeps the palette the ratios are computed from', () => {
  expect(colors.primary[300]).toBe('#8AC9B0');
});
