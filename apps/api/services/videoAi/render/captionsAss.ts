/**
 * Burned-in captions for the finished KI-Schnitt video, as an ASS file that
 * ffmpeg's `ass` filter draws last (renderGraph.ts).
 *
 * The look is a port of the VALUES (not code) of the editor's caption
 * templates: `GRUENERATOR_CAPTION_TEMPLATES`, `captionFontSize` and
 * `wordsPerCaption` in the private editor repo (src/captionStyles.ts), the
 * grouping in `groupWordsIntoCaptions` (src/transcription.ts), the per-word
 * rendering in caption-layer-content.tsx, and the geometry in
 * src/ki/edlToOverlays.ts (caption box: 5 % margin, top at 70 % of the height,
 * 20 % high, text centred in it, so the block is centred on 80 %).
 *
 * Highlight: one event per spoken word, with that word coloured (and, for the
 * looks that have one, outlined in a background colour). `\k` would sweep the
 * colour across the word; the editor switches it at once, so events match it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { type VideoAiCaptionTemplate, type VideoAiTimeline } from '@gruenerator/contracts';

import { createLogger } from '../../../utils/logger.js';
import { brandFontPath } from '../../fonts/brandFonts.js';
import AssSubtitleService, { type AssStyle } from '../../subtitler/assSubtitleService.js';

const log = createLogger('videoAiCaptions');
const ass = new AssSubtitleService();

/** The editor's DEFAULT_CAPTION_TEMPLATE. */
export const DEFAULT_KI_CAPTION_TEMPLATE: VideoAiCaptionTemplate = 'tanne';

const TANNE = '#005538';
const GRASHALM = '#8ABD24';

export interface AssStyleSpec {
  /** Face name as libass sees it (family of the brand font file). */
  fontName: string;
  /** Text colour, `#RRGGBB`. */
  primary: string;
  /** Colour of the spoken word (ASS "secondary"). */
  highlight: string;
  /** Fill behind the spoken word, drawn as an outline; null = none. */
  highlightBackground: string | null;
  /** The spoken word grows by this factor (editor `scale`); 1 = not. */
  highlightScale: number;
  /** One opaque bar behind each line; null = none. */
  bar: string | null;
  /** Drop shadow depth as a fraction of the font size; 0 = none. */
  shadow: number;
  /** Shadow opacity, 0..1. */
  shadowOpacity: number;
}

const BRAND_FACE = 'GrueneType Neue';
const white = '#FFFFFF';

export const KI_CAPTION_STYLES: Record<VideoAiCaptionTemplate, AssStyleSpec> = {
  tanne: {
    fontName: BRAND_FACE,
    primary: white,
    highlight: white,
    highlightBackground: TANNE,
    highlightScale: 1.05,
    bar: null,
    shadow: 0.035,
    shadowOpacity: 0.5,
  },
  grashalm: {
    fontName: BRAND_FACE,
    primary: white,
    highlight: TANNE,
    highlightBackground: GRASHALM,
    highlightScale: 1.05,
    bar: null,
    shadow: 0.035,
    shadowOpacity: 0.5,
  },
  schatten: {
    fontName: BRAND_FACE,
    primary: white,
    highlight: GRASHALM,
    highlightBackground: null,
    highlightScale: 1.05,
    bar: null,
    shadow: 0.05,
    shadowOpacity: 0.8,
  },
  klar: {
    fontName: BRAND_FACE,
    primary: white,
    highlight: GRASHALM,
    highlightBackground: null,
    highlightScale: 1,
    bar: null,
    shadow: 0,
    shadowOpacity: 0,
  },
  weiss: {
    fontName: BRAND_FACE,
    primary: white,
    highlight: white,
    highlightBackground: null,
    highlightScale: 1,
    bar: null,
    shadow: 0.035,
    shadowOpacity: 0.5,
  },
  'balken-schwarz': {
    fontName: BRAND_FACE,
    primary: white,
    highlight: white,
    highlightBackground: null,
    highlightScale: 1,
    bar: '#000000',
    shadow: 0,
    shadowOpacity: 0,
  },
  'balken-tanne': {
    fontName: BRAND_FACE,
    primary: white,
    highlight: white,
    highlightBackground: null,
    highlightScale: 1,
    bar: TANNE,
    shadow: 0,
    shadowOpacity: 0,
  },
  'weiss-pur': {
    fontName: BRAND_FACE,
    primary: white,
    highlight: white,
    highlightBackground: null,
    highlightScale: 1,
    bar: null,
    shadow: 0,
    shadowOpacity: 0,
  },
};

/** Family name of the bundled Raleway Bold (as fc-scan reports it). */
const FALLBACK_FACE = 'Raleway';
const FONT_PROBE = 'GrueneTypeNeue-Regular.ttf';
/** apps/api/public/fonts: bundled OFL Raleway Bold (copied from apps/mobile/assets/fonts), same from src and dist. */
export const FALLBACK_FONTS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../public/fonts'
);
export const RALEWAY_BOLD_FILE = path.join(FALLBACK_FONTS_DIR, 'Raleway-Bold.ttf');

/** True when the private checkout has the brand fonts. */
export function brandFontsPresent(): boolean {
  return fs.existsSync(brandFontPath(FONT_PROBE));
}

