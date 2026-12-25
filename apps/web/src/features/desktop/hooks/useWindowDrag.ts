import { useEffect } from 'react';

import { getDesktopOS, isDesktopApp } from '../../../utils/platform';
import { getSafeCurrentWindow, toggleMaximizeWindow } from '../../../utils/tauriWindow';

/** Height of the strip at the window's top edge that moves the window. */
const DRAG_HEIGHT = 32;

/** What keeps its own click; text and backgrounds move the window. */
const INTERACTIVE = [
  'a, button, input, textarea, select, label, canvas, iframe, video',
  '[role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="slider"]',
  '[contenteditable="true"], [tabindex="0"], [draggable="true"]',
].join(', ');

function isDragArea(event: MouseEvent): boolean {
  if (event.button !== 0 || event.clientY >= DRAG_HEIGHT || event.defaultPrevented) return false;
  if (!(event.target instanceof Element)) return false;
  return event.target.closest(INTERACTIVE) === null;
}

/**
 * Moves the window at its top edge, double click zooms it. By event instead of a drag region:
 * the page reaches up to the edge, and a region on top of it would swallow the page's buttons.
 */
export function useWindowDrag(): void {
  useEffect(() => {
    // Linux keeps its native title bar.
    if (!isDesktopApp() || getDesktopOS() === 'linux') return;
    const onMouseDown = (event: MouseEvent) => {
      if (!isDragArea(event)) return;
      if (event.detail === 2) void toggleMaximizeWindow();
      else void getSafeCurrentWindow().then((win) => win?.startDragging());
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);
}
