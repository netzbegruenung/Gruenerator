/** Grünerator brand palette (matches packages/ui chart.tsx). */
const GRUENERATOR_CHART_COLORS = [
  '#005538',
  '#57ab27',
  '#8AC9B0',
  '#46962b',
  '#e6007e',
  '#f5a623',
  '#2b6cb0',
];

const NEUTRAL_CHART_COLORS = ['#f5a623', '#2b9a8f', '#8a6bb8', '#c2557a', '#6c89a4', '#8cc4ea'];

const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'] as const;

/**
 * The `--primary-*` scale of a page that carries another product's look
 * (`<html data-product>`), or null on the Grünerator. Read as hex because Univer
 * and the chart images need literal colours.
 */
function productPrimary(): Record<(typeof SHADES)[number], string> | null {
  if (typeof document === 'undefined' || !document.documentElement.dataset['product']) return null;
  const style = getComputedStyle(document.documentElement);
  const entries = SHADES.map((s) => [s, style.getPropertyValue(`--primary-${s}`).trim()] as const);
  if (!entries.every(([, value]) => /^#[0-9a-f]{6}$/i.test(value))) return null;
  // `fromEntries` widens the keys to string; they are exactly SHADES.
  return Object.fromEntries(entries) as Record<(typeof SHADES)[number], string>;
}

export function sheetTheme<T extends { primary: object }>(theme: T): T {
  const primary = productPrimary();
  return primary ? { ...theme, primary: { ...theme.primary, ...primary } } : theme;
}

export function chartColors(): string[] {
  const primary = productPrimary();
  return primary ? [primary['600'], ...NEUTRAL_CHART_COLORS] : GRUENERATOR_CHART_COLORS;
}
