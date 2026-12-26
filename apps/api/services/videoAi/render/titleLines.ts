/**
 * Where a title on screen breaks. Both text layers (the editor's and the
 * renderer's) fit the font to the longest line and never break a line
 * themselves, so a title left in one line comes out tiny. The timeline carries
 * the broken text, so preview and export show the same lines.
 */
import { VIDEO_AI_LAYOUT, type VideoAiEdl } from '@gruenerator/contracts';

const LINE_HEIGHT = 1.15;
const MAX_LINES = 4;

/** Editor text layer: font size fitted into the box (its padding maths reads `em` as 0). */
export function fitFontSize(content: string, box: { width: number; height: number }): number {
  const lines = content.split('\n');
  const maxLen = Math.max(...lines.map((l) => l.length));
  if (!content.trim() || maxLen === 0) return Math.min(48, box.height * 0.6);
  const availW = Math.max(20, box.width);
  const availH = Math.max(20, box.height);
  let size = Math.min(availH / lines.length / LINE_HEIGHT, availW / (maxLen * 0.5));
  size *= 0.95;
  if (maxLen > 40) size *= Math.max(0.85, 1 - (maxLen - 40) / 200);
  if (lines.length > 4) size *= Math.max(0.9, 1 - (lines.length - 4) * 0.02);
  if (box.width < 60 || box.height < 20) size *= 0.9;
  const min = Math.max(8, Math.min(16, box.height * 0.1));
  const max = Math.min(box.height * 0.8, box.width * 0.15, 200);
  return Math.max(min, Math.min(size, max));
}

function wrap(words: readonly string[], width: number): string[] {
  const lines: string[] = [];
  for (const word of words) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines;
}

/** The breaks that allow the largest type; a tie goes to fewer lines. */
export function breakTitle(text: string, box: { width: number; height: number }): string {
  const words = text.split(/\s+/).filter(Boolean);
  const plain = words.join(' ');
  let best = plain;
  for (let width = plain.length; width >= Math.max(0, ...words.map((w) => w.length)); width--) {
    const lines = wrap(words, width);
    if (lines.length > MAX_LINES) break;
    const candidate = lines.join('\n');
    // Under half a pixel is not a larger title, only a restless one.
    if (fitFontSize(candidate, box) > fitFontSize(best, box) + 0.5) best = candidate;
  }
  return best;
}

const CANVAS: Record<VideoAiEdl['format'], { width: number; height: number }> = {
  '9:16': { width: 1080, height: 1920 },
  '4:5': { width: 1080, height: 1350 },
  '1:1': { width: 1080, height: 1080 },
  '16:9': { width: 1920, height: 1080 },
};

export function withTitleLines(edl: VideoAiEdl): VideoAiEdl {
  const canvas = CANVAS[edl.format];
  return {
    ...edl,
    overlays: edl.overlays.map((o) => {
      if (o.kind !== 'titel') return o;
      const { width, height } = VIDEO_AI_LAYOUT[o.preset];
      const box = { width: width * canvas.width, height: height * canvas.height };
      return { ...o, text: breakTitle(o.text, box) };
    }),
  };
}
