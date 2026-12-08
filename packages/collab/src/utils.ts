export const COLLABORATION_COLORS = [
  '#FF6B6B',
  '#4ECDC4',
  '#45B7D1',
  '#FFA07A',
  '#98D8C8',
  '#F7DC6F',
  '#BB8FCE',
  '#85C1E2',
  '#F8B739',
  '#52B788',
];

export function generateUserColor(): string {
  return COLLABORATION_COLORS[Math.floor(Math.random() * COLLABORATION_COLORS.length)]!;
}

const DARK_TEXT = '#1a1a1a';
const LIGHT_TEXT = '#ffffff';

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return (
    0.2126 * channel(parseInt(full.slice(0, 2), 16)) +
    0.7152 * channel(parseInt(full.slice(2, 4), 16)) +
    0.0722 * channel(parseInt(full.slice(4, 6), 16))
  );
}

/**
 * Whichever of near-black and white reads better on a collaborator colour
 * (WCAG 1.4.3). The colours are pastels: white on them is 1.6:1 to 3.1:1.
 * Same rule as `readableTextOn` in apps/web boards `utils/labelColor.ts` (a
 * package cannot import from an app; a test keeps the two equal).
 */
export function readableTextOn(background: string): string {
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(background)) return LIGHT_TEXT;
  const l = luminance(background);
  const withDark = (l + 0.05) / (luminance(DARK_TEXT) + 0.05);
  const withLight = 1.05 / (l + 0.05);
  return withDark >= withLight ? DARK_TEXT : LIGHT_TEXT;
}
