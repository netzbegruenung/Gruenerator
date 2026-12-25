import { type StudioFormatId } from './formats.js';

/**
 * The miniature of each format tile: one familiar symbol per format, drawn in
 * the format's proportions, so the strip says what a format is for. Decorative
 * (the tile's text names it). The greens follow the country and stay the same
 * in dark mode, as a design would.
 *
 * Plain shape data, so web (DOM `<svg>`) and app (`react-native-svg`) draw the
 * same pictures from one source. Attributes use React prop names.
 */

export type ThumbLocale = 'de-DE' | 'de-AT';

export interface ThumbPalette {
  dark: string;
  mid: string;
  light: string;
  soft: string;
  accent: string;
  pale: string;
}

export type ThumbColor = keyof ThumbPalette | 'white' | 'none';

export interface ThumbShape {
  tag: 'rect' | 'circle' | 'path';
  /** Geometry and presentation attributes (strokeWidth, opacity, transform …). */
  attrs: Readonly<Record<string, string>>;
  fill?: ThumbColor;
  stroke?: ThumbColor;
}

export interface FormatThumbDrawing {
  width: number;
  height: number;
  shapes: readonly ThumbShape[];
}

/**
 * `dark` and the German `light` are CD colours (Tanne, Dunkelgrün, Hellgrün);
 * the rest are softer tints mixed from them, not CD values.
 */
