/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * Client-side share image: 1080x1350 PNG, saved or handed to the share sheet.
 */
import {
  COLORS,
  drawField,
  fitSize,
  HEIGHT,
  loadShareFonts,
  MARGIN,
  roundedRect,
  setFont,
  type ShareCard,
  WIDTH,
  wrapLines,
} from './share-kit';

const MAX_STATS = 4;

export function renderShareImage(canvas: HTMLCanvasElement, card: ShareCard): void {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  drawField(ctx);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  setFont(ctx, 34, 800);
  ctx.fillStyle = COLORS.accent;
  ctx.fillText(card.kicker.toUpperCase(), MARGIN, 130);

  let y = 190;
  setFont(ctx, 84, 800);
  ctx.fillStyle = COLORS.on;
  for (const line of wrapLines(ctx, card.headline, WIDTH - MARGIN * 2).slice(0, 3)) {
    ctx.fillText(line, MARGIN, y + 70);
    y += 96;
  }

  // One white-ish plate per number: value big, label under it.
  y += 50;
  const stats = card.stats.slice(0, MAX_STATS);
  const plateH = Math.min(190, (HEIGHT - y - 200) / Math.max(1, stats.length) - 20);
  for (const stat of stats) {
    roundedRect(ctx, MARGIN, y, WIDTH - MARGIN * 2, plateH, 36);
    ctx.fillStyle = COLORS.plate;
    ctx.fill();
    const size = fitSize(ctx, stat.value, WIDTH - MARGIN * 2 - 80, plateH * 0.52, 36);
    setFont(ctx, size, 800);
    ctx.fillStyle = COLORS.onPlate;
    ctx.fillText(stat.value, MARGIN + 40, y + plateH * 0.5);
    // Read at phone width in a feed, so the label cannot be fine print.
    setFont(ctx, 38, 600);
    ctx.fillText(stat.label, MARGIN + 40, y + plateH * 0.5 + 50);
    y += plateH + 20;
  }

  if (card.footnote) {
    setFont(ctx, 26, 600);
    ctx.fillStyle = COLORS.on;
    ctx.fillText(card.footnote, MARGIN, HEIGHT - 120);
  }
  setFont(ctx, 34, 800);
  ctx.fillStyle = COLORS.accent;
  ctx.fillText('gruenerator.eu', MARGIN, HEIGHT - 70);
}

/** Draws once fonts are ready, so the first image is not in the fallback face. */
export function renderShareImageWhenReady(canvas: HTMLCanvasElement, card: ShareCard): void {
  renderShareImage(canvas, card);
  void loadShareFonts().then(() => renderShareImage(canvas, card));
}

export function downloadShareImage(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}

/** Web Share API with the image as a file where supported; resolves false when unavailable or cancelled. */
export function shareImage(
  canvas: HTMLCanvasElement,
  title: string,
  filename: string,
  url?: string
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share) return Promise.resolve(false);
  return new Promise((resolve) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return resolve(false);
      try {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] }))
          await navigator.share({ files: [file], title, url });
        else await navigator.share({ title, url });
        resolve(true);
      } catch {
        resolve(false);
      }
    }, 'image/png');
  });
}
