import { type PointerEvent, useRef } from 'react';

const FAR = 50;
/** Longer is a hold, which drags an appointment. */
const QUICK = 600;

/**
 * A finger moving sideways pages; up and down stays with the scrolling. `hasSwiped` is true
 * from the swipe until the next touch: FullCalendar takes its end for a tap.
 */
export function useSwipe(onSwipe: ((step: 1 | -1) => void) | null) {
  const from = useRef<{ x: number; y: number; at: number } | null>(null);
  const hasSwiped = useRef(false);
  return {
    hasSwiped,
    handlers: {
      // Capturing, so it is here before FullCalendar's own listeners.
      onPointerDownCapture: (e: PointerEvent) => {
        hasSwiped.current = false;
        from.current =
          onSwipe && e.pointerType === 'touch'
            ? { x: e.clientX, y: e.clientY, at: e.timeStamp }
            : null;
      },
      onPointerUpCapture: (e: PointerEvent) => {
        const start = from.current;
        from.current = null;
        if (!start || !onSwipe) return;
        const dx = e.clientX - start.x;
        if (Math.abs(dx) < FAR || Math.abs(dx) < 2 * Math.abs(e.clientY - start.y)) return;
        if (e.timeStamp - start.at > QUICK) return;
        hasSwiped.current = true;
        onSwipe(dx < 0 ? 1 : -1);
      },
      onPointerCancelCapture: () => {
        from.current = null;
      },
    },
  };
}
