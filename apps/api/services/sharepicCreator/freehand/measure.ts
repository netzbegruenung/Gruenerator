/** What a measurement can tell about a drawn slide: edges, overlaps, size, contrast. */
import sharp from 'sharp';

import { FREEHAND_WIDTH } from './brief.js';
import { contrastRatio, luminance } from './page.js';

import type { CanvasRenderText } from '@gruenerator/contracts';

interface Line {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: [number, number, number];
  alpha: number;
  size: number;
  block: number;
}

/** Line boxes are taller than their letters: compare the middle of each. */
const core = (l: Line) => ({
  x0: l.x + 4,
  x1: l.x + l.w - 4,
  y0: l.y + l.h * 0.25,
  y1: l.y + l.h * 0.8,
});

/**
 * Texts the browser laid out but nobody can see: behind another element, cut off
 * by a parent, or in the colour of the ground. The slide with and without its
 * letters must differ at both ends of every line. A line cut through its
 * middle is left to the vision check.
 */
export async function hiddenTexts(
  texts: readonly CanvasRenderText[],
  image: Buffer,
  bare: Buffer
): Promise<string[]> {
  const raw = (png: Buffer) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [{ data: a, info }, { data: b }] = await Promise.all([raw(image), raw(bare)]);
  const inked = (x0: number, x1: number, y0: number, y1: number) => {
    let n = 0;
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(info.height, y1); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(info.width, x1); x++) {
        const o = (y * info.width + x) * 3;
        const d = [0, 1, 2].reduce((sum, i) => sum + Math.abs(a[o + i]! - b[o + i]!), 0);
        if (d > 24 && ++n >= 3) return true;
      }
    return false;
  };
  return texts
    .filter((t) =>
      t.boxes.some(({ x, y, w, h }) => {
        // Two letters wide, so a trailing space is no gap.
        const end = Math.min(w, t.size * 2);
        return !inked(x, x + end, y, y + h) || !inked(x + w - end, x + w, y, y + h);
      })
    )
    .map((t) => t.text.trim());
}

export async function measureSlide(
  texts: readonly CanvasRenderText[],
  bare: Buffer,
  height: number
): Promise<string[]> {
  const lines: Line[] = texts.flatMap((t) =>
    t.boxes.map((box) => ({
      text: t.text.trim().slice(0, 40),
      color: t.color,
      alpha: t.alpha,
      size: t.size,
      block: t.block,
      ...box,
    }))
  );
  const out: string[] = [];
  const cut = lines.filter(
    (l) =>
      l.x < 20 ||
      l.x + l.w > FREEHAND_WIDTH - 20 ||
      l.y + l.h * 0.15 < 10 ||
      l.y + l.h * 0.85 > height - 10
  );
  if (cut.length) out.push(`Text läuft aus dem Bild oder klebt am Rand: „${cut[0]!.text}“`);
  const low = lines.find((l) => !cut.includes(l) && l.y + l.h * 0.85 > height - 210 && l.x < 300);
  if (low) out.push(`Text liegt im Logo-Bereich unten links: „${low.text}“`);
  outer: for (const [i, a] of lines.entries())
    for (const b of lines.slice(i + 1)) {
      const [p, q] = [core(a), core(b)];
      const across = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
      if (across > 8 && Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) > 6) {
        out.push(`Text überlappt Text: „${a.text}“ und „${b.text}“`);
        break outer;
      }
      // Headline and copy that touch.
      const gap = Math.max(p.y0, q.y0) - Math.min(p.y1, q.y1);
      if (
        a.block !== b.block &&
        Math.max(a.size, b.size) > 1.6 * Math.min(a.size, b.size) &&
        across > 40 &&
        gap < 24
      ) {
        out.push(`Text klebt am Text: „${a.text}“ und „${b.text}“, setze mindestens 30 px Abstand`);
        break outer;
      }
    }
  const small = lines.find((l) => l.size < 28);
  if (small) out.push(`Schrift zu klein (${Math.round(small.size)} px): „${small.text}“`);
  const { data: px, info } = await sharp(bare)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (const l of lines) {
    const c = core(l);
    let bad = 0;
    let n = 0;
    for (let y = Math.max(0, Math.round(c.y0)); y < Math.min(height, c.y1); y += 4)
      for (let x = Math.max(0, Math.round(c.x0)); x < Math.min(FREEHAND_WIDTH, c.x1); x += 4) {
        const o = (y * info.width + x) * 3;
        n++;
        const ground = [px[o]!, px[o + 1]!, px[o + 2]!];
        const ink = l.color.map((v, i) => v * l.alpha + ground[i]! * (1 - l.alpha));
        if (contrastRatio(luminance(ink), luminance(ground)) < (l.size >= 32 ? 3 : 4.5)) bad++;
      }
    if (n && bad / n > 0.12) {
      out.push(
        `Zu wenig Kontrast hinter „${l.text}“ (${Math.round((bad / n) * 100)} % der Fläche)`
      );
      break;
    }
  }
  return out;
}
