import { type JSX, type ReactNode } from 'react';

import { type StudioFormatId } from '../studioFormats';

/**
 * The miniature of each format tile: an abstract drawing in the format's
 * proportions, one motif per format so the strip reads at a glance. Decorative
 * (the tile's text names it); the greens are the fixed CD values and stay the
 * same in dark mode, as a design would.
 */

const TANNE = '#005538';
const KLEE = '#008939';
const GRAS = '#8ABD24';
const MINT = '#77F6A5';
const LIME = '#BEFF60';
const PALE = '#E3F3E8';
const WHITE = '#fff';

function Thumb({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}): JSX.Element {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="block size-full"
      aria-hidden
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const FORMAT_THUMBS: Record<StudioFormatId, JSX.Element> = {
  // Two tilted bars: the sharepic's headline bands.
  sharepic: (
    <Thumb width={80} height={100}>
      <rect width="80" height="100" fill={TANNE} />
      <circle cx="68" cy="14" r="26" fill={KLEE} />
      <g transform="rotate(-6 40 58)">
        <rect x="10" y="44" width="46" height="13" fill={LIME} />
        <rect x="18" y="60" width="52" height="13" fill={WHITE} />
      </g>
    </Thumb>
  ),
  // Four quarters, each a different cut.
  quadrat: (
    <Thumb width={100} height={100}>
      <rect width="100" height="100" fill={PALE} />
      <rect width="50" height="50" fill={TANNE} />
      <circle cx="50" cy="50" r="50" fill={GRAS} clipPath="inset(0 0 50% 50%)" />
      <path d="M0 100 A50 50 0 0 1 50 50 V100Z" fill={KLEE} />
      <rect x="50" y="50" width="50" height="50" fill={MINT} />
      <circle cx="75" cy="75" r="14" fill={TANNE} />
    </Thumb>
  ),
  // Progress segments on top, one big dot.
  story: (
    <Thumb width={56.25} height={100}>
      <rect width="56.25" height="100" fill={KLEE} />
      <path d="M0 62 Q28 40 56.25 60 V100 H0Z" fill={TANNE} />
      <rect x="5" y="6" width="13.5" height="2.5" rx="1.25" fill={WHITE} />
      <rect x="21.5" y="6" width="13.5" height="2.5" rx="1.25" fill={WHITE} opacity=".5" />
      <rect x="38" y="6" width="13.5" height="2.5" rx="1.25" fill={WHITE} opacity=".5" />
      <circle cx="28" cy="46" r="15" fill={LIME} />
    </Thumb>
  ),
  // A slide with a bar chart.
  praesentation: (
    <Thumb width={100} height={56.25}>
      <rect width="100" height="56.25" fill={WHITE} />
      <rect width="100" height="9" fill={TANNE} />
      <rect x="14" y="34" width="12" height="14" fill={MINT} />
      <rect x="32" y="26" width="12" height="22" fill={GRAS} />
      <rect x="50" y="30" width="12" height="18" fill={KLEE} />
      <rect x="68" y="17" width="12" height="31" fill={TANNE} />
      <rect x="10" y="48" width="80" height="1.5" fill={TANNE} />
    </Thumb>
  ),
  // A diagonal split.
  'post-landscape': (
    <Thumb width={100} height={52.5}>
      <rect width="100" height="52.5" fill={GRAS} />
      <path d="M0 0 H62 L38 52.5 H0Z" fill={TANNE} />
      <circle cx="78" cy="26" r="11" fill={WHITE} />
    </Thumb>
  ),
  // The flap of an envelope.
  'newsletter-header': (
    <Thumb width={100} height={33.3}>
      <rect width="100" height="33.3" fill={TANNE} />
      <path d="M0 0 L50 24 L100 0" fill="none" stroke={MINT} strokeWidth="3" />
      <path d="M0 33.3 L34 14 M100 33.3 L66 14" stroke={KLEE} strokeWidth="3" />
    </Thumb>
  ),
  // Overlapping circles.
  'cover-wide': (
    <Thumb width={100} height={38}>
      <rect width="100" height="38" fill={PALE} />
      <circle cx="30" cy="19" r="22" fill={KLEE} />
      <circle cx="52" cy="19" r="22" fill={GRAS} opacity=".85" />
      <circle cx="74" cy="19" r="22" fill={TANNE} opacity=".85" />
    </Thumb>
  ),
  // A browser window.
  'web-banner': (
    <Thumb width={100} height={37.5}>
      <rect width="100" height="37.5" fill={WHITE} />
      <rect width="100" height="8" fill={PALE} />
      <circle cx="5" cy="4" r="1.5" fill={KLEE} />
      <circle cx="10" cy="4" r="1.5" fill={GRAS} />
      <circle cx="15" cy="4" r="1.5" fill={MINT} />
      <rect x="6" y="13" width="88" height="19" rx="2" fill={TANNE} />
      <rect x="62" y="13" width="32" height="19" rx="2" fill={LIME} />
    </Thumb>
  ),
  // Play.
  reel: (
    <Thumb width={56.25} height={100}>
      <rect width="56.25" height="100" fill={TANNE} />
      <circle cx="28" cy="50" r="17" fill={MINT} />
      <path d="M23 41 L37 50 L23 59Z" fill={TANNE} />
      <rect x="8" y="88" width="40" height="2.5" rx="1.25" fill={WHITE} opacity=".4" />
      <rect x="8" y="88" width="16" height="2.5" rx="1.25" fill={LIME} />
    </Thumb>
  ),
  // Caption lines at the bottom.
  untertitel: (
    <Thumb width={56.25} height={100}>
      <rect width="56.25" height="100" fill={GRAS} />
      <circle cx="28" cy="38" r="12" fill={WHITE} />
      <path d="M6 100 A22 26 0 0 1 50 100Z" fill={WHITE} />
      <rect x="9" y="72" width="38" height="7" rx="1.5" fill={TANNE} />
      <rect x="15" y="82" width="26" height="7" rx="1.5" fill={TANNE} />
    </Thumb>
  ),
  // A cut-out with its white edge.
  sticker: (
    <Thumb width={100} height={100}>
      <rect width="100" height="100" fill={PALE} />
      <path
        d="M50 14 L60 36 L84 38 L66 54 L72 78 L50 65 L28 78 L34 54 L16 38 L40 36Z"
        fill={KLEE}
        stroke={WHITE}
        strokeWidth="8"
        strokeLinejoin="round"
      />
    </Thumb>
  ),
  // Notes and a connector on a dotted board.
  whiteboard: (
    <Thumb width={100} height={75}>
      <rect width="100" height="75" fill={WHITE} />
      <rect width="100" height="75" fill={PALE} opacity=".5" />
      <path d="M34 26 C48 26 46 52 60 52" stroke={TANNE} strokeWidth="1.6" fill="none" />
      <rect x="10" y="12" width="26" height="24" fill={MINT} transform="rotate(-4 23 24)" />
      <rect x="58" y="40" width="28" height="24" fill={GRAS} transform="rotate(3 72 52)" />
      <circle cx="74" cy="18" r="9" fill={TANNE} />
    </Thumb>
  ),
};
