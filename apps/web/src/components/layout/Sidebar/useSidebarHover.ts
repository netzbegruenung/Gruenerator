import { useEffect, useMemo, useRef, type PointerEvent, type RefObject } from 'react';

import useSidebarStore from '../../../stores/sidebarStore';
import { isDesktopApp } from '../../../utils/platform';

/** Resting on the icon opens; merely crossing it on the way elsewhere does not. */
export const HOVER_OPEN_MS = 150;
/** Longer than the 200 ms the sidebar takes to slide beneath the pointer. */
export const HOVER_CLOSE_MS = 300;

/** An open menu or a name being edited belongs to the sidebar, wherever the pointer is. */
const IN_USE = '[aria-haspopup][data-state="open"], input:focus, textarea:focus';

/** Desktop app: resting the mouse on the sidebar's icon opens the sidebar. */
export function useSidebarHoverOpen() {
  const timer = useRef<number | null>(null);

  const handlers = useMemo(() => {
    const cancel = () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
    };
    return {
      // Moving, not entering: the icon also reappears under a resting pointer when the
      // sidebar closes, and must not open it again.
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (!isDesktopApp() || event.pointerType !== 'mouse' || timer.current !== null) return;
        const icon = event.currentTarget;
        timer.current = window.setTimeout(() => {
          timer.current = null;
          useSidebarStore.getState().openByHover(icon.getBoundingClientRect());
        }, HOVER_OPEN_MS);
      },
      onPointerLeave: cancel,
      onPointerDown: cancel,
    };
  }, []);

  useEffect(() => handlers.onPointerLeave, [handlers]);
  return handlers;
}

/** Closes a sidebar opened by hovering once the pointer has left it. */
export function useSidebarHoverClose(sidebar: RefObject<HTMLElement | null>): void {
  const hoverIcon = useSidebarStore((state) => state.hoverIcon);

  useEffect(() => {
    if (!hoverIcon) return;
    let timer: number | null = null;
    let onIcon = true;

    const isOnIcon = (event: MouseEvent) =>
      event.clientX >= hoverIcon.left &&
      event.clientX <= hoverIcon.right &&
      event.clientY >= hoverIcon.top &&
      event.clientY <= hoverIcon.bottom;

    const closeIfLeft = () => {
      timer = null;
      const element = sidebar.current;
      if (element?.matches(':hover') || element?.querySelector(IN_USE)) return;
      useSidebarStore.getState().close();
    };
    const onMove = (event: globalThis.PointerEvent) => {
      onIcon &&= isOnIcon(event);
      const inside = event.target instanceof Node && sidebar.current?.contains(event.target);
      if (inside) {
        if (timer !== null) window.clearTimeout(timer);
        timer = null;
      } else {
        timer ??= window.setTimeout(closeIfLeft, HOVER_CLOSE_MS);
      }
    };
    const onLeaveWindow = () => {
      timer ??= window.setTimeout(closeIfLeft, HOVER_CLOSE_MS);
    };
    // Whoever hovers and then clicks means the icon, though another entry lies there by now:
    // the click keeps the sidebar open instead of reaching that entry.
    const onPress = (event: MouseEvent) => {
      if (!onIcon || !isOnIcon(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type === 'click') useSidebarStore.getState().open();
    };

    document.addEventListener('pointermove', onMove);
    document.documentElement.addEventListener('pointerleave', onLeaveWindow);
    document.addEventListener('mousedown', onPress, true);
    document.addEventListener('click', onPress, true);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeaveWindow);
      document.removeEventListener('mousedown', onPress, true);
      document.removeEventListener('click', onPress, true);
    };
  }, [hoverIcon, sidebar]);
}
