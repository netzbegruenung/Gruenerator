/**
 * The sharepic placeholder bloom, without a renderer: which strokes make up
 * which flower, how long each lives, its colours, and the per-turn clock.
 * Web draws it with SVG + CSS (`components/message-parts/SharepicBloom.tsx`),
 * the app with react-native-svg + Reanimated — both from these values, so the
 * two cannot drift apart in timing or palette.
 */

import { BLOOM_STROKE_LENGTHS } from './sharepicBloomLengths';
import { BLOOM_STROKES, BLOOM_TINT, BLOOM_VIEWBOX, type BloomStroke } from './sharepicBloomPaths';

export { BLOOM_STROKES, BLOOM_TINT, BLOOM_VIEWBOX, type BloomStroke };

/** Wilting takes this long; the flower is redrawn straight after. */
export const WILT_S = 1.7;
/** When the sunflower's tint fades in, and how long that takes. */
export const TINT_DELAY_S = 4.8;
export const TINT_DURATION_S = 0.8;
export const TINT_OPACITY = 0.14;
/** Easing of one stroke being drawn (CSS `cubic-bezier`). */
export const DRAW_BEZIER = [0.45, 0.05, 0.3, 1] as const;

/** Tanne/Klee on Sand, lifted for dark mode. */
export const BLOOM_COLORS = {
  light: { ground: '#f5f1e9', t: '#005538', k: '#008939' },
  dark: { ground: '#14201a', t: '#cfe8c4', k: '#8abd24' },
} as const;

export type BloomFlower = {
  /** Group transform of its strokes; '' is the sunflower. */
  key: string;
  strokes: ReadonlyArray<BloomStroke>;
  /** Path length of each stroke, same index as `strokes`. */
  lengths: ReadonlyArray<number>;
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
  const groups = new Map<string, { strokes: BloomStroke[]; lengths: number[] }>();
  BLOOM_STROKES.forEach((stroke, i) => {
    const key = stroke[5] ?? '';
    const group = groups.get(key) ?? { strokes: [], lengths: [] };
    group.strokes.push(stroke);
    group.lengths.push(BLOOM_STROKE_LENGTHS[i] ?? 1);
    groups.set(key, group);
  });
  let meadow = 0;
  return [...groups].map(([key, { strokes, lengths }]) => ({
    key,
    strokes,
    lengths,
    firstDelayS: Math.min(...strokes.map((stroke) => stroke[2])),
    periodS: key === '' ? SUNFLOWER_PERIOD_S : MEADOW_PERIODS_S[meadow++ % MEADOW_PERIODS_S.length],
  }));
}

export const BLOOM_FLOWERS = groupFlowers();

/**
 * When each turn's drawing began, keyed by message id. The bloom changes hands
 * while a sharepic is made — first the running tool call draws it, then the
 * card while the picture renders — and each hand mounts a fresh element.
 * Anchoring both to the same start lets the second continue the stroke the
 * first was on instead of starting the flower over.
 */
const bloomStarts = new Map<string, number>();
const MAX_ANCHORS = 32;

/** Milliseconds since this turn's bloom began; every flower derives its phase from it. */
export function bloomElapsedMs(anchor: string | null): number {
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
