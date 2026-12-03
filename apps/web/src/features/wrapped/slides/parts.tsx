import { motion } from 'motion/react';
import { type ReactNode } from 'react';

import { ENTER } from '../engine/motion';
import { SINCE_NOTE, WORKS_NOTE } from '../format';

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <motion.p variants={ENTER.rise} className="wr-eyebrow">
      {children}
    </motion.p>
  );
}

export function Display({ children, level = 2 }: { children: ReactNode; level?: 1 | 2 }) {
  const Tag = level === 1 ? motion.h1 : motion.h2;
  return (
    <Tag variants={ENTER.rise} className="wr-display">
      {children}
    </Tag>
  );
}

export function Lead({ children }: { children: ReactNode }) {
  return (
    <motion.p variants={ENTER.rise} className="wr-lead">
      {children}
    </motion.p>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <motion.p variants={ENTER.fade} className="wr-note">
      {children}
    </motion.p>
  );
}

/** Every slide that shows a usage figure carries this line. */
export const SinceNote = () => <Note>{SINCE_NOTE}</Note>;

/** Works slides: only content still existing on the cut-off date counts. */
export const WorksNote = () => <Note>{WORKS_NOTE}</Note>;

export function BigNumber({ value, label }: { value: string; label: string }) {
  return (
    <motion.p variants={ENTER.pop} className="wr-bignumber">
      <span className="wr-bignumber__value">{value}</span>
      <span className="wr-bignumber__label">{label}</span>
    </motion.p>
  );
}
