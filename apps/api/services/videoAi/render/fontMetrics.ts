/**
 * Two numbers of a TrueType/OpenType font file that the caption layout needs:
 * libass sizes a font by its line height (ascent + descent, `hhea`), CSS by its
 * em, so the ASS `Fontsize` for a CSS size is `size * lineRatio`; and the width
 * of the space, to set the word gap the editor draws.
 */
import fs from 'node:fs';

export interface FontMetrics {
  /** (hhea ascender + descender) / units per em. */
  lineRatio: number;
  /**
   * (OS/2 winAscent + winDescent) / units per em: the height of the opaque box libass
   * draws behind a glyph run (`BorderStyle` 3), measured at 1.02 x `lineRatio` for this face.
   */
  cellRatio: number;
  /** Advance of U+0020 in em. */
  spaceEm: number;
}

/** Used when a file cannot be read: typical Latin text face. */
export const DEFAULT_FONT_METRICS: FontMetrics = { lineRatio: 1.2, cellRatio: 1.22, spaceEm: 0.25 };

const cache = new Map<string, FontMetrics>();

/** Advance width of the glyph for `code`, from a format 4 cmap; null when the font has none. */
function spaceGlyph(buf: Buffer, cmap: number, code: number): number | null {
  const count = buf.readUInt16BE(cmap + 2);
  for (let i = 0; i < count; i++) {
    const platform = buf.readUInt16BE(cmap + 4 + i * 8);
    const encoding = buf.readUInt16BE(cmap + 6 + i * 8);
    if (!((platform === 3 && encoding === 1) || platform === 0)) continue;
    const sub = cmap + buf.readUInt32BE(cmap + 8 + i * 8);
    if (buf.readUInt16BE(sub) !== 4) continue;
    const segs = buf.readUInt16BE(sub + 6) / 2;
    const ends = sub + 14;
    const starts = ends + segs * 2 + 2;
    const deltas = starts + segs * 2;
    const offsets = deltas + segs * 2;
    for (let s = 0; s < segs; s++) {
      if (buf.readUInt16BE(ends + s * 2) < code) continue;
      if (buf.readUInt16BE(starts + s * 2) > code) return null;
      const range = buf.readUInt16BE(offsets + s * 2);
      const delta = buf.readInt16BE(deltas + s * 2);
      if (range === 0) return (code + delta) & 0xffff;
      const at = offsets + s * 2 + range + (code - buf.readUInt16BE(starts + s * 2)) * 2;
      const glyph = buf.readUInt16BE(at);
      return glyph === 0 ? null : (glyph + delta) & 0xffff;
    }
  }
  return null;
}

export function readFontMetrics(file: string): FontMetrics {
  const hit = cache.get(file);
  if (hit) return hit;
  let metrics = DEFAULT_FONT_METRICS;
  try {
    const buf = fs.readFileSync(file);
    const tables = new Map<string, number>();
    for (let i = 0; i < buf.readUInt16BE(4); i++) {
      tables.set(buf.toString('latin1', 12 + i * 16, 16 + i * 16), buf.readUInt32BE(20 + i * 16));
    }
    const head = tables.get('head');
    const hhea = tables.get('hhea');
    const hmtx = tables.get('hmtx');
    const cmap = tables.get('cmap');
    const os2 = tables.get('OS/2');
    if (head === undefined || hhea === undefined) throw new Error('no head/hhea table');
    const upem = buf.readUInt16BE(head + 18);
    const lineRatio = (buf.readInt16BE(hhea + 4) - buf.readInt16BE(hhea + 6)) / upem;
    const cellRatio =
      os2 === undefined
        ? lineRatio
        : (buf.readUInt16BE(os2 + 74) + buf.readUInt16BE(os2 + 76)) / upem;
    let spaceEm = DEFAULT_FONT_METRICS.spaceEm;
    if (hmtx !== undefined && cmap !== undefined) {
      const glyph = spaceGlyph(buf, cmap, 0x20);
      const long = buf.readUInt16BE(hhea + 34);
      if (glyph !== null) {
        spaceEm = buf.readUInt16BE(hmtx + Math.min(glyph, long - 1) * 4) / upem;
      }
    }
    if (lineRatio > 0.5 && lineRatio < 3) metrics = { lineRatio, cellRatio, spaceEm };
  } catch {
    // keep the defaults
  }
  cache.set(file, metrics);
  return metrics;
}