export const THUMB_PALETTES: Record<ThumbLocale, ThumbPalette> = {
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

export function thumbColor(color: ThumbColor, palette: ThumbPalette): string {
  if (color === 'white') return '#fff';
  if (color === 'none') return 'none';
  return palette[color];
}

const rect = (
  attrs: Record<string, string>,
  fill: ThumbColor,
  more?: Partial<ThumbShape>
): ThumbShape => ({
  tag: 'rect',
  attrs,
  fill,
  ...more,
});
const circle = (
  attrs: Record<string, string>,
  fill: ThumbColor,
  more?: Partial<ThumbShape>
): ThumbShape => ({
  tag: 'circle',
  attrs,
  fill,
  ...more,
});
const path = (
  d: string,
  fill: ThumbColor,
  more?: Partial<ThumbShape> & { attrs?: Record<string, string> }
): ThumbShape => ({
  tag: 'path',
  fill,
  ...more,
  attrs: { d, ...more?.attrs },
});

export const FORMAT_THUMBS: Record<StudioFormatId, FormatThumbDrawing> = {
  // A post in the feed: avatar line, picture with a camera, a heart.
  sharepic: {
    width: 80,
    height: 100,
    shapes: [
      rect({ width: '80', height: '100' }, 'white'),
      circle({ cx: '9', cy: '9', r: '4.5' }, 'mid'),
      rect({ x: '17', y: '7', width: '26', height: '4', rx: '2' }, 'pale'),
      rect({ y: '18', width: '80', height: '58' }, 'dark'),
      rect({ x: '26', y: '33', width: '28', height: '28', rx: '8', strokeWidth: '4' }, 'none', {
        stroke: 'accent',
      }),
      circle({ cx: '40', cy: '47', r: '6.5', strokeWidth: '4' }, 'none', { stroke: 'accent' }),
      circle({ cx: '48.5', cy: '38.5', r: '2' }, 'accent'),
      path('M11 84c-2.500-5-9.500-1.500-5 4.500l5 5 5-5c4.500-6-2.500-9.500-5-4.500z', 'mid'),
      rect({ x: '22', y: '83', width: '34', height: '4', rx: '2' }, 'pale'),
      rect({ x: '22', y: '90', width: '22', height: '4', rx: '2' }, 'pale'),
    ],
  },
  // A square picture with a thumbs-up under it.
  quadrat: {
    width: 100,
    height: 100,
    shapes: [
      rect({ width: '100', height: '100' }, 'white'),
      rect({ width: '100', height: '68' }, 'soft'),
      circle({ cx: '72', cy: '22', r: '10' }, 'white'),
      path('M0 68 L30 32 L52 56 L66 44 L100 68Z', 'dark'),
      path('M0 68 L30 32 L44 48 L26 68Z', 'mid'),
      path(
        'M12 92V80h5l6-10c3.500 0 5 2.500 4 5.500L26 80h9c2.500 0 4 2 3 4.500l-2.500 7c-.5 1.500-1.500 2-3 2H17z',
        'mid'
      ),
      rect({ x: '46', y: '80', width: '40', height: '5', rx: '2.500' }, 'pale'),
      rect({ x: '46', y: '89', width: '26', height: '5', rx: '2.500' }, 'pale'),
    ],
  },
  // Progress segments, avatar ring and the reply field.
  story: {
    width: 56.25,
    height: 100,
    shapes: [
      rect({ width: '56.250', height: '100' }, 'mid'),
      path('M0 60 Q28 40 56.250 58V100H0Z', 'dark'),
      rect({ x: '4', y: '4', width: '14.500', height: '2.500', rx: '1.250' }, 'white'),
      rect(
        { x: '20.800', y: '4', width: '14.500', height: '2.500', rx: '1.250', opacity: '.45' },
        'white'
      ),
      rect(
        { x: '37.600', y: '4', width: '14.500', height: '2.500', rx: '1.250', opacity: '.45' },
        'white'
      ),
      circle({ cx: '10', cy: '15', r: '4', strokeWidth: '2' }, 'white', { stroke: 'accent' }),
      rect({ x: '18', y: '13', width: '18', height: '3.500', rx: '1.750', opacity: '.9' }, 'white'),
      rect({ x: '6', y: '86', width: '34', height: '8', rx: '4', strokeWidth: '1.800' }, 'none', {
        stroke: 'white',
      }),
      path('M45 87l7 3-7 3 1.500-3z', 'white'),
    ],
  },
  // The editor itself: a preview with play on top, the timeline with its playhead below.
  reel: {
    width: 56.25,
    height: 100,
    shapes: [
      rect({ width: '56.250', height: '100' }, 'dark'),
      rect({ x: '5', y: '6', width: '46.250', height: '50', rx: '3' }, 'mid'),
      circle({ cx: '28.100', cy: '31', r: '11' }, 'soft'),
      path('M24.500 24.500L35 31l-10.500 6.500z', 'dark'),
      rect({ x: '5', y: '64', width: '24', height: '7', rx: '2' }, 'light'),
      rect({ x: '31', y: '64', width: '20.250', height: '7', rx: '2' }, 'soft'),
      rect({ x: '5', y: '75', width: '14', height: '7', rx: '2' }, 'accent'),
      rect({ x: '21', y: '75', width: '30.250', height: '7', rx: '2' }, 'light'),
      rect({ x: '12', y: '86', width: '30', height: '5', rx: '2', opacity: '.5' }, 'white'),
      rect({ x: '33', y: '60', width: '1.500', height: '34' }, 'white'),
      circle({ cx: '33.750', cy: '60', r: '2.500' }, 'white'),
    ],
  },
  // Raw clips cut into one piece by the model: clips, a cut line, a spark.
  'ki-schnitt': {
    width: 56.25,
    height: 100,
    shapes: [
      rect({ width: '56.250', height: '100' }, 'pale'),
      rect({ x: '6', y: '14', width: '26', height: '18', rx: '3' }, 'light'),
      rect({ x: '24', y: '38', width: '26', height: '18', rx: '3' }, 'mid'),
      rect({ x: '6', y: '62', width: '26', height: '18', rx: '3' }, 'soft'),
      {
        tag: 'path',
        attrs: { d: 'M28.100 8v84', strokeWidth: '1.500', strokeDasharray: '4 3' },
        stroke: 'dark',
      },
      path('M42 12l2.200 5.800L50 20l-5.800 2.200L42 28l-2.200-5.800L34 20l5.800-2.200z', 'dark'),
      path('M44 70l1.400 3.600L49 75l-3.600 1.400L44 80l-1.400-3.600L39 75l3.600-1.400z', 'dark'),
    ],
  },
  // A speaker with a caption box.
  untertitel: {
    width: 56.25,
    height: 100,
    shapes: [
      rect({ width: '56.250', height: '100' }, 'light'),
      circle({ cx: '28.100', cy: '36', r: '11' }, 'white'),
      path('M6 100A22 30 0 0 1 50.250 100Z', 'white'),
      rect({ x: '6', y: '70', width: '44.250', height: '20', rx: '3' }, 'dark'),
      rect({ x: '11', y: '75', width: '18', height: '4', rx: '2' }, 'white'),
      rect({ x: '31.500', y: '75', width: '13', height: '4', rx: '2' }, 'accent'),
      rect({ x: '15', y: '82', width: '26', height: '4', rx: '2' }, 'white'),
    ],
  },
  // A slide: lines and a pie chart.
  praesentation: {
    width: 100,
    height: 56.25,
    shapes: [
      rect({ width: '100', height: '56.250' }, 'white'),
      rect({ width: '100', height: '7' }, 'dark'),
      rect({ x: '9', y: '16', width: '34', height: '6', rx: '2' }, 'dark'),
      rect({ x: '9', y: '27', width: '40', height: '4', rx: '2' }, 'pale'),
      rect({ x: '9', y: '35', width: '40', height: '4', rx: '2' }, 'pale'),
      rect({ x: '9', y: '43', width: '26', height: '4', rx: '2' }, 'pale'),
      circle({ cx: '74', cy: '33', r: '15' }, 'light'),
      path('M74 33V18A15 15 0 0 1 89 33Z', 'dark'),
    ],
  },
  // The picture symbol, landscape.
  'post-landscape': {
    width: 100,
    height: 52.5,
    shapes: [
      rect({ width: '100', height: '52.500' }, 'soft'),
      circle({ cx: '76', cy: '15', r: '8' }, 'white'),
      path('M0 52.500L32 16L56 40L70 28L100 52.500Z', 'dark'),
      path('M0 52.500L32 16L46 31L26 52.500Z', 'mid'),
    ],
  },
  // An envelope and a subject line.
  'newsletter-header': {
    width: 100,
    height: 33.3,
    shapes: [
      rect({ width: '100', height: '33.300' }, 'dark'),
      rect({ x: '8', y: '6.500', width: '30', height: '20.300', rx: '2' }, 'white'),
      path('M8.500 7.500L23 19L37.500 7.500', 'none', {
        stroke: 'mid',
        attrs: { strokeWidth: '2.200', strokeLinejoin: 'round' },
      }),
      rect({ x: '46', y: '9', width: '44', height: '5', rx: '2.500' }, 'accent'),
      rect({ x: '46', y: '19', width: '30', height: '4', rx: '2', opacity: '.7' }, 'white'),
    ],
  },
  // A profile page: cover band with the avatar overlapping it.
  'cover-wide': {
    width: 100,
    height: 38,
    shapes: [
      rect({ width: '100', height: '38' }, 'white'),
      rect({ width: '100', height: '24' }, 'mid'),
      path('M0 24Q30 6 56 18T100 10V24Z', 'dark'),
      circle({ cx: '82', cy: '8', r: '4' }, 'accent'),
      circle({ cx: '17', cy: '25', r: '10' }, 'white'),
      circle({ cx: '17', cy: '25', r: '8' }, 'light'),
      circle({ cx: '17', cy: '22.500', r: '3' }, 'white'),
      path('M11 30.500a6 5 0 0 1 12 0a8 8 0 0 1-12 0z', 'white'),
      rect({ x: '31', y: '28', width: '30', height: '4', rx: '2' }, 'dark'),
    ],
  },
  // A browser window with its hero.
  'web-banner': {
    width: 100,
    height: 37.5,
    shapes: [
      rect({ width: '100', height: '37.500' }, 'white'),
      rect({ width: '100', height: '8' }, 'pale'),
      circle({ cx: '5', cy: '4', r: '1.500' }, 'mid'),
      circle({ cx: '10', cy: '4', r: '1.500' }, 'light'),
      circle({ cx: '15', cy: '4', r: '1.500' }, 'soft'),
      rect({ x: '22', y: '2', width: '56', height: '4', rx: '2' }, 'white'),
      rect({ x: '5', y: '11', width: '90', height: '22', rx: '2' }, 'dark'),
      rect({ x: '11', y: '16', width: '34', height: '5', rx: '2.500' }, 'white'),
      rect({ x: '11', y: '24', width: '18', height: '5', rx: '2.500' }, 'accent'),
      circle({ cx: '78', cy: '22', r: '7' }, 'mid'),
    ],
  },
  // A cut-out portrait on a round background, in a ring.
  profilbild: {
    width: 100,
    height: 100,
    shapes: [
      rect({ width: '100', height: '100' }, 'pale'),
      circle({ cx: '50', cy: '50', r: '39' }, 'white'),
      circle({ cx: '50', cy: '50', r: '34' }, 'dark'),
      path('M27 75a23 21 0 0 1 46 0a34 34 0 0 1-46 0z', 'soft'),
      circle({ cx: '50', cy: '41', r: '12' }, 'soft'),
      circle({ cx: '77', cy: '25', r: '7' }, 'accent'),
    ],
  },
  // A sticker with a peeled corner.
  sticker: {
    width: 100,
    height: 100,
    shapes: [
      rect({ width: '100', height: '100' }, 'pale'),
      path('M50 12a38 38 0 1 0 38 38L62 88A38 38 0 0 0 50 12z', 'white'),
      path('M50 18a32 32 0 1 0 31.500 37.500L58 81.500A32 32 0 0 0 50 18z', 'mid'),
      path('M88 50c0 14-12 26-26 38c2-12 6-26 26-38z', 'soft'),
      circle({ cx: '39', cy: '42', r: '4' }, 'white'),
      circle({ cx: '59', cy: '42', r: '4' }, 'white'),
      path('M36 54q13 12 26 0', 'none', {
        stroke: 'white',
        attrs: { strokeWidth: '4', strokeLinecap: 'round' },
      }),
    ],
  },
  // A business card: a sunflower dot, name and contact lines.
  visitenkarte: {
    width: 100,
    height: 65,
    shapes: [
      rect({ width: '100', height: '65' }, 'white'),
      rect({ width: '30', height: '65' }, 'dark'),
      circle({ cx: '15', cy: '32.500', r: '7' }, 'accent'),
      rect({ x: '39', y: '14', width: '40', height: '7', rx: '2' }, 'dark'),
      rect({ x: '39', y: '26', width: '28', height: '4', rx: '2' }, 'mid'),
      rect({ x: '39', y: '41', width: '48', height: '3.500', rx: '1.750' }, 'pale'),
      rect({ x: '39', y: '48', width: '36', height: '3.500', rx: '1.750' }, 'pale'),
    ],
  },
  // A poster: a big headline over a hilly motif.
  plakat: {
    width: 70,
    height: 99,
    shapes: [
      rect({ width: '70', height: '99' }, 'dark'),
      rect({ x: '9', y: '12', width: '50', height: '9', rx: '2' }, 'white'),
      rect({ x: '9', y: '25', width: '38', height: '9', rx: '2' }, 'accent'),
      circle({ cx: '52', cy: '52', r: '8' }, 'soft'),
      path('M0 74L22 52L42 74L54 62L70 76V99H0Z', 'mid'),
      rect({ x: '9', y: '88', width: '24', height: '4', rx: '2' }, 'white'),
    ],
  },
  // A folded flyer, its three panels side by side.
  flyer: {
    width: 100,
    height: 75,
    shapes: [
      path('M4 8L34 16V71L4 63Z', 'mid'),
      path('M34 16L66 8V63L34 71Z', 'white'),
      path('M66 8L96 16V71L66 63Z', 'light'),
      path('M9 17L28 22V28L9 23Z', 'white'),
      path('M40 24L60 19V23L40 28Z', 'dark'),
      path('M40 34L60 29V32L40 37Z', 'soft'),
      path('M40 42L60 37V40L40 45Z', 'soft'),
      path('M40 50L52 47V50L40 53Z', 'soft'),
      circle({ cx: '81', cy: '37', r: '8' }, 'dark'),
    ],
  },
  // A website: browser bar, a hero with its button, three cards.
  website: {
    width: 100,
    height: 75,
    shapes: [
      rect({ width: '100', height: '75' }, 'white'),
      rect({ width: '100', height: '10' }, 'soft'),
      circle({ cx: '6', cy: '5', r: '1.800' }, 'dark'),
      circle({ cx: '12', cy: '5', r: '1.800' }, 'mid'),
      circle({ cx: '18', cy: '5', r: '1.800' }, 'white'),
      rect({ y: '10', width: '100', height: '36' }, 'dark'),
      rect({ x: '9', y: '18', width: '38', height: '6', rx: '2' }, 'white'),
      rect({ x: '9', y: '27', width: '28', height: '3.500', rx: '1.750' }, 'mid'),
      rect({ x: '9', y: '35', width: '18', height: '6', rx: '3' }, 'accent'),
      circle({ cx: '75', cy: '28', r: '12' }, 'light'),
      rect({ x: '9', y: '53', width: '24', height: '15', rx: '2' }, 'pale'),
      rect({ x: '38', y: '53', width: '24', height: '15', rx: '2' }, 'pale'),
      rect({ x: '67', y: '53', width: '24', height: '15', rx: '2' }, 'pale'),
    ],
  },
  // A page with a folded corner: headline, text lines, one marked passage.
  dokument: {
    width: 70,
    height: 99,
    shapes: [
      path('M0 0H54L70 16V99H0Z', 'white'),
      path('M54 0V16H70Z', 'soft'),
      rect({ x: '9', y: '12', width: '34', height: '6', rx: '2' }, 'dark'),
      rect({ x: '9', y: '26', width: '52', height: '3.500', rx: '1.750' }, 'pale'),
      rect({ x: '9', y: '33', width: '48', height: '3.500', rx: '1.750' }, 'pale'),
      rect({ x: '7', y: '39.500', width: '44', height: '7', rx: '2' }, 'accent'),
      rect({ x: '9', y: '41.250', width: '40', height: '3.500', rx: '1.750' }, 'mid'),
      rect({ x: '9', y: '50', width: '52', height: '3.500', rx: '1.750' }, 'pale'),
      rect({ x: '9', y: '57', width: '30', height: '3.500', rx: '1.750' }, 'pale'),
      rect({ x: '9', y: '68', width: '52', height: '3.500', rx: '1.750' }, 'pale'),
      rect({ x: '9', y: '75', width: '44', height: '3.500', rx: '1.750' }, 'pale'),
      rect({ x: '9', y: '82', width: '24', height: '3.500', rx: '1.750' }, 'pale'),
    ],
  },
  // A sheet: header row, grid, one selected cell and a small column chart.
  tabelle: {
    width: 100,
    height: 75,
    shapes: [
      rect({ width: '100', height: '75' }, 'white'),
      rect({ width: '100', height: '13' }, 'dark'),
      rect({ width: '14', height: '75' }, 'pale'),
      rect({ width: '14', height: '13' }, 'mid'),
      ...[26, 39, 52, 65].map((y) => rect({ y: String(y), width: '100', height: '1' }, 'pale')),
      ...[38, 62].map((x) => rect({ x: String(x), y: '13', width: '1', height: '62' }, 'pale')),
      rect({ x: '20', y: '4.500', width: '12', height: '4', rx: '2' }, 'accent'),
      rect({ x: '44', y: '4.500', width: '12', height: '4', rx: '2' }, 'accent'),
      rect({ x: '38', y: '26', width: '24', height: '13', strokeWidth: '2' }, 'accent', {
        stroke: 'mid',
      }),
      rect({ x: '70', y: '50', width: '6', height: '17', rx: '1' }, 'light'),
      rect({ x: '79', y: '42', width: '6', height: '25', rx: '1' }, 'mid'),
      rect({ x: '88', y: '33', width: '6', height: '34', rx: '1' }, 'dark'),
    ],
  },
  // Three columns of cards, one card on its way to the next column.
  board: {
    width: 100,
    height: 75,
    shapes: [
      rect({ width: '100', height: '75' }, 'pale'),
      ...[6, 37, 68].map((x) =>
        rect({ x: String(x), y: '7', width: '26', height: '62', rx: '3' }, 'white')
      ),
      ...[10, 41, 72].map((x) =>
        rect({ x: String(x), y: '11', width: '14', height: '3.500', rx: '1.750' }, 'dark')
      ),
      rect({ x: '10', y: '19', width: '18', height: '11', rx: '2' }, 'soft'),
      rect({ x: '10', y: '33', width: '18', height: '11', rx: '2' }, 'soft'),
      rect({ x: '10', y: '47', width: '18', height: '11', rx: '2' }, 'soft'),
      rect({ x: '41', y: '19', width: '18', height: '11', rx: '2' }, 'light'),
      rect({ x: '72', y: '19', width: '18', height: '11', rx: '2' }, 'mid'),
      rect({ x: '72', y: '33', width: '18', height: '11', rx: '2' }, 'mid'),
      rect(
        {
          x: '43',
          y: '36',
          width: '18',
          height: '11',
          rx: '2',
          strokeWidth: '1.200',
          transform: 'rotate(-8 52 41.500)',
        },
        'light',
        { stroke: 'dark' }
      ),
      path('M75 37.500l2 2 4-4.500', 'none', {
        stroke: 'white',
        attrs: { strokeWidth: '1.800', strokeLinecap: 'round', strokeLinejoin: 'round' },
      }),
    ],
  },
  // A form on a page: filled fields, a ticked box and a signature.
  pdf: {
    width: 70,
    height: 99,
    shapes: [
      path('M0 0H54L70 16V99H0Z', 'white'),
      path('M54 0V16H70Z', 'soft'),
      rect({ x: '0', y: '8', width: '26', height: '12' }, 'dark'),
      rect({ x: '5', y: '12', width: '16', height: '4', rx: '2' }, 'white'),
      rect({ x: '9', y: '30', width: '52', height: '9', rx: '2', strokeWidth: '1.200' }, 'pale', {
        stroke: 'soft',
      }),
      rect({ x: '12', y: '33', width: '26', height: '3', rx: '1.500' }, 'mid'),
      rect({ x: '9', y: '45', width: '52', height: '9', rx: '2', strokeWidth: '1.200' }, 'pale', {
        stroke: 'soft',
      }),
      rect({ x: '12', y: '48', width: '18', height: '3', rx: '1.500' }, 'mid'),
      rect({ x: '9', y: '61', width: '9', height: '9', rx: '2' }, 'mid'),
      path('M11 65.500l2.200 2.200 3.800-4.700', 'none', {
        stroke: 'white',
        attrs: { strokeWidth: '1.800', strokeLinecap: 'round', strokeLinejoin: 'round' },
      }),
      rect({ x: '22', y: '63.500', width: '30', height: '3.500', rx: '1.750' }, 'pale'),
      path('M10 87c5-9 8-9 9-2s4 4 7-3 5 3 9 2 6-4 10-1', 'none', {
        stroke: 'dark',
        attrs: { strokeWidth: '1.800', strokeLinecap: 'round', strokeLinejoin: 'round' },
      }),
      rect({ x: '9', y: '91', width: '40', height: '1', opacity: '.6' }, 'mid'),
    ],
  },
  // A file and a cloud handing their content down into the tray.
  import: {
    width: 100,
    height: 100,
    shapes: [
      rect({ width: '100', height: '100' }, 'pale'),
      path('M14 14H32L40 22V48H14Z', 'white'),
      path('M32 14V22H40Z', 'soft'),
      rect({ x: '19', y: '29', width: '16', height: '3', rx: '1.500' }, 'mid'),
      rect({ x: '19', y: '36', width: '12', height: '3', rx: '1.500' }, 'soft'),
      path('M62 46a10 10 0 0 1 .600-20a13 13 0 0 1 24.400 4a8 8 0 0 1-1 16z', 'white'),
      circle({ cx: '73', cy: '34', r: '3' }, 'light'),
      path('M30 52q0 12 14 14', 'none', {
        stroke: 'mid',
        attrs: { strokeWidth: '3', strokeLinecap: 'round' },
      }),
      path('M72 50q0 12-14 16', 'none', {
        stroke: 'mid',
        attrs: { strokeWidth: '3', strokeLinecap: 'round' },
      }),
      path('M14 70h22l5 8h18l5-8h22v18a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4z', 'dark'),
      path('M44 60l6 8 6-8z', 'dark'),
    ],
  },
  // A fanned stack of templates, the top one laid out.
  vorlagen: {
    width: 100,
    height: 100,
    shapes: [
      rect({ width: '100', height: '100' }, 'pale'),
      rect(
        { x: '22', y: '16', width: '48', height: '64', rx: '4', transform: 'rotate(-12 46 48)' },
        'light'
      ),
      rect(
        { x: '30', y: '16', width: '48', height: '64', rx: '4', transform: 'rotate(10 54 48)' },
        'soft'
      ),
      rect({ x: '26', y: '18', width: '48', height: '66', rx: '4' }, 'white'),
      rect({ x: '26', y: '18', width: '48', height: '20', rx: '4' }, 'dark'),
      rect({ x: '26', y: '30', width: '48', height: '8' }, 'dark'),
      rect({ x: '32', y: '25', width: '24', height: '5', rx: '2.500' }, 'accent'),
      rect({ x: '32', y: '45', width: '36', height: '4', rx: '2' }, 'pale'),
      rect({ x: '32', y: '53', width: '30', height: '4', rx: '2' }, 'pale'),
      rect({ x: '32', y: '64', width: '17', height: '13', rx: '2' }, 'light'),
      rect({ x: '52', y: '64', width: '16', height: '13', rx: '2' }, 'mid'),
    ],
  },
  // Notes, a connector, a pen stroke and a cursor.
  whiteboard: {
    width: 100,
    height: 75,
    shapes: [
      rect({ width: '100', height: '75' }, 'white'),
      rect({ width: '100', height: '75', opacity: '.5' }, 'pale'),
      rect({ x: '9', y: '10', width: '26', height: '24', transform: 'rotate(-4 22 22)' }, 'soft'),
      rect(
        {
          x: '13',
          y: '17',
          width: '16',
          height: '2.500',
          opacity: '.5',
          transform: 'rotate(-4 22 22)',
        },
        'dark'
      ),
      rect(
        {
          x: '13',
          y: '23',
          width: '11',
          height: '2.500',
          opacity: '.5',
          transform: 'rotate(-4 22 22)',
        },
        'dark'
      ),
      rect({ x: '60', y: '38', width: '28', height: '24', transform: 'rotate(3 74 50)' }, 'light'),
      path('M36 24C50 24 46 50 60 50', 'none', { stroke: 'dark', attrs: { strokeWidth: '1.800' } }),
      path('M56 47l5 3-5 3z', 'dark'),
      path('M44 12q6-8 12 0t12 0t12 0', 'none', {
        stroke: 'mid',
        attrs: { strokeWidth: '2.500', strokeLinecap: 'round' },
      }),
      path('M30 52l14 5-6 2.500 5 6-3 2.500-5-6-3.500 5z', 'dark', {
        stroke: 'white',
        attrs: { strokeWidth: '1.200' },
      }),
    ],
  },
};
