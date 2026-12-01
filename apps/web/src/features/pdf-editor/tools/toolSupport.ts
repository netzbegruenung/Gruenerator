import { toPageSpace, type PdfPageView, type Point } from '../geometry';
import { type PageLayerContext, type PdfPageInfo } from '../pageLayers';

export interface ToolProps {
  page: PdfPageInfo;
  ctx: PageLayerContext;
  view: PdfPageView;
}

/**
 * Pointer position in page points. The coordinates are taken relative to the
 * visible (rotated) sheet, never to the rotated overlay frame.
 */
export function pagePoint(
  e: { clientX: number; clientY: number; currentTarget: Element },
  view: PdfPageView
): Point {
  const sheet = e.currentTarget.closest('.pdfe-page') ?? e.currentTarget;
  const rect = sheet.getBoundingClientRect();
  const p = toPageSpace({ x: e.clientX - rect.left, y: e.clientY - rect.top }, view);
  return { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
}

export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

export const toolSurfaceStyle = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'auto',
  touchAction: 'none',
} as const;
