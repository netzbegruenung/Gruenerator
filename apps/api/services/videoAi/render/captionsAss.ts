/**
 * Burned-in captions for the finished KI-Schnitt video, as an ASS file that
 * ffmpeg's `ass` filter draws last (renderGraph.ts).
 *
 * The look is a port of the VALUES (not code) of the editor's caption
 * templates: `GRUENERATOR_CAPTION_TEMPLATES`, `captionFontSize` and
 * `wordsPerCaption` in the private editor repo (src/captionStyles.ts), the
 * grouping in `groupWordsIntoCaptions` (src/transcription.ts), the per-word
 * rendering in caption-layer-content.tsx. The box is `VIDEO_AI_LAYOUT.captions`,
 * which the editor gets with the timeline; the text is centred in it. Lines are
 * broken and set here, as the editor's flex box does it: libass would balance
 * them and set them closer, so preview and export would differ.
 *
 * Highlight: one event per spoken word, with that word coloured (and, for the
 * looks that have one, outlined in a background colour). `\k` would sweep the
 * colour across the word; the editor switches it at once, so events match it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  VIDEO_AI_CAPTION_LOOKS,
  VIDEO_AI_LAYOUT,
  type VideoAiCaptionLook,
  type VideoAiCaptionTemplate,
  type VideoAiTimeline,
} from '@gruenerator/contracts';

import { createLogger } from '../../../utils/logger.js';
import { brandFontPath } from '../../fonts/brandFonts.js';
import AssSubtitleService, { type AssStyle } from '../../subtitler/assSubtitleService.js';

import { readFontMetrics } from './fontMetrics.js';

const log = createLogger('videoAiCaptions');
const ass = new AssSubtitleService();

/** The editor's DEFAULT_CAPTION_TEMPLATE. */
export const DEFAULT_KI_CAPTION_TEMPLATE: VideoAiCaptionTemplate = 'tanne';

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

export const KI_CAPTION_STYLES: Record<VideoAiCaptionTemplate, AssStyleSpec> = Object.fromEntries(
  (Object.entries(VIDEO_AI_CAPTION_LOOKS) as [VideoAiCaptionTemplate, VideoAiCaptionLook][]).map(
    ([template, { label: _label, ...look }]) => [template, { fontName: BRAND_FACE, ...look }]
  )
) as Record<VideoAiCaptionTemplate, AssStyleSpec>;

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

/**
 * ffmpeg's `ass` filter (6.0) turns every colour into YUV with the BT.601 numbers, the
 * video is read as BT.709: #005538 came out as #004936. This is the colour to name so
 * that the right one arrives. Drawing on RGB instead nearly doubled the render time.
 */
export function colourForBt709(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const cb = (b - y) / 1.8556;
  const cr = (r - y) / 1.5748;
  return `#${[y + 1.402 * cr, y - 0.344136 * cb - 0.714136 * cr, y + 1.772 * cb]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`.toUpperCase();
}

/** `&HAABBGGRR` with ASS alpha (0 = opaque). */
const colour = (hex: string, alpha = 0) => ass.convertRgbToAssBgr(colourForBt709(hex), alpha);
const alphaTag = (a: number) => `&H${a.toString(16).padStart(2, '0').toUpperCase()}&`;
const INACTIVE_ALPHA = Math.round(0.15 * 255); // editor: inactive words at 85 % opacity, on a bar all of them opaque

/**
 * The editor draws a word as an inline-block: `padX` either side (bar looks 0.25 em,
 * a highlight fill 8 px, otherwise 4 px at the editor's 77 px font), plus 2 px margin and
 * a 2 px flex gap unless it sits edge to edge on a bar.
 */
function wordGapPx(style: AssStyleSpec, em: number): number {
  const unit = em / 77;
  if (style.bar !== null) return 0.5 * em;
  const padX = (style.highlightBackground !== null ? 8 : 4) * unit;
  return 2 * padX + 6 * unit;
}

/** Editor line box: `leading-relaxed` = 1.625 em; bars add 0.08 em vertical, a fill 2 px, either side. */
const LINE_BOX_EM = 1.625;

/** The editor's flex box: words fill a line from the left, what does not fit starts the next. */
function breakLines<T>(items: readonly T[], width: (item: T) => number, room: number): T[][] {
  const lines: T[][] = [];
  let used = 0;
  for (const item of items) {
    const w = width(item);
    const line = lines.at(-1);
    if (line && used + w <= room) {
      line.push(item);
      used += w;
    } else {
      lines.push([item]);
      used = w;
    }
  }
  return lines;
}

