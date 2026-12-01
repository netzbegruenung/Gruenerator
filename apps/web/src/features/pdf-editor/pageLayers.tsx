import { Fragment, type ReactNode } from 'react';

import type { PdfEdits } from '@gruenerator/contracts';
import type * as Y from 'yjs';

/** What every overlay layer gets for one page. `width`/`height` are the unrotated page size in PDF points. */
export interface PdfPageInfo {
  pageId: string;
  index: number;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  /** CSS pixels per PDF point. */
  scale: number;
}

export interface PageLayerContext {
  ydoc: Y.Doc;
  edits: PdfEdits;
  readOnly: boolean;
  /** Guest of a public link: images come from the public routes, no comments. */
  guest?: boolean;
}

export interface PageLayer {
  id: string;
  render: (page: PdfPageInfo, ctx: PageLayerContext) => ReactNode;
}

/**
 * The overlay layers drawn above the pdf.js canvas, in order. Task 9 (items),
 * Task 11 (fields) and Task 12 (comments) each append their layer here; keep
 * the order = stacking order.
 */
export const pageLayers: PageLayer[] = [];

export function createPageOverlayRenderer(ctx: PageLayerContext) {
  return (page: PdfPageInfo): ReactNode => (
    <>
      {pageLayers.map((layer) => (
        <Fragment key={layer.id}>{layer.render(page, ctx)}</Fragment>
      ))}
    </>
  );
}

/**
 * CSS transform that lays the unrotated page frame (width*scale x height*scale,
 * origin top-left) exactly over the rotated sheet (displayW x displayH). Layers
 * inside it position with plain `left = x * scale`. Pointer events inside the
 * container are in the rotated frame: convert them with geometry's
 * `toPageSpace` using sheet-relative coordinates (Task 9 owns geometry.ts).
 */
export function overlayTransform(
  rotation: PdfPageInfo['rotation'],
  displayW: number,
  displayH: number
): string {
  switch (rotation) {
    case 90:
      return `translateX(${displayW}px) rotate(90deg)`;
    case 180:
      return `translate(${displayW}px, ${displayH}px) rotate(180deg)`;
    case 270:
      return `translateY(${displayH}px) rotate(270deg)`;
    default:
      return 'none';
  }
}
