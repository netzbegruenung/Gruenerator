import { type StudioFormatId } from '@gruenerator/shared/studio';
import { type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

/**
 * The miniature of each format tile, ported from the web Studio
 * (`apps/web/src/features/studio/components/formatThumbs.tsx`): one familiar
 * symbol per format, drawn in the format's proportions. Decorative (the tile's
 * text names it). The greens follow the country and stay the same in dark mode.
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
        <Rect width="80" height="100" fill={WHITE} />
        <Circle cx="9" cy="9" r="4.5" fill={p.mid} />
        <Rect x="17" y="7" width="26" height="4" rx="2" fill={p.pale} />
        <Rect y="18" width="80" height="58" fill={p.dark} />
        <Rect
          x="26"
          y="33"
          width="28"
          height="28"
          rx="8"
          fill="none"
          stroke={p.accent}
          strokeWidth="4"
        />
        <Circle cx="40" cy="47" r="6.5" fill="none" stroke={p.accent} strokeWidth="4" />
        <Circle cx="48.5" cy="38.5" r="2" fill={p.accent} />
        <Path d="M11 84c-2.5-5-9.5-1.5-5 4.5l5 5 5-5c4.5-6-2.5-9.5-5-4.5z" fill={p.mid} />
        <Rect x="22" y="83" width="34" height="4" rx="2" fill={p.pale} />
        <Rect x="22" y="90" width="22" height="4" rx="2" fill={p.pale} />
      </>
    ),
  },
  // A square picture with a thumbs-up under it.
  quadrat: {
    width: 100,
    height: 100,
    draw: (p) => (
      <>
        <Rect width="100" height="100" fill={WHITE} />
        <Rect width="100" height="68" fill={p.soft} />
        <Circle cx="72" cy="22" r="10" fill={WHITE} />
        <Path d="M0 68 L30 32 L52 56 L66 44 L100 68Z" fill={p.dark} />
        <Path d="M0 68 L30 32 L44 48 L26 68Z" fill={p.mid} />
        <Path
          d="M12 92V80h5l6-10c3.5 0 5 2.5 4 5.5L26 80h9c2.5 0 4 2 3 4.5l-2.5 7c-.5 1.5-1.5 2-3 2H17z"
          fill={p.mid}
        />
        <Rect x="46" y="80" width="40" height="5" rx="2.5" fill={p.pale} />
        <Rect x="46" y="89" width="26" height="5" rx="2.5" fill={p.pale} />
      </>
    ),
  },
  // Progress segments, avatar ring and the reply field.
  story: {
    width: 56.25,
    height: 100,
    draw: (p) => (
      <>
        <Rect width="56.25" height="100" fill={p.mid} />
        <Path d="M0 60 Q28 40 56.25 58V100H0Z" fill={p.dark} />
        <Rect x="4" y="4" width="14.5" height="2.5" rx="1.25" fill={WHITE} />
        <Rect x="20.8" y="4" width="14.5" height="2.5" rx="1.25" fill={WHITE} opacity=".45" />
        <Rect x="37.6" y="4" width="14.5" height="2.5" rx="1.25" fill={WHITE} opacity=".45" />
        <Circle cx="10" cy="15" r="4" fill={WHITE} stroke={p.accent} strokeWidth="2" />
        <Rect x="18" y="13" width="18" height="3.5" rx="1.75" fill={WHITE} opacity=".9" />
        <Rect
          x="6"
          y="86"
          width="34"
          height="8"
          rx="4"
          fill="none"
          stroke={WHITE}
          strokeWidth="1.8"
        />
        <Path d="M45 87l7 3-7 3 1.5-3z" fill={WHITE} />
      </>
    ),
  },
  // The editor itself: a preview with play on top, the timeline with its playhead below.
  reel: {
    width: 56.25,
    height: 100,
    draw: (p) => (
      <>
        <Rect width="56.25" height="100" fill={p.dark} />
        <Rect x="5" y="6" width="46.25" height="50" rx="3" fill={p.mid} />
        <Circle cx="28.1" cy="31" r="11" fill={p.soft} />
        <Path d="M24.5 24.5L35 31l-10.5 6.5z" fill={p.dark} />
        <Rect x="5" y="64" width="24" height="7" rx="2" fill={p.light} />
        <Rect x="31" y="64" width="20.25" height="7" rx="2" fill={p.soft} />
        <Rect x="5" y="75" width="14" height="7" rx="2" fill={p.accent} />
        <Rect x="21" y="75" width="30.25" height="7" rx="2" fill={p.light} />
        <Rect x="12" y="86" width="30" height="5" rx="2" fill={WHITE} opacity=".5" />
        <Rect x="33" y="60" width="1.5" height="34" fill={WHITE} />
        <Circle cx="33.75" cy="60" r="2.5" fill={WHITE} />
      </>
    ),
  },
  // Raw clips cut into one piece by the model: clips, a cut line, a spark.
  'ki-schnitt': {
    width: 56.25,
    height: 100,
    draw: (p) => (
      <>
        <Rect width="56.25" height="100" fill={p.pale} />
        <Rect x="6" y="14" width="26" height="18" rx="3" fill={p.light} />
        <Rect x="24" y="38" width="26" height="18" rx="3" fill={p.mid} />
        <Rect x="6" y="62" width="26" height="18" rx="3" fill={p.soft} />
        <Path d="M28.1 8v84" stroke={p.dark} strokeWidth="1.5" strokeDasharray="4 3" />
        <Path d="M42 12l2.2 5.8L50 20l-5.8 2.2L42 28l-2.2-5.8L34 20l5.8-2.2z" fill={p.dark} />
        <Path d="M44 70l1.4 3.6L49 75l-3.6 1.4L44 80l-1.4-3.6L39 75l3.6-1.4z" fill={p.dark} />
      </>
    ),
  },
  // A speaker with a caption box.
  untertitel: {
    width: 56.25,
    height: 100,
    draw: (p) => (
      <>
        <Rect width="56.25" height="100" fill={p.light} />
        <Circle cx="28.1" cy="36" r="11" fill={WHITE} />
        <Path d="M6 100A22 30 0 0 1 50.25 100Z" fill={WHITE} />
        <Rect x="6" y="70" width="44.25" height="20" rx="3" fill={p.dark} />
        <Rect x="11" y="75" width="18" height="4" rx="2" fill={WHITE} />
        <Rect x="31.5" y="75" width="13" height="4" rx="2" fill={p.accent} />
        <Rect x="15" y="82" width="26" height="4" rx="2" fill={WHITE} />
      </>
    ),
  },
  // A slide: lines and a pie chart.
  praesentation: {
    width: 100,
    height: 56.25,
    draw: (p) => (
      <>
        <Rect width="100" height="56.25" fill={WHITE} />
        <Rect width="100" height="7" fill={p.dark} />
        <Rect x="9" y="16" width="34" height="6" rx="2" fill={p.dark} />
        <Rect x="9" y="27" width="40" height="4" rx="2" fill={p.pale} />
        <Rect x="9" y="35" width="40" height="4" rx="2" fill={p.pale} />
        <Rect x="9" y="43" width="26" height="4" rx="2" fill={p.pale} />
        <Circle cx="74" cy="33" r="15" fill={p.light} />
        <Path d="M74 33V18A15 15 0 0 1 89 33Z" fill={p.dark} />
      </>
    ),
  },
  // The picture symbol, landscape.
  'post-landscape': {
    width: 100,
    height: 52.5,
    draw: (p) => (
      <>
        <Rect width="100" height="52.5" fill={p.soft} />
        <Circle cx="76" cy="15" r="8" fill={WHITE} />
        <Path d="M0 52.5L32 16L56 40L70 28L100 52.5Z" fill={p.dark} />
        <Path d="M0 52.5L32 16L46 31L26 52.5Z" fill={p.mid} />
      </>
    ),
  },
  // An envelope and a subject line.
  'newsletter-header': {
    width: 100,
    height: 33.3,
    draw: (p) => (
      <>
        <Rect width="100" height="33.3" fill={p.dark} />
        <Rect x="8" y="6.5" width="30" height="20.3" rx="2" fill={WHITE} />
        <Path
          d="M8.5 7.5L23 19L37.5 7.5"
          fill="none"
          stroke={p.mid}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <Rect x="46" y="9" width="44" height="5" rx="2.5" fill={p.accent} />
        <Rect x="46" y="19" width="30" height="4" rx="2" fill={WHITE} opacity=".7" />
      </>
    ),
  },
  // A profile page: cover band with the avatar overlapping it.
  'cover-wide': {
    width: 100,
    height: 38,
    draw: (p) => (
      <>
        <Rect width="100" height="38" fill={WHITE} />
        <Rect width="100" height="24" fill={p.mid} />
        <Path d="M0 24Q30 6 56 18T100 10V24Z" fill={p.dark} />
        <Circle cx="82" cy="8" r="4" fill={p.accent} />
        <Circle cx="17" cy="25" r="10" fill={WHITE} />
        <Circle cx="17" cy="25" r="8" fill={p.light} />
        <Circle cx="17" cy="22.5" r="3" fill={WHITE} />
        <Path d="M11 30.5a6 5 0 0 1 12 0a8 8 0 0 1-12 0z" fill={WHITE} />
        <Rect x="31" y="28" width="30" height="4" rx="2" fill={p.dark} />
      </>
    ),
  },
  // A browser window with its hero.
  'web-banner': {
    width: 100,
    height: 37.5,
    draw: (p) => (
      <>
        <Rect width="100" height="37.5" fill={WHITE} />
        <Rect width="100" height="8" fill={p.pale} />
        <Circle cx="5" cy="4" r="1.5" fill={p.mid} />
        <Circle cx="10" cy="4" r="1.5" fill={p.light} />
        <Circle cx="15" cy="4" r="1.5" fill={p.soft} />
        <Rect x="22" y="2" width="56" height="4" rx="2" fill={WHITE} />
        <Rect x="5" y="11" width="90" height="22" rx="2" fill={p.dark} />
        <Rect x="11" y="16" width="34" height="5" rx="2.5" fill={WHITE} />
        <Rect x="11" y="24" width="18" height="5" rx="2.5" fill={p.accent} />
        <Circle cx="78" cy="22" r="7" fill={p.mid} />
      </>
    ),
  },
  // A sticker with a peeled corner.
  sticker: {
    width: 100,
    height: 100,
    draw: (p) => (
      <>
        <Rect width="100" height="100" fill={p.pale} />
        <Path d="M50 12a38 38 0 1 0 38 38L62 88A38 38 0 0 0 50 12z" fill={WHITE} />
        <Path d="M50 18a32 32 0 1 0 31.5 37.5L58 81.5A32 32 0 0 0 50 18z" fill={p.mid} />
        <Path d="M88 50c0 14-12 26-26 38c2-12 6-26 26-38z" fill={p.soft} />
        <Circle cx="39" cy="42" r="4" fill={WHITE} />
        <Circle cx="59" cy="42" r="4" fill={WHITE} />
        <Path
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
        <Rect width="100" height="75" fill={WHITE} />
        <Rect width="100" height="75" fill={p.pale} opacity=".5" />
        <G rotation="-4" origin="22, 22">
          <Rect x="9" y="10" width="26" height="24" fill={p.soft} />
          <Rect x="13" y="17" width="16" height="2.5" fill={p.dark} opacity=".5" />
          <Rect x="13" y="23" width="11" height="2.5" fill={p.dark} opacity=".5" />
        </G>
        <G rotation="3" origin="74, 50">
          <Rect x="60" y="38" width="28" height="24" fill={p.light} />
        </G>
        <Path d="M36 24C50 24 46 50 60 50" fill="none" stroke={p.dark} strokeWidth="1.8" />
        <Path d="M56 47l5 3-5 3z" fill={p.dark} />
        <Path
          d="M44 12q6-8 12 0t12 0t12 0"
          fill="none"
          stroke={p.mid}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <Path
          d="M30 52l14 5-6 2.5 5 6-3 2.5-5-6-3.5 5z"
          fill={p.dark}
          stroke={WHITE}
          strokeWidth="1.2"
        />
      </>
    ),
  },
};

/**
 * One format's miniature at the given height; the width follows the drawing's
 * own proportions. Hidden from screen readers (the tile's text names the format).
 */
export function FormatSymbol({
  id,
  locale,
  height,
}: {
  id: StudioFormatId;
  locale: BrandLocale;
  height: number;
}): ReactElement {
  const drawing = DRAWINGS[id];
  const width = (height * drawing.width) / drawing.height;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width, height }}
    >
      <Svg width={width} height={height} viewBox={`0 0 ${drawing.width} ${drawing.height}`}>
        {drawing.draw(PALETTES[locale])}
      </Svg>
    </View>
  );
}
