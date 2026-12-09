import { type JSX, type ReactNode } from 'react';

import { type StudioFormatId } from '../studioFormats';

/**
 * The miniature of each format tile: one familiar symbol per format, drawn in
 * the format's proportions, so the strip says what a format is for. Decorative
 * (the tile's text names it). The greens follow the country and stay the same
 * in dark mode, as a design would.
 */

type BrandLocale = 'de-DE' | 'de-AT';

interface Palette {
  dark: string;
  mid: string;
  light: string;
  soft: string;
  accent: string;
  pale: string;
}

/**
 * `dark` and the German `light` are CD colours (Tanne, Dunkelgrün, Hellgrün);
 * the rest are softer tints mixed from them, not CD values.
 */
const PALETTES: Record<BrandLocale, Palette> = {
  'de-DE': {
    dark: '#005538',
    mid: '#3F8F6B',
    light: '#6CCD87',
    soft: '#A8E6BF',
    accent: '#D6F5C0',
    pale: '#EAF6EE',
  },
  'de-AT': {
    dark: '#257639',
    mid: '#4C9A5B',
    light: '#7CC46A',
    soft: '#B9E0AC',
    accent: '#DDF1D2',
    pale: '#F0F8EC',
  },
};

const WHITE = '#fff';

interface Drawing {
  width: number;
  height: number;
  draw: (p: Palette) => ReactNode;
}

