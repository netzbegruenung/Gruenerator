import { useEffect, useState } from 'react';

import { type EditorSelection } from '../../stores/editorStore';

export interface AnchorRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** The element the toolbar points at: the clicked card, else the clicked field, else the block. */
export function anchorElement(doc: Document, selection: EditorSelection): Element | null {
  const block = doc.querySelector(`[data-block-id="${CSS.escape(selection.blockId)}"]`);
  if (!block) return null;
  if (selection.itemId !== null) {
    const card = block.querySelector(`[data-item-id="${CSS.escape(selection.itemId)}"]`);
    if (card) return card;
  }
  if (selection.path !== null) {
    const field = block.querySelector(`[data-field="${CSS.escape(selection.path)}"]`);
    if (field) return field;
  }
  return block;
}

/**
 * Where the anchor sits, in the coordinates of the frame's own box (the canvas the toolbar is
 * positioned in). Follows scrolling inside the frame, resizes and re-renders of the page, and
 * images that load late and make a block taller (no other event tells of those).
 */
export function useAnchorRect(
  doc: Document | null,
  selection: EditorSelection | null
): AnchorRect | null {
  const [rect, setRect] = useState<AnchorRect | null>(null);

  useEffect(() => {
    const win = doc?.defaultView;
    if (!doc || !win || !selection) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const element = anchorElement(doc, selection);
      if (!element) {
        setRect(null);
        return;
      }
      const box = element.getBoundingClientRect();
      setRect((previous) =>
        previous &&
        previous.top === box.top &&
        previous.left === box.left &&
        previous.width === box.width &&
        previous.height === box.height
          ? previous
          : { top: box.top, left: box.left, width: box.width, height: box.height }
      );
    };
    const schedule = () => {
      if (!raf) raf = win.requestAnimationFrame(measure);
    };
    measure();
    win.addEventListener('scroll', schedule, { passive: true });
    win.addEventListener('resize', schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
    // The frame's own constructor: the observer has to live in the realm of what it watches.
    const Sizes = (win as Window & typeof globalThis).ResizeObserver;
    const sizes = Sizes ? new Sizes(schedule) : null;
    sizes?.observe(doc.documentElement);
    const element = anchorElement(doc, selection);
    if (element) sizes?.observe(element);
    return () => {
      sizes?.disconnect();
      if (raf) win.cancelAnimationFrame(raf);
      win.removeEventListener('scroll', schedule);
      win.removeEventListener('resize', schedule);
      observer.disconnect();
    };
  }, [doc, selection]);

  // Without a selection the last measurement is stale; the next one replaces it.
  return doc && selection ? rect : null;
}
