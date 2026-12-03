import { motion } from 'motion/react';

import { ENTER } from '../engine/motion';

export interface BarItem {
  label: string;
  value: number;
  /** Text shown for the value; defaults to the number. */
  display: string;
}

/** Horizontal bars, widest first. The number is always written out, the bar only adds proportion. */
export function Bars({ items, label }: { items: BarItem[]; label: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ol className="wr-bars" aria-label={label}>
      {items.map((item) => (
        <motion.li key={item.label} variants={ENTER.rise} className="wr-bars__row">
          <span className="wr-bars__label">{item.label}</span>
          <span className="wr-bars__value">{item.display}</span>
          <span className="wr-bars__track" aria-hidden="true">
            <motion.span
              variants={ENTER.grow}
              className="wr-bars__fill"
              style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }}
            />
          </span>
        </motion.li>
      ))}
    </ol>
  );
}
