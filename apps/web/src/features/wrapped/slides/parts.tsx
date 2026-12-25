import { motion } from 'motion/react';
import { type ReactNode } from 'react';

import { ENTER, STAGGER } from '../engine/motion';
import { MADE_NOTE, SINCE_NOTE, WORKS_NOTE, YEAR_NOTE } from '../format';

import { CountUp } from './CountUp';

/**
 * The two halves of a slide: words (`children`) and the picture (`art`).
 * Wide screens set them side by side; on a phone both halves dissolve into
 * one column, where the picture sits under the headline (`wrapped.css`,
 * "Stage").
 */
export function Stage({ children, art }: { children: ReactNode; art?: ReactNode }) {
  return (
    <div className="wr-stage">
      <motion.div variants={STAGGER} className="wr-copy">
        {children}
      </motion.div>
      {art && (
        <motion.div variants={STAGGER} className="wr-art">
          {art}
        </motion.div>
      )}
    </div>
  );
}

/** A short pointer next to the picture ("Das bist du"). Says nothing the slide needs. */
export function Callout({ children }: { children: ReactNode }) {
  return (
    <motion.p variants={ENTER.pop} className="wr-callout">
      <svg viewBox="0 0 44 28" aria-hidden="true">
        <path d="M40 24C30 24 22 18 20 6M14 11l6-6 6 6" />
      </svg>
      {children}
    </motion.p>
  );
}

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

/** Year slides: requests are counted from chat messages and generator texts. */
export const YearNote = () => <Note>{YEAR_NOTE}</Note>;

/** What the chat made: answers that created or edited something, not finished pieces. */
export const MadeNote = () => <Note>{MADE_NOTE}</Note>;

/** Works slides: only content still existing on the cut-off date counts. */
export const WorksNote = () => <Note>{WORKS_NOTE}</Note>;

export interface Figure {
  /** Formatted ("1.284.000", "1.240 kWh"); a leading number counts up. */
  value: string;
  label: string;
}

/**
 * The figures of a slide: the first one big, the rest as a ledger beneath it
 * with the numbers in one right-aligned column.
 */
export function Figures({ items }: { items: readonly Figure[] }) {
  const [lead, ...rest] = items;
  if (!lead) return null;
  return (
    <>
      <motion.p variants={ENTER.pop} className="wr-bignumber">
        <span className="wr-bignumber__value">
          <CountUp value={lead.value} />
        </span>
        <span className="wr-bignumber__label">{lead.label}</span>
      </motion.p>
      {rest.length > 0 && (
        <motion.dl variants={ENTER.rise} className="wr-ledger">
          {rest.map((figure, i) => (
            <div key={figure.label} className="wr-ledger__row">
              <dt className="wr-ledger__label">{figure.label}</dt>
              <dd className="wr-ledger__value">
                <CountUp value={figure.value} duration={1.2} delay={0.35 + i * 0.12} />
              </dd>
            </div>
          ))}
        </motion.dl>
      )}
    </>
  );
}