const DRAWINGS: Record<StudioFormatId, Drawing> = {
  // A post in the feed: avatar line, picture with a camera, a heart.
  sharepic: {
    width: 80,
    height: 100,
    draw: (p) => (
      <>
        <rect width="80" height="100" fill={WHITE} />
        <circle cx="9" cy="9" r="4.5" fill={p.mid} />
        <rect x="17" y="7" width="26" height="4" rx="2" fill={p.pale} />
        <rect y="18" width="80" height="58" fill={p.dark} />
        <rect
          x="26"
          y="33"
          width="28"
          height="28"
          rx="8"
          fill="none"
          stroke={p.accent}
          strokeWidth="4"
        />
        <circle cx="40" cy="47" r="6.5" fill="none" stroke={p.accent} strokeWidth="4" />
        <circle cx="48.5" cy="38.5" r="2" fill={p.accent} />
        <path
          d="M11 84c-2.500-5-9.500-1.500-5 4.500l5 5 5-5c4.500-6-2.500-9.500-5-4.500z"
          fill={p.mid}
        />
        <rect x="22" y="83" width="34" height="4" rx="2" fill={p.pale} />
        <rect x="22" y="90" width="22" height="4" rx="2" fill={p.pale} />
      </>
    ),
  },
  // A square picture with a thumbs-up under it.
  quadrat: {
    width: 100,
    height: 100,
    draw: (p) => (
      <>
        <rect width="100" height="100" fill={WHITE} />
        <rect width="100" height="68" fill={p.soft} />
        <circle cx="72" cy="22" r="10" fill={WHITE} />
        <path d="M0 68 L30 32 L52 56 L66 44 L100 68Z" fill={p.dark} />
        <path d="M0 68 L30 32 L44 48 L26 68Z" fill={p.mid} />
        <path
          d="M12 92V80h5l6-10c3.500 0 5 2.500 4 5.500L26 80h9c2.500 0 4 2 3 4.500l-2.500 7c-.5 1.500-1.500 2-3 2H17z"
          fill={p.mid}
        />
        <rect x="46" y="80" width="40" height="5" rx="2.500" fill={p.pale} />
        <rect x="46" y="89" width="26" height="5" rx="2.500" fill={p.pale} />
      </>
    ),
  },
  // Progress segments, avatar ring and the reply field.
  story: {
    width: 56.25,
    height: 100,
    draw: (p) => (
      <>
        <rect width="56.250" height="100" fill={p.mid} />
        <path d="M0 60 Q28 40 56.250 58V100H0Z" fill={p.dark} />
        <rect x="4" y="4" width="14.500" height="2.500" rx="1.250" fill={WHITE} />
        <rect
          x="20.800"
          y="4"
          width="14.500"
          height="2.500"
          rx="1.250"
          fill={WHITE}
          opacity=".45"
        />
        <rect
          x="37.600"
          y="4"
          width="14.500"
          height="2.500"
          rx="1.250"
          fill={WHITE}
          opacity=".45"
        />
        <circle cx="10" cy="15" r="4" fill={WHITE} stroke={p.accent} strokeWidth="2" />
        <rect x="18" y="13" width="18" height="3.500" rx="1.750" fill={WHITE} opacity=".9" />
        <rect
          x="6"
          y="86"
          width="34"
          height="8"
          rx="4"
          fill="none"
          stroke={WHITE}
          strokeWidth="1.800"
        />
        <path d="M45 87l7 3-7 3 1.500-3z" fill={WHITE} />
      </>
    ),
  },
  // A film strip with play.
  reel: {
    width: 56.25,
    height: 100,
    draw: (p) => (
      <>
        <rect width="56.250" height="100" fill={p.dark} />
        <g fill={WHITE} opacity=".35">
          <rect x="3" y="6" width="5" height="7" rx="1" />
          <rect x="48.250" y="6" width="5" height="7" rx="1" />
          <rect x="3" y="19" width="5" height="7" rx="1" />
          <rect x="48.250" y="19" width="5" height="7" rx="1" />
          <rect x="3" y="32" width="5" height="7" rx="1" />
          <rect x="48.250" y="32" width="5" height="7" rx="1" />
          <rect x="3" y="45" width="5" height="7" rx="1" />
          <rect x="48.250" y="45" width="5" height="7" rx="1" />
          <rect x="3" y="58" width="5" height="7" rx="1" />
          <rect x="48.250" y="58" width="5" height="7" rx="1" />
          <rect x="3" y="71" width="5" height="7" rx="1" />
          <rect x="48.250" y="71" width="5" height="7" rx="1" />
          <rect x="3" y="84" width="5" height="7" rx="1" />
          <rect x="48.250" y="84" width="5" height="7" rx="1" />
        </g>
        <circle cx="28.100" cy="50" r="15" fill={p.soft} />
        <path d="M23.500 41.500L37 50l-13.500 8.500z" fill={p.dark} />
      </>
    ),
  },
  // A speaker with a caption box.
  untertitel: {
    width: 56.25,
    height: 100,
    draw: (p) => (
      <>
        <rect width="56.250" height="100" fill={p.light} />
        <circle cx="28.100" cy="36" r="11" fill={WHITE} />
        <path d="M6 100A22 30 0 0 1 50.250 100Z" fill={WHITE} />
        <rect x="6" y="70" width="44.250" height="20" rx="3" fill={p.dark} />
        <rect x="11" y="75" width="18" height="4" rx="2" fill={WHITE} />
        <rect x="31.500" y="75" width="13" height="4" rx="2" fill={p.accent} />
        <rect x="15" y="82" width="26" height="4" rx="2" fill={WHITE} />
      </>
    ),
  },
  // A slide: lines and a pie chart.
  praesentation: {
    width: 100,
    height: 56.25,
    draw: (p) => (
      <>
        <rect width="100" height="56.250" fill={WHITE} />
        <rect width="100" height="7" fill={p.dark} />
        <rect x="9" y="16" width="34" height="6" rx="2" fill={p.dark} />
        <rect x="9" y="27" width="40" height="4" rx="2" fill={p.pale} />
        <rect x="9" y="35" width="40" height="4" rx="2" fill={p.pale} />
        <rect x="9" y="43" width="26" height="4" rx="2" fill={p.pale} />
        <circle cx="74" cy="33" r="15" fill={p.light} />
        <path d="M74 33V18A15 15 0 0 1 89 33Z" fill={p.dark} />
      </>
    ),
  },
  // The picture symbol, landscape.
  'post-landscape': {
    width: 100,
    height: 52.5,
    draw: (p) => (
      <>
        <rect width="100" height="52.500" fill={p.soft} />
        <circle cx="76" cy="15" r="8" fill={WHITE} />
        <path d="M0 52.500L32 16L56 40L70 28L100 52.500Z" fill={p.dark} />
        <path d="M0 52.500L32 16L46 31L26 52.500Z" fill={p.mid} />
      </>
    ),
  },
  // An envelope and a subject line.
  'newsletter-header': {
    width: 100,
    height: 33.3,
    draw: (p) => (
      <>
        <rect width="100" height="33.300" fill={p.dark} />
        <rect x="8" y="6.500" width="30" height="20.300" rx="2" fill={WHITE} />
        <path
          d="M8.500 7.500L23 19L37.500 7.500"
          fill="none"
          stroke={p.mid}
          strokeWidth="2.200"
          strokeLinejoin="round"
        />
        <rect x="46" y="9" width="44" height="5" rx="2.500" fill={p.accent} />
        <rect x="46" y="19" width="30" height="4" rx="2" fill={WHITE} opacity=".7" />
      </>
    ),
  },
  // A profile page: cover band with the avatar overlapping it.
  'cover-wide': {
    width: 100,
    height: 38,
    draw: (p) => (
      <>
        <rect width="100" height="38" fill={WHITE} />
        <rect width="100" height="24" fill={p.mid} />
        <path d="M0 24Q30 6 56 18T100 10V24Z" fill={p.dark} />
        <circle cx="82" cy="8" r="4" fill={p.accent} />
        <circle cx="17" cy="25" r="10" fill={WHITE} />
        <circle cx="17" cy="25" r="8" fill={p.light} />
        <circle cx="17" cy="22.500" r="3" fill={WHITE} />
        <path d="M11 30.500a6 5 0 0 1 12 0a8 8 0 0 1-12 0z" fill={WHITE} />
        <rect x="31" y="28" width="30" height="4" rx="2" fill={p.dark} />
      </>
    ),
  },
  // A browser window with its hero.
  'web-banner': {
    width: 100,
    height: 37.5,
    draw: (p) => (
      <>
        <rect width="100" height="37.500" fill={WHITE} />
        <rect width="100" height="8" fill={p.pale} />
        <circle cx="5" cy="4" r="1.500" fill={p.mid} />
        <circle cx="10" cy="4" r="1.500" fill={p.light} />
        <circle cx="15" cy="4" r="1.500" fill={p.soft} />
        <rect x="22" y="2" width="56" height="4" rx="2" fill={WHITE} />
        <rect x="5" y="11" width="90" height="22" rx="2" fill={p.dark} />
        <rect x="11" y="16" width="34" height="5" rx="2.500" fill={WHITE} />
        <rect x="11" y="24" width="18" height="5" rx="2.500" fill={p.accent} />
        <circle cx="78" cy="22" r="7" fill={p.mid} />
      </>
    ),
  },
  // A sticker with a peeled corner.
  sticker: {
    width: 100,
    height: 100,
    draw: (p) => (
      <>
        <rect width="100" height="100" fill={p.pale} />
        <path d="M50 12a38 38 0 1 0 38 38L62 88A38 38 0 0 0 50 12z" fill={WHITE} />
        <path d="M50 18a32 32 0 1 0 31.500 37.500L58 81.500A32 32 0 0 0 50 18z" fill={p.mid} />
        <path d="M88 50c0 14-12 26-26 38c2-12 6-26 26-38z" fill={p.soft} />
        <circle cx="39" cy="42" r="4" fill={WHITE} />
        <circle cx="59" cy="42" r="4" fill={WHITE} />
        <path
          d="M36 54q13 12 26 0"
          fill="none"
          stroke={WHITE}
          strokeWidth="4"
          strokeLinecap="round"
        />
      </>
    ),
  },
  // Notes, a connector, a pen stroke and a cursor.
  whiteboard: {
    width: 100,
    height: 75,
    draw: (p) => (
      <>
        <rect width="100" height="75" fill={WHITE} />
        <rect width="100" height="75" fill={p.pale} opacity=".5" />
        <rect x="9" y="10" width="26" height="24" fill={p.soft} transform="rotate(-4 22 22)" />
        <rect
          x="13"
          y="17"
          width="16"
          height="2.500"
          fill={p.dark}
          opacity=".5"
          transform="rotate(-4 22 22)"
        />
        <rect
          x="13"
          y="23"
          width="11"
          height="2.500"
          fill={p.dark}
          opacity=".5"
          transform="rotate(-4 22 22)"
        />
        <rect x="60" y="38" width="28" height="24" fill={p.light} transform="rotate(3 74 50)" />
        <path d="M36 24C50 24 46 50 60 50" fill="none" stroke={p.dark} strokeWidth="1.800" />
        <path d="M56 47l5 3-5 3z" fill={p.dark} />
        <path
          d="M44 12q6-8 12 0t12 0t12 0"
          fill="none"
          stroke={p.mid}
          strokeWidth="2.500"
          strokeLinecap="round"
        />
        <path
          d="M30 52l14 5-6 2.500 5 6-3 2.500-5-6-3.500 5z"
          fill={p.dark}
          stroke={WHITE}
          strokeWidth="1.200"
        />
      </>
    ),
  },
  // A business card: mark on the left, name and contact lines.
  visitenkarte: {
    width: 85,
    height: 55,
    draw: (p) => (
      <>
        <rect width="85" height="55" fill={WHITE} />
        <rect width="27" height="55" fill={p.dark} />
        <circle cx="13.5" cy="27.5" r="7" fill={p.soft} />
        <rect x="34" y="14" width="34" height="6" rx="3" fill={p.dark} />
        <rect x="34" y="25" width="24" height="4" rx="2" fill={p.light} />
        <rect x="34" y="36" width="40" height="3.5" rx="1.75" fill={p.pale} />
        <rect x="34" y="43" width="30" height="3.5" rx="1.75" fill={p.pale} />
      </>
    ),
  },
  // A postcard: picture above, stamp and address lines below.
  postkarte: {
    width: 71,
    height: 100,
    draw: (p) => (
      <>
        <rect width="71" height="100" fill={WHITE} />
        <rect width="71" height="56" fill={p.soft} />
        <circle cx="52" cy="16" r="7" fill={WHITE} />
        <path d="M0 56L24 24L42 44L52 35L71 56Z" fill={p.dark} />
        <rect x="50" y="63" width="14" height="17" rx="1.5" fill={p.light} />
        <rect x="8" y="66" width="32" height="4" rx="2" fill={p.dark} />
        <rect x="8" y="76" width="36" height="3.5" rx="1.75" fill={p.pale} />
        <rect x="8" y="84" width="36" height="3.5" rx="1.75" fill={p.pale} />
        <rect x="8" y="92" width="24" height="3.5" rx="1.75" fill={p.pale} />
      </>
    ),
  },
};

export function FormatThumb({
  format,
  locale,
}: {
  format: StudioFormatId;
  locale: BrandLocale;
}): JSX.Element {
  const drawing = DRAWINGS[format];
  return (
    <svg
      viewBox={`0 0 ${drawing.width} ${drawing.height}`}
      className="block size-full"
      aria-hidden
      focusable="false"
    >
      {drawing.draw(PALETTES[locale])}
    </svg>
  );
}
