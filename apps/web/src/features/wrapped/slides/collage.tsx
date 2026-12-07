/**
 * The paper pieces of the Wrapped collage: stickers, cards, a receipt, a
 * stamp, a tear-off calendar, a clock, and the handwritten notes between
 * them. Every piece takes plain data and lays itself out in the flow, so a
 * slide only says what it shows, never where on the phone it sits. Colour,
 * tilt and size live in `wrapped.css` (section "Collage").
 */
import { type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { type CSSProperties, type ReactNode } from 'react';

import { ENTER } from '../engine/motion';
import { formatCount } from '../format';

import { CountUp } from './CountUp';
import { type Figure } from './parts';

/** One counted thing: a sticker, a card, a row. */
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

const tilt = (deg: number) => ({ '--tilt': `${deg}deg` }) as CSSProperties;

/** A strip of tape on top of a piece of paper. */
const Tape = () => <span className="wr-tape" aria-hidden="true" />;

/** A handwritten aside. Says nothing the slide needs; it only points. */
export function Hand({ children, deg = -4 }: { children: ReactNode; deg?: number }) {
  return (
    <motion.p variants={ENTER.pop} className="wr-hand" style={tilt(deg)}>
      {children}
    </motion.p>
  );
}

/** Counts as taped stickers, the first one large. */
export function Stickers({ items, label }: { items: readonly CountItem[]; label: string }) {
  return (
    <ul className="wr-stickers" aria-label={label}>
      {items.map((item) => (
        <motion.li key={item.label} variants={ENTER.pop} className="wr-sticker">
          <Tape />
          <span className="wr-sticker__value">
            <CountUp value={item.display} duration={1.2} />
          </span>
          <span className="wr-sticker__label">{item.label}</span>
        </motion.li>
      ))}
    </ul>
  );
}

/** A fanned hand of cards: the first item on top with "Platz 1", the rest behind it. */
export function CardStack({ items, label }: { items: readonly CountItem[]; label: string }) {
  return (
    <ol className="wr-cards" aria-label={label} style={{ '--n': items.length } as CSSProperties}>
      {items.map((item, i) => {
        const Icon = item.icon;
        return (
          <motion.li
            key={item.label}
            variants={ENTER.rise}
            className="wr-card"
            style={{ '--i': i } as CSSProperties}
          >
            <span className="wr-card__top">
              {Icon && <Icon aria-hidden="true" className="wr-card__icon" />}
              {i === 0 && <span className="wr-card__pill">Platz 1</span>}
            </span>
            <span className="wr-card__value">{item.display}</span>
            <span className="wr-card__label">{item.label}</span>
          </motion.li>
        );
      })}
    </ol>
  );
}

/** A till receipt: a heading, plain rows, the big totals, and small print. */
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
    // The shadow sits on the wrapper: `clip-path` would cut it off the paper itself.
    <motion.div variants={ENTER.rise} className="wr-receipt">
      <div className="wr-receipt__paper">
        <p className="wr-receipt__title">{title}</p>
        <dl className="wr-receipt__rows">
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
      </div>
    </motion.div>
  );
}

const DOTS = 45;
const DOT_TONES = ['klee', 'deep', 'ink', 'sand'] as const;

/**
 * The dot pattern of a type card: one dot per share of what was made, the
 * biggest kind in large green dots. Shuffled with a fixed seed, so the same
 * counts always give the same card.
 */
function dotPattern(items: readonly CountItem[]): (typeof DOT_TONES)[number][] {
  const top = items.slice(0, DOT_TONES.length);
  const total = top.reduce((sum, item) => sum + item.value, 0) || 1;
  const dots = top.flatMap((item, i) =>
    Array.from<(typeof DOT_TONES)[number]>({
      length: Math.max(1, Math.round((item.value / total) * DOTS)),
    }).fill(DOT_TONES[i] ?? 'sand')
  );
  let seed = 7;
  for (let i = dots.length - 1; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    [dots[i], dots[j]] = [dots[j] ?? 'sand', dots[i] ?? 'sand'];
  }
  return dots.slice(0, DOTS);
}

/** A collector's card for a person's type, its pattern drawn from what they made. */
export function TypeCard({ title, items }: { title: string; items: readonly CountItem[] }) {
  return (
    <motion.div variants={ENTER.pop} className="wr-typecard">
      <svg
        className="wr-typecard__dots"
        viewBox="0 0 270 150"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {dotPattern(items).map((tone, i) => (
          <circle
            key={i}
            cx={16 + (i % 9) * 30}
            cy={16 + Math.floor(i / 9) * 30}
            r={tone === 'klee' ? 11 : 8}
            className={`wr-dot wr-dot--${tone}`}
          />
        ))}
      </svg>
      <div className="wr-typecard__body">
        <p className="wr-typecard__title">{title}</p>
        {items.length > 0 && (
          <dl className="wr-typecard__stats">
            {items.slice(0, 4).map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.display}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="wr-typecard__brand">Grünerator Wrapped 2026</p>
      </div>
    </motion.div>
  );
}

/** A sheet of a tear-off calendar with one figure on it. */
export function Calendar({ value, label }: Figure) {
  return (
    <motion.div variants={ENTER.pop} className="wr-calendar">
      <span className="wr-calendar__rings" aria-hidden="true" />
      <span className="wr-calendar__head">{label}</span>
      <span className="wr-calendar__value">
        <CountUp value={value} />
      </span>
    </motion.div>
  );
}

/** A round ink stamp. It repeats the slide's headline as a seal, so screen readers skip it. */
export function Stamp({ top, value, bottom }: { top: string; value: string; bottom: string }) {
  return (
    <motion.p variants={ENTER.pop} className="wr-stamp" aria-hidden="true">
      <span>{top}</span>
      <span className="wr-stamp__value">{value}</span>
      <span>{bottom}</span>
    </motion.p>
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
