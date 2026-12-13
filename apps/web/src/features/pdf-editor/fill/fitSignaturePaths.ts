const PADDING = 2;

/**
 * Fits drawn strokes (flat x,y pairs, any origin) into a field box: aspect
 * ratio kept, centred, 2 pt padding. Returns box-local top-left points, the
 * convention of the server exporter.
 */
export function fitSignaturePaths(paths: number[][], box: { w: number; h: number }): number[][] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of paths) {
    for (let i = 0; i + 1 < p.length; i += 2) {
      xs.push(p[i]!);
      ys.push(p[i + 1]!);
    }
  }
  if (xs.length === 0) return [];
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const dw = Math.max(...xs) - minX;
  const dh = Math.max(...ys) - minY;
  const availW = Math.max(0, box.w - 2 * PADDING);
  const availH = Math.max(0, box.h - 2 * PADDING);
  const scale = Math.min(dw > 0 ? availW / dw : Infinity, dh > 0 ? availH / dh : Infinity);
  const k = Number.isFinite(scale) ? scale : 1;
  const offX = (box.w - dw * k) / 2;
  const offY = (box.h - dh * k) / 2;
  const round = (v: number) => Math.round(v * 100) / 100;
  return paths.map((p) =>
    p.map((v, i) => round(i % 2 === 0 ? offX + (v - minX) * k : offY + (v - minY) * k))
  );
}