export function buildCaptionsAss(
  timeline: Pick<VideoAiTimeline, 'words'>,
  output: { width: number; height: number },
  style: AssStyleSpec,
  options: { fontsAvailable: boolean }
): string {
  const area = VIDEO_AI_LAYOUT.captions;
  const fontName = options.fontsAvailable ? style.fontName : FALLBACK_FACE;
  // CSS font-size of the editor (px); libass wants the line height (ascent + descent) instead.
  const em = captionFontPx(output);
  const metrics = readFontMetrics(
    options.fontsAvailable ? brandFontPath(FONT_PROBE) : RALEWAY_BOLD_FILE
  );
  const fontSize = Math.round(em * metrics.lineRatio);
  const spacing = Math.round(em * 0.025 * 10) / 10;
  const bar = style.bar !== null;
  const fill = style.highlightBackground !== null && !bar;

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
    // The editor's `tracking-wide`: 0.025 em after every character.
    spacing,
    angle: 0,
    // 3 = one opaque box (OutlineColour) per glyph run: the bar.
    borderStyle: bar ? 3 : 1,
    outline: 0,
    shadow: bar ? 0 : Math.round(em * style.shadow),
    alignment: 5,
    marginL: Math.round(output.width * area.left),
    marginR: Math.round(output.width * (1 - area.left - area.width)),
    marginV: 0,
  };

  const x = Math.round(output.width * (area.left + area.width / 2));
  const centre = output.height * (area.top + area.height / 2);
  // The editor pads its box by 12 px at its 77 px font.
  const room = output.width * area.width - (24 / 77) * em;
  const wordWidth = (w: Word) =>
    (metrics.widthEm(w.text) + 0.025 * [...w.text].length) * em + wordGapPx(style, em);
  /** From one line to the next: line box, padding above and below, row gap. */
  const pitch = bar ? (LINE_BOX_EM + 0.16 + 0.12) * em : (LINE_BOX_EM + 6 / 77) * em;
  const gapDelta = Math.round((wordGapPx(style, em) - metrics.spaceEm * em) * 10) / 10;
  const separator = `{\\fsp${gapDelta}} {\\fsp${spacing}}`;
  const events: string[] = [];
  // libass draws the box around the glyph cell (`cellRatio` x em, scaled with the spoken word);
  // the border makes up the rest of the editor's box.
  const cell = (scale: number) => metrics.cellRatio * em * scale;
  const boxHeight = bar ? (LINE_BOX_EM + 0.16) * em : (LINE_BOX_EM + 4 / 77) * em;
  const boxScale = fill ? 1 + (style.highlightScale - 1) / 2 : 1; // editor: mid-way up its 300 ms ramp at the sample time
  const box = {
    x: bar ? 0.25 * em : (8 / 77) * em,
    y:
      (boxHeight * boxScale - cell(fill ? style.highlightScale : 1)) /
      (2 * (fill ? style.highlightScale : 1)),
  };
  const boxTags = `\\xbord${Math.round(box.x * 10) / 10}\\ybord${Math.round(box.y * 10) / 10}`;

  for (const group of groupCaptionWords(timeline.words, wordsPerCaption(output))) {
    const lines = breakLines(group, wordWidth, room);
    group.forEach((active, i) => {
      // The spoken word stays marked until the next one starts (no flicker in gaps).
      const start = active.outStart;
      const end = i + 1 < group.length ? group[i + 1].outStart : active.outEnd;
      if (end <= start) return;
      const scale = style.highlightScale !== 1 ? Math.round(style.highlightScale * 100) : 100;
      const time = `${ass.formatAssTime(start)},${ass.formatAssTime(end)}`;
      const size = (spoken: boolean) =>
        spoken ? `\\fscx${scale}\\fscy${scale}` : '\\fscx100\\fscy100';
      lines.forEach((line, k) => {
        const y = Math.round(centre + (k - (lines.length - 1) / 2) * pitch);
        const pos = `\\pos(${x},${y})`;
        const words = (draw: (text: string, spoken: boolean) => string) =>
          line
            .map((w) => draw(ass.escapeAssText(w.text.replace(/\r?\n/g, ' ')), w === active))
            .join(separator);
        // Fill: its own event underneath (layer 0) with every word but the spoken one invisible, so the
        // box hugs that word only; the words themselves are drawn on top (layer 1).
        if (fill && line.includes(active)) {
          const text = words((w, spoken) =>
            spoken
              ? `{\\alpha&HFF&\\3a&H00&\\3c${colour(style.highlightBackground!)}&${size(true)}}${w}`
              : `{\\alpha&HFF&${size(false)}}${w}`
          );
          events.push(`Dialogue: 0,${time},Box,,0,0,0,,{${pos}${boxTags}}${text}`);
        }
        const text = words((w, spoken) =>
          spoken
            ? `{\\1c${colour(style.highlight)}&\\1a&H00&${size(true)}}${w}`
            : `{\\1c${colour(style.primary)}&\\1a${alphaTag(bar ? 0 : INACTIVE_ALPHA)}${size(false)}}${w}`
        );
        events.push(`Dialogue: 1,${time},Default,,0,0,0,,{${pos}${bar ? boxTags : ''}}${text}`);
      });
    });
  }

  return [
    // 2 = libass never breaks a line itself.
    ass
      .generateAssHeader({ width: output.width, height: output.height })
      .replace('WrapStyle: 0', 'WrapStyle: 2'),
    '',
    ass.generateStylesSection(assStyle),
    // The fill behind the spoken word: same face, an opaque box instead of text and shadow.
    ass
      .generateStylesSection({ ...assStyle, borderStyle: 3, shadow: 0 })
      .split('\n')
      .find((line) => line.startsWith('Style: Default,'))!
      .replace('Style: Default,', 'Style: Box,'),
    '',
    '[Events]',
    'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text',
    ...events,
    '',
  ].join('\n');
}