/**
 * Directory to pass as `fontsDir` to the render graph: the brand fonts of the
 * private content checkout, or else the bundled Raleway Bold (a warning is
 * logged). Pair it with `fontsAvailable: brandFontsPresent()`.
 */
export function captionFontsDir(): string {
  if (brandFontsPresent()) return path.dirname(brandFontPath(FONT_PROBE));
  log.warn(
    'brand fonts missing (INTERN_CONTENT_DIR/fonts), captions use the bundled Raleway Bold from apps/api/public/fonts'
  );
  return FALLBACK_FONTS_DIR;
}

/** Editor `captionFontSize`: shorter side / 14, in pixels. */
export function captionFontPx(output: { width: number; height: number }): number {
  return Math.round(Math.min(output.width, output.height) / 14);
}

/** Editor `wordsPerCaption`. */
export function wordsPerCaption(output: { width: number; height: number }): number {
  return output.height > output.width ? 4 : 8;
}

const SENTENCE_END = /[.!?…]["“”»«)]*$/;

type Word = VideoAiTimeline['words'][number];

/** Editor `groupWordsIntoCaptions`, applied per segment so no caption runs across a cut. */
export function groupCaptionWords(words: Word[], maxWords: number): Word[][] {
  const bySegment = new Map<number, Word[]>();
  for (const w of words)
    bySegment.set(w.segmentIndex, [...(bySegment.get(w.segmentIndex) ?? []), w]);
  const groups: Word[][] = [];
  for (const segmentWords of bySegment.values()) {
    let current: Word[] = [];
    for (const word of segmentWords) {
      current.push(word);
      if (SENTENCE_END.test(word.text) || current.length >= maxWords) {
        groups.push(current);
        current = [];
      }
    }
    if (current.length > 0) groups.push(current);
  }
  return groups;
}

/** `&HAABBGGRR` with ASS alpha (0 = opaque). */
const colour = (hex: string, alpha = 0) => ass.convertRgbToAssBgr(hex, alpha);
const alphaTag = (a: number) => `&H${a.toString(16).padStart(2, '0').toUpperCase()}&`;
const INACTIVE_ALPHA = Math.round(0.15 * 255); // editor: inactive words at 85 % opacity

export function buildCaptionsAss(
  timeline: Pick<VideoAiTimeline, 'words'>,
  output: { width: number; height: number },
  style: AssStyleSpec,
  options: { fontsAvailable: boolean }
): string {
  const fontName = options.fontsAvailable ? style.fontName : FALLBACK_FACE;
  const fontSize = captionFontPx(output);
  const bar = style.bar !== null;
  const padding = Math.round(fontSize * 0.2);

  const assStyle: AssStyle = {
    fontName,
    fontSize,
    primaryColor: colour(style.primary),
    secondaryColor: colour(style.highlight),
    outlineColor: colour(bar ? style.bar! : (style.highlightBackground ?? '#000000')),
    backColor: colour('#000000', Math.round((1 - style.shadowOpacity) * 255)),
    bold: 0,
    italic: 0,
    underline: 0,
    strikeOut: 0,
    scaleX: 100,
    scaleY: 100,
    spacing: 0,
    angle: 0,
    // 3 = one opaque box (OutlineColour) per line: the bar.
    borderStyle: bar ? 3 : 1,
    outline: bar ? padding : 0,
    shadow: bar ? 0 : Math.round(fontSize * style.shadow),
    alignment: 5,
    marginL: Math.round(output.width * 0.05),
    marginR: Math.round(output.width * 0.05),
    marginV: 0,
  };

  const pos = `\\pos(${Math.round(output.width / 2)},${Math.round(output.height * 0.8)})`;
  const highlightBord = Math.round(fontSize * 0.1);
  const events: string[] = [];

  for (const group of groupCaptionWords(timeline.words, wordsPerCaption(output))) {
    group.forEach((active, i) => {
      // The spoken word stays marked until the next one starts (no flicker in gaps).
      const start = active.outStart;
      const end = i + 1 < group.length ? group[i + 1].outStart : active.outEnd;
      if (end <= start) return;
      const text = group
        .map((w, j) => {
          const t = ass.escapeAssText(w.text.replace(/\r?\n/g, ' '));
          if (j !== i) return `{\\1a${alphaTag(INACTIVE_ALPHA)}}${t}`;
          const tags = [`\\1c${colour(style.highlight)}&`, '\\1a&H00&'];
          if (style.highlightScale !== 1) {
            const s = Math.round(style.highlightScale * 100);
            tags.push(`\\fscx${s}`, `\\fscy${s}`);
          }
          if (style.highlightBackground !== null && !bar) {
            tags.push(`\\bord${highlightBord}`, `\\3c${colour(style.highlightBackground)}&`);
          }
          return `{${tags.join('')}}${t}{\\r}`;
        })
        .join(' ');
      events.push(
        `Dialogue: 0,${ass.formatAssTime(start)},${ass.formatAssTime(end)},Default,,0,0,0,,{${pos}}${text}`
      );
    });
  }

  return [
    ass.generateAssHeader({ width: output.width, height: output.height }),
    '',
    ass.generateStylesSection(assStyle),
    '',
    '[Events]',
    'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text',
    ...events,
    '',
  ].join('\n');
}
