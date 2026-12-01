import { useEffect, useRef } from 'react';

import { screenRectToBox, type PdfPageView } from '../geometry';
import { addItem } from '../mutations/items';

import type { ToolProps } from './toolSupport';
import type { PdfBox } from '@gruenerator/contracts';

export const HIGHLIGHT_COLOR = '#ffe14d';
const MAX_RECTS = 200;

interface ClientRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Selection rectangles (client px) as page-space boxes of the sheet at `sheetRect`. */
export function selectionToHighlightRects(
  clientRects: ClientRect[],
  sheetRect: { left: number; top: number },
  view: PdfPageView
): PdfBox[] {
  return clientRects
    .filter((r) => r.width > 0.5 && r.height > 0.5)
    .slice(0, MAX_RECTS)
    .map((r) =>
      screenRectToBox(
        { x: r.left - sheetRect.left, y: r.top - sheetRect.top, w: r.width, h: r.height },
        view
      )
    );
}

/**
 * No surface of its own: the pdf.js text layer stays selectable. When the
 * mouse is released over a selection inside this page, it becomes one item.
 */
export function HighlightTool({ page, ctx, view }: ToolProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const onUp = () => {
      const sheet = anchor.current?.closest('.pdfe-page');
      const selection = window.getSelection();
      if (!sheet || !selection || selection.isCollapsed || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      const textLayer = sheet.querySelector('.textLayer');
      if (!textLayer?.contains(range.commonAncestorContainer)) return;
      const rects = selectionToHighlightRects(
        Array.from(range.getClientRects()),
        sheet.getBoundingClientRect(),
        view
      );
      if (rects.length === 0) return;
      addItem(ctx.ydoc, {
        type: 'highlight',
        id: crypto.randomUUID(),
        pageId: page.pageId,
        rects,
        color: HIGHLIGHT_COLOR,
      });
      selection.removeAllRanges();
    };
    document.addEventListener('mouseup', onUp);
    return () => document.removeEventListener('mouseup', onUp);
  }, [ctx.ydoc, page.pageId, view]);

  return <span ref={anchor} hidden />;
}
