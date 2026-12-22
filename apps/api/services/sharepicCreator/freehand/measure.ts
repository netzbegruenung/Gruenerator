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

export async function measureSlide(
  texts: readonly CanvasRenderText[],
  bare: Buffer,
  height: number
): Promise<string[]> {
  const lines: Line[] = texts.flatMap((t) =>
    t.boxes.map((box) => ({
      text: t.text.trim().slice(0, 40),
      color: t.color,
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
    const ink = luminance(l.color);
    const c = core(l);
    let bad = 0;
    let n = 0;
    for (let y = Math.max(0, Math.round(c.y0)); y < Math.min(height, c.y1); y += 4)
      for (let x = Math.max(0, Math.round(c.x0)); x < Math.min(FREEHAND_WIDTH, c.x1); x += 4) {
        const o = (y * info.width + x) * 3;
        n++;
        const ground = luminance([px[o]!, px[o + 1]!, px[o + 2]!]);
        if (contrastRatio(ink, ground) < (l.size >= 32 ? 3 : 4.5)) bad++;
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
