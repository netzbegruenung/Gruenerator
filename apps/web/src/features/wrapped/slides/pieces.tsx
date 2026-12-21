/**
 * The pictures of Wrapped, built from flat shapes: tiles, bar rows, panels,
 * a dot grid and a dial. Every piece takes plain data and lays itself out in
 * the flow, so a slide only says what it shows, never where it sits. Colour,
 * shape and size live in `wrapped.css` (section "Pieces").
 */
import { type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { type CSSProperties, type ReactNode } from 'react';

import { ENTER } from '../engine/motion';
import { formatCount } from '../format';

import { CountUp } from './CountUp';
import { type Figure } from './parts';
import { ShapeStrip } from './shapes';

/** One counted thing: a tile, a bar, a row. */
export interface CountItem {
  label: string;
  value: number;
  /** Text shown for the value. */
  display: string;
  icon?: LucideIcon;
}

/** `[label, count]` pairs as count items, most first. */
export function countItems(
  rows: ReadonlyArray<{ label: string; value: number; icon?: LucideIcon }>,
  limit = rows.length
): CountItem[] {
  return [...rows]
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
    .map((row) => ({ ...row, display: formatCount(row.value) }));
}

/** Counts as coloured tiles, the first one across the full width. */
export function Tiles({ items, label }: { items: readonly CountItem[]; label: string }) {
  return (
    <ul className="wr-tiles" aria-label={label}>
      {items.map((item) => (
        <motion.li key={item.label} variants={ENTER.pop} className="wr-tile wr-toned wr-shaped">
          <span className="wr-tile__value">
            <CountUp value={item.display} duration={1.2} />
          </span>
          <span className="wr-tile__label">{item.label}</span>
        </motion.li>
      ))}
    </ul>
  );
}

/** Counts as rows with a bar each, measured against the largest. */
export function Bars({ items, label }: { items: readonly CountItem[]; label: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ol className="wr-bars" aria-label={label}>
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.label} className="wr-bars__row">
            <span className="wr-bars__value">{item.display}</span>
            <span className="wr-bars__label">
              {Icon && <Icon aria-hidden="true" className="wr-bars__icon" />}
              {item.label}
            </span>
            <span className="wr-bars__track" aria-hidden="true">
              <motion.span
                variants={ENTER.grow}
                className="wr-bars__fill"
                style={{ width: `${Math.max(4, (item.value / max) * 100)}%` }}
              />
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A card with a strip of shapes on top: the frame for a type, a bill, a list. */
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <motion.div variants={ENTER.pop} className="wr-panel">
      <ShapeStrip />
      <div className="wr-panel__body">
        <p className="wr-panel__title">{title}</p>
        {children}
        <p className="wr-panel__brand">Grünerator Wrapped 2026</p>
      </div>
    </motion.div>
  );
}

/** The card for a person's type, with what they made most. */
export function TypeCard({ title, items }: { title: string; items: readonly CountItem[] }) {
  return (
    <Panel title={title}>
      {items.length > 0 && <Bars items={items.slice(0, 4)} label="Am häufigsten erstellt" />}
    </Panel>
  );
}

/** A bill: plain rows, the big totals, and small print. */
export function Receipt({
  title,
  rows = [],
  totals,
  children,
}: {
  title: string;
  rows?: readonly Figure[];
  totals: readonly Figure[];
  children?: ReactNode;
}) {
  return (
    <Panel title={title}>
      <dl className="wr-receipt">
        {rows.map((row) => (
          <div key={row.label} className="wr-receipt__row">
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
        {totals.map((row) => (
          <div key={row.label} className="wr-receipt__row wr-receipt__row--total">
            <dt>{row.label}</dt>
            <dd>
              <CountUp value={row.value} duration={1.2} />
            </dd>
          </div>
        ))}
      </dl>
      {children && <div className="wr-receipt__small">{children}</div>}
    </Panel>
  );
}

/**
 * A hundred dots, one per percent of the active people. The top `share`
 * percent light up, the last dot is the person. The headline says the same
 * in words, so screen readers skip it.
 */
export function DotGrid({ share }: { share: number }) {
  const lit = Math.min(100, Math.max(1, Math.round(share)));
  return (
    <motion.div variants={ENTER.pop} className="wr-dots" aria-hidden="true">
      {Array.from({ length: 100 }, (_, i) => (
        <span
          key={i}
          className="wr-dots__dot"
          data-lit={i >= 100 - lit || undefined}
          data-you={i === 99 || undefined}
          style={{ '--i': Math.floor(i / 10) + (i % 10) } as CSSProperties}
        />
      ))}
    </motion.div>
  );
}

/**
 * A 24-hour dial: one spoke per hour, as long as that hour was busy. The
 * marked hours are the ones the slide talks about.
 */
export function Clock({
  hours,
  marked,
  label,
}: {
  hours: readonly number[];
  marked: ReadonlySet<number>;
  label: string;
}) {
  const max = Math.max(1, ...hours);
  const spoke = (h: number, r: number) => {
    const a = ((h * 15 - 90) * Math.PI) / 180;
    return [120 + r * Math.cos(a), 120 + r * Math.sin(a)] as const;
  };
  return (
    <motion.svg
      variants={ENTER.pop}
      className="wr-clock"
      viewBox="0 0 240 240"
      role="img"
      aria-label={label}
    >
      <circle cx="120" cy="120" r="118" className="wr-clock__face" />
      {hours.map((count, h) => {
        const [x1, y1] = spoke(h, 34);
        const [x2, y2] = spoke(h, 34 + Math.max(4, (count / max) * 62));
        return (
          <line
            // The hour is the line's identity: 24 fixed spokes.
            // eslint-disable-next-line react/no-array-index-key
            key={h}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            className={
              marked.has(h) ? 'wr-clock__spoke wr-clock__spoke--marked' : 'wr-clock__spoke'
            }
          />
        );
      })}
      <circle cx="120" cy="120" r="18" className="wr-clock__hub" />
      {[0, 6, 12, 18].map((h) => {
        const [x, y] = spoke(h, 108);
        return (
          <text key={h} x={x} y={y} className="wr-clock__hour">
            {h}
          </text>
        );
      })}
    </motion.svg>
  );
}
