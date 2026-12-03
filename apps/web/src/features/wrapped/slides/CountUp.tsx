import { animate, useReducedMotion } from 'motion/react';
import { use, useEffect, useRef } from 'react';

import { SlideActiveContext } from '../engine/StoryContext';
import { parseCountable } from '../format';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

/**
 * A formatted figure that counts up from zero each time its slide comes on
 * screen. The final value reserves the width (no jumping digits) and is what
 * screen readers get; reduced motion shows it straight away.
 */
export function CountUp({
  value,
  duration = 1.6,
  delay = 0,
}: {
  value: string;
  duration?: number;
  delay?: number;
}) {
  const active = use(SlideActiveContext);
  const reduce = useReducedMotion();
  const run = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = run.current;
    const count = parseCountable(value);
    if (!element || !count) return;
    const format = new Intl.NumberFormat('de-DE', {
      minimumFractionDigits: count.decimals,
      maximumFractionDigits: count.decimals,
    });
    const show = (n: number) => {
      element.textContent = `${format.format(n)}${count.suffix}`;
    };
    if (!active || reduce) {
      show(active ? count.to : 0);
      return;
    }
    const controls = animate(0, count.to, { duration, delay, ease: EASE_OUT, onUpdate: show });
    return () => controls.stop();
  }, [active, reduce, value, duration, delay]);

  return (
    <span className="wr-count">
      <span className="wr-count__sizer" aria-hidden="true">
        {value}
      </span>
      <span ref={run} className="wr-count__run" aria-hidden="true">
        {value}
      </span>
      <span className="sr-only">{value}</span>
    </span>
  );
}
