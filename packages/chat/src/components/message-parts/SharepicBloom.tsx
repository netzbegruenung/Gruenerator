'use client';

import { useEffect, useState } from 'react';

import { cn } from '../../lib/utils';

import { BLOOM_STROKES, BLOOM_TINT, BLOOM_VIEWBOX } from './sharepicBloomPaths';

/** One drawing runs ~5.2 s; it then rests, fades and draws again. */
const LOOP_MS = 9_000;
const FADE_MS = 500;
const TINT_DELAY_S = 4.8;

/**
 * When each turn's drawing began, keyed by message id. The bloom changes hands
 * while a sharepic is made — first the running tool call draws it, then the
 * card while Konva renders — and each hand mounts a fresh element. Anchoring
 * both to the same start lets the second continue the stroke the first was
 * on instead of starting the flower over.
 */
const bloomStarts = new Map<string, number>();
const MAX_ANCHORS = 32;

function bloomOffsetMs(anchor: string | null): number {
  if (anchor == null) return 0;
  const now = Date.now();
  const start = bloomStarts.get(anchor);
  if (start != null) return (now - start) % LOOP_MS;
  if (bloomStarts.size >= MAX_ANCHORS) {
    const oldest = bloomStarts.keys().next();
    if (!oldest.done) bloomStarts.delete(oldest.value);
  }
  bloomStarts.set(anchor, now);
  return 0;
}

/**
 * The placeholder a sharepic sits in while it is drafted and drawn: the
 * sunflower and meadow from the Sharepic launch video, drawn stroke by stroke
 * in the frame the picture will fill. Deliberately wordless — the turn's own
 * sentence says what is being made; this only shows that something grows.
 *
 * Reduced motion shows the finished drawing (CSS), and the loop stays off.
 */
export function SharepicBloom({
  anchor = null,
  className,
}: {
  /** Message id; every bloom of one turn draws on the same clock. */
  anchor?: string | null;
  className?: string;
}) {
  // Where in the loop this mount joins; 0 after the first redraw.
  const [offsetMs, setOffsetMs] = useState(() => bloomOffsetMs(anchor));
  const [cycle, setCycle] = useState(0);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const fadeIn = Math.max(0, LOOP_MS - FADE_MS - offsetMs);
    const fade = setTimeout(() => setFading(true), fadeIn);
    const redraw = setTimeout(() => {
      setFading(false);
      setOffsetMs(0);
      setCycle((c) => c + 1);
    }, fadeIn + FADE_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(redraw);
    };
  }, [cycle, offsetMs]);

  const shift = offsetMs / 1000;

  return (
    <div
      role="status"
      aria-label="Sharepic entsteht"
      className={cn('sharepic-bloom relative overflow-hidden', className)}
    >
      <svg
        key={cycle}
        viewBox={BLOOM_VIEWBOX}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
        className={cn('absolute inset-0 h-full w-full', fading && 'sharepic-bloom-out')}
      >
        <circle
          className="bloom-tint"
          cx={BLOOM_TINT.cx}
          cy={BLOOM_TINT.cy}
          r={BLOOM_TINT.r}
          style={{ animationDelay: `${TINT_DELAY_S - shift}s` }}
        />
        {BLOOM_STROKES.map(([tone, width, delay, duration, d, transform], i) => (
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
              animationDelay: `${delay - shift}s`,
              animationDuration: `${duration}s`,
            }}
          />
        ))}
      </svg>
    </div>
  );
}
