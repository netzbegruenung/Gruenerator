import type { PdfBox } from '@gruenerator/contracts';

/**
 * `width`/`height` are the UNROTATED page size in PDF points (origin top-left);
 * `scale` is css pixels per point. Screen space is the rotated, scaled sheet.
 * Rotation is clockwise, like `PdfPageRef.rotation`.
 */
export interface PdfPageView {
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  scale: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Screen (css px on the rotated sheet) -> page points in the unrotated frame. */
export function toPageSpace(pt: Point, view: PdfPageView): Point {
  const sx = pt.x / view.scale;
  const sy = pt.y / view.scale;
  switch (view.rotation) {
    case 90:
      return { x: sy, y: view.height - sx };
    case 180:
      return { x: view.width - sx, y: view.height - sy };
    case 270:
      return { x: view.width - sy, y: sx };
    default:
      return { x: sx, y: sy };
  }
}

/** Page points in the unrotated frame -> screen css px on the rotated sheet. */
export function toScreenSpace(pt: Point, view: PdfPageView): Point {
  let sx: number;
  let sy: number;
  switch (view.rotation) {
    case 90:
      sx = view.height - pt.y;
      sy = pt.x;
      break;
    case 180:
      sx = view.width - pt.x;
      sy = view.height - pt.y;
      break;
    case 270:
      sx = pt.y;
      sy = view.width - pt.x;
      break;
    default:
      sx = pt.x;
      sy = pt.y;
  }
  return { x: sx * view.scale, y: sy * view.scale };
}

/** Axis-aligned screen rectangle covering a page-space box. */
export function boxToScreenRect(box: PdfBox, view: PdfPageView): PdfBox {
  const a = toScreenSpace({ x: box.x, y: box.y }, view);
  const b = toScreenSpace({ x: box.x + box.w, y: box.y + box.h }, view);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

/** Page-space box covering a screen rectangle. */
export function screenRectToBox(rect: PdfBox, view: PdfPageView): PdfBox {
  const a = toPageSpace({ x: rect.x, y: rect.y }, view);
  const b = toPageSpace({ x: rect.x + rect.w, y: rect.y + rect.h }, view);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

/** A screen-space movement as a page-space movement (rotation aware). */
export function screenDeltaToPage(dx: number, dy: number, view: PdfPageView): Point {
  const o = toPageSpace({ x: 0, y: 0 }, view);
  const p = toPageSpace({ x: dx, y: dy }, view);
  return { x: p.x - o.x, y: p.y - o.y };
}

/** A `w` x `h` box centred on the page (page points, unrotated frame), clamped to the page. */
export function pageCenterBox(
  page: { width: number; height: number },
  w: number,
  h: number
): PdfBox {
  const bw = Math.min(w, page.width);
  const bh = Math.min(h, page.height);
  return { x: (page.width - bw) / 2, y: (page.height - bh) / 2, w: bw, h: bh };
}
