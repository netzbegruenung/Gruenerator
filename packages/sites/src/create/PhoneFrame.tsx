import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** A phone's screen in CSS pixels; the site inside renders its mobile layout at this width. */
const SCREEN_W = 375;
const SCREEN_H = 780;
const BEZEL = 10;
const OUTER_W = SCREEN_W + 2 * BEZEL;
const OUTER_H = SCREEN_H + 2 * BEZEL;

/**
 * The page under construction on a phone. The phone keeps its real size inside and is scaled to
 * the room it gets, so the site always lays out for 375 px however small the panel is.
 */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const room = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = room.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (w === 0 || h === 0) return;
      setScale(Math.min(1, w / OUTER_W, h / OUTER_H));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={room} className="flex min-h-0 w-full min-w-0 flex-1 items-center justify-center">
      <div style={{ width: OUTER_W * scale, height: OUTER_H * scale }}>
        <div
          className="site-create__phone"
          style={{ width: OUTER_W, height: OUTER_H, transform: `scale(${scale})` }}
        >
          <div className="site-create__screen">{children}</div>
        </div>
      </div>
    </div>
  );
}
