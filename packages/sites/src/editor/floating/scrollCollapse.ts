import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Pixels scrolled in one direction (from where it last turned) before the bar changes. */
const THRESHOLD = 24;
/** Near the top of the page the bar is always open. */
const TOP = 8;

export interface ScrollCollapse {
  last: number;
  /** Where the scroll direction last turned. */
  turn: number;
  down: boolean;
  collapsed: boolean;
}

export const OPEN: ScrollCollapse = { last: 0, turn: 0, down: false, collapsed: false };

/** The bar's next state for scroll position `y`: down collapses it, up or the top opens it. */
export function nextScrollCollapse(state: ScrollCollapse, y: number): ScrollCollapse {
  const down = y > state.last;
  const turn = down !== state.down ? state.last : state.turn;
  let collapsed = state.collapsed;
  if (y < TOP) collapsed = false;
  else if (down && y - turn > THRESHOLD) collapsed = true;
  else if (!down && turn - y > THRESHOLD) collapsed = false;
  return { last: y, turn, down, collapsed };
}

/**
 * Whether the page bar is collapsed, from the preview frame's scroll. `onCollapse` runs when it
 * collapses (the bar closes its menus then).
 */
export function useScrollCollapse(doc: Document | null, onCollapse: () => void): boolean {
  const [collapsed, setCollapsed] = useState(false);
  const onCollapseRef = useRef(onCollapse);
  useLayoutEffect(() => {
    onCollapseRef.current = onCollapse;
  });

  useEffect(() => {
    const win = doc?.defaultView;
    if (!win) return;
    let state: ScrollCollapse = { ...OPEN, last: win.scrollY };
    const onScroll = () => {
      const next = nextScrollCollapse(state, win.scrollY);
      if (next.collapsed !== state.collapsed) {
        setCollapsed(next.collapsed);
        if (next.collapsed) onCollapseRef.current();
      }
      state = next;
    };
    win.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      win.removeEventListener('scroll', onScroll);
      setCollapsed(false);
    };
  }, [doc]);

  return collapsed;
}
