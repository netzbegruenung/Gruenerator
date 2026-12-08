'use client';

import { useEffect, useState } from 'react';

import { cn } from '../../lib/utils';

import { BLOOM_STROKES, BLOOM_TINT, BLOOM_VIEWBOX, type BloomStroke } from './sharepicBloomPaths';

/** Wilting takes this long; the flower is redrawn straight after. */
const WILT_S = 1.7;
const TINT_DELAY_S = 4.8;

type BloomFlower = {
  /** Group transform of its strokes; null is the sunflower. */
  key: string;
  strokes: ReadonlyArray<BloomStroke>;
  /** Start of its first stroke; later generations begin their drawing at 0. */
  firstDelayS: number;
  /** One generation: grow, stand, wilt. Deliberately different per flower. */
  periodS: number;
};

// The sunflower lives longest; the others are spread over 8–11.3 s so their
// wilting never lines up and the frame is never empty.
const SUNFLOWER_PERIOD_S = 15;
const MEADOW_PERIODS_S = [8.2, 9.4, 10.6, 8.8, 9.9, 11.3, 8.6];

function groupFlowers(): ReadonlyArray<BloomFlower> {
  const groups = new Map<string, BloomStroke[]>();
  for (const stroke of BLOOM_STROKES) {
    const key = stroke[5] ?? '';
    const list = groups.get(key);
    if (list) list.push(stroke);
    else groups.set(key, [stroke]);
  }
  let meadow = 0;
  return [...groups].map(([key, strokes]) => ({
    key,
    strokes,
    firstDelayS: Math.min(...strokes.map((stroke) => stroke[2])),
    periodS: key === '' ? SUNFLOWER_PERIOD_S : MEADOW_PERIODS_S[meadow++ % MEADOW_PERIODS_S.length],
  }));
}

export const BLOOM_FLOWERS = groupFlowers();

/**
 * When each turn's drawing began, keyed by message id. The bloom changes hands
 * while a sharepic is made — first the running tool call draws it, then the
 * card while Konva renders — and each hand mounts a fresh element. Anchoring
 * both to the same start lets the second continue the stroke the first was
 * on instead of starting the flower over.
 */
const bloomStarts = new Map<string, number>();
const MAX_ANCHORS = 32;

/** Milliseconds since this turn's bloom began; every flower derives its phase from it. */
function bloomElapsedMs(anchor: string | null): number {
  if (anchor == null) return 0;
  const now = Date.now();
  const start = bloomStarts.get(anchor);
  if (start != null) return now - start;
  if (bloomStarts.size >= MAX_ANCHORS) {
    const oldest = bloomStarts.keys().next();
    if (!oldest.done) bloomStarts.delete(oldest.value);
  }
  bloomStarts.set(anchor, now);
  return 0;
}

/**
 * One flower with its own life: it is drawn, stands, wilts and is drawn again
 * on its own period while the others carry on. The first generation keeps the
 * stroke delays of the whole picture; later ones start drawing at once.
 */
function Flower({
  flower,
  elapsedMs,
  hidden,
}: {
  flower: BloomFlower;
  elapsedMs: number;
  hidden: boolean;
}) {
  const periodMs = flower.periodS * 1000;
  const [mountedAt] = useState(() => Date.now());
  // Generation and in-generation seconds, always read off the shared clock.
  const lifeNow = () => {
    const ms = elapsedMs + (Date.now() - mountedAt);
    return { gen: Math.floor(ms / periodMs), locS: (ms % periodMs) / 1000 };
  };
  const [life, setLife] = useState(lifeNow);

  useEffect(() => {
    if (hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ms = elapsedMs + (Date.now() - mountedAt);
    // Behind the clock (a throttled or hidden tab): catch up at once.
    const left = Math.floor(ms / periodMs) === life.gen ? (life.gen + 1) * periodMs - ms : 0;
    const timer = setTimeout(
      () => {
        const next = lifeNow();
        // Same generation (an early timer): keep the phase the elements were mounted with.
        setLife((prev) => (next.gen === prev.gen ? { ...prev } : next));
      },
      Math.max(0, left)
    );
    return () => clearTimeout(timer);
    // lifeNow only reads the dependencies listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [life, hidden, periodMs, elapsedMs, mountedAt]);

  const lead = life.gen === 0 ? 0 : flower.firstDelayS;
  const sunflower = flower.key === '';

  return (
    <g
      key={life.gen}
      className="bloom-flower"
      style={{
        animationDuration: `${WILT_S}s`,
        animationDelay: `${flower.periodS - WILT_S - life.locS}s`,
      }}
    >
      {sunflower && (
        <circle
          className="bloom-tint"
          cx={BLOOM_TINT.cx}
          cy={BLOOM_TINT.cy}
          r={BLOOM_TINT.r}
          style={{ animationDelay: `${TINT_DELAY_S - lead - life.locS}s` }}
        />
      )}
      {flower.strokes.map(([tone, width, delay, duration, d, transform], i) => (
        <path
          // A fixed, generated list that never reorders: the index is its identity.
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          className={tone === 't' ? 'bloom-stroke bloom-t' : 'bloom-stroke bloom-k'}
          pathLength={1}
          d={d}
          {...(transform ? { transform } : {})}
          style={{
            strokeWidth: width,
            animationDelay: `${delay - lead - life.locS}s`,
            animationDuration: `${duration}s`,
          }}
        />
      ))}
    </g>
  );
}

/**
 * The placeholder a sharepic sits in while it is drafted and drawn: the
 * sunflower and meadow from the Sharepic launch video, drawn stroke by stroke
 * in the frame the picture will fill. Deliberately wordless — the turn's own
 * sentence says what is being made; this only shows that something grows.
 *
 * Every flower runs its own cycle (draw, stand, wilt, draw again), so there is
 * no moment where the whole picture resets. Reduced motion shows the finished
 * drawing (CSS), and the cycles stay off.
 */
export function SharepicBloom({
  anchor = null,
  className,
}: {
  /** Message id; every bloom of one turn draws on the same clock. */
  anchor?: string | null;
  className?: string;
}) {
  const [elapsedMs] = useState(() => bloomElapsedMs(anchor));
  // A hidden tab throttles timers: pause them and resume from the clock.
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const onChange = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  return (
    <div
      role="status"
      aria-label="Sharepic entsteht"
      className={cn('sharepic-bloom relative overflow-hidden', className)}
    >
      <svg
        viewBox={BLOOM_VIEWBOX}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
        className="absolute inset-0 h-full w-full"
      >
        {BLOOM_FLOWERS.map((flower) => (
          <Flower key={flower.key} flower={flower} elapsedMs={elapsedMs} hidden={hidden} />
        ))}
      </svg>
    </div>
  );
}
