/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * Canvas kit for the share images: a flat Grünerator-green field with the
 * logo gear, Raleway type, big numbers. Uses only basic 2D calls so it also runs against minimal
 * test contexts.
 */
import { GEAR_PATH, GEAR_VIEWBOX } from '../engine/gear';

export const WIDTH = 1080;
export const HEIGHT = 1350;
export const MARGIN = 80;

/** Same tokens as wrapped.css. Contrast: sand on ink 11.81, mint on ink 9.10, ink on sand 11.81. */
export const COLORS = {
  bg: '#123624',
  on: '#F5F1E9',
  accent: '#B1E0C9',
  plate: '#F5F1E9',
  onPlate: '#123624',
  /** The gear, as in the logo. Decoration only. */
  shape: '#008939',
} as const;

export interface ShareStat {
  value: string;
  label: string;
}

/** What one share image shows: a handful of a story's numbers. */
export interface ShareCard {
  kicker: string;
  headline: string;
  stats: ShareStat[];
  footnote?: string;
}

const FONT = 'Raleway, "Segoe UI", sans-serif';
let fontsPromise: Promise<void> | null = null;

/** Canvas never triggers font loading itself: load explicitly, fall back to system fonts on failure. */
export function loadShareFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
  fontsPromise ??= Promise.all(
    ['800 80px Raleway', '600 30px Raleway'].map((font) =>
      document.fonts.load(font, 'AÄÖÜäöüß0123456789').catch(() => [])
    )
  ).then(
    () => undefined,
    () => undefined
  );
  return fontsPromise;
}

export function setFont(ctx: CanvasRenderingContext2D, size: number, weight = 800): void {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

/** Largest size in [min,start] (step 4) at which `text` fits `maxWidth`. */
export function fitSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  start: number,
  min: number,
  weight = 800
): number {
  let size = start;
  while (size > min) {
    setFont(ctx, size, weight);
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 4;
  }
  return size;
}

export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth || !line) line = test;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/** Draws the logo gear with its top-left corner at (x, y), `size` px wide. */
function drawGear(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const scale = size / GEAR_VIEWBOX.size;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-GEAR_VIEWBOX.x, -GEAR_VIEWBOX.y);
  ctx.fill(new Path2D(GEAR_PATH));
  ctx.restore();
}

/** Flat field plus the logo gear cut off at the bottom-right corner, below the stat plates (they end 200 px above the bottom). */
export function drawField(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = COLORS.shape;
  // Minimal test contexts have no Path2D; the field stays flat there.
  if (typeof Path2D === 'function') drawGear(ctx, WIDTH - 300, HEIGHT - 200, 460);
}
