/**
 * Local adapter with the signature of Task 9's `toPageSpace` (geometry.ts):
 * sheet-relative CSS pixels (relative to the visible, rotated sheet) to page
 * points in the unrotated frame. Replace by the geometry.ts import at merge.
 */
export interface PageView {
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  scale: number;
}

export function toPageSpace(
  pt: { x: number; y: number },
  view: PageView
): { x: number; y: number } {
  const { x: sx, y: sy } = pt;
  const s = view.scale;
  switch (view.rotation) {
    case 90:
      return { x: sy / s, y: (view.height * s - sx) / s };
    case 180:
      return { x: (view.width * s - sx) / s, y: (view.height * s - sy) / s };
    case 270:
      return { x: (view.width * s - sy) / s, y: sx / s };
    default:
      return { x: sx / s, y: sy / s };
  }
}
