import { type UIEvent, useCallback, useRef, useState } from 'react';

/** Above this the header covers nothing but the page's own top padding. */
const TOP_ZONE_PX = 48;
/** Travel in one direction before it counts: a resting finger trembles. */
const MIN_TRAVEL_PX = 12;

/**
 * Hides floating chrome while the person scrolls down and brings it back on the way up, or at the
 * top. Put `onScroll` on the scroll container.
 */
export function useHideOnScroll(enabled: boolean) {
  const [hidden, setHidden] = useState(false);
  // Where the current direction started.
  const turn = useRef({ from: 0, last: 0 });

  const onScroll = useCallback((event: UIEvent<HTMLElement>) => {
    // Scrolls of nested boxes (a wide table) do not bubble in React, but be explicit.
    if (event.target !== event.currentTarget) return;
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
    // iOS overshoots at both ends and springs back, which is no change of direction.
    const top = Math.max(0, Math.min(scrollTop, scrollHeight - clientHeight));
    const { from, last } = turn.current;
    const turned = (last - from) * (top - last) < 0;
    const start = turned ? last : from;
    turn.current = { from: start, last: top };
    if (top <= TOP_ZONE_PX) setHidden(false);
    else if (Math.abs(top - start) >= MIN_TRAVEL_PX) setHidden(top > start);
  }, []);

  return { hidden: enabled && hidden, onScroll };
}
