/**
 * Everything drawn over the footage of a finished KI-Schnitt video except the
 * captions: hook/statement titles, the lower third, the logo, Mediathek images
 * (vollbild / bild-im-bild / sticker) as PNGs, plus the B-roll cutaways and the
 * music for the ffmpeg graph (renderGraph.ts).
 *
 * A port of the VALUES (not code) of the editor's `edlToOverlays.ts` and
 * `textBausteine.ts` in the private editor repo: text-block boxes and colours,
 * the face-avoiding placement of Plan 3 (title clear of every face,
 * image on the face-free side, title above a running lower third), the logo
 * corner geometry and the music volumes.
 *
 * Text is drawn with sharp's text input (pango) from the font FILE, so the brand
 * font needs no fontconfig setup (an SVG `<text>` only finds installed fonts;
 * tested: with a FONTCONFIG_FILE per process it works, but fontconfig reads it
 * once, so it cannot be relied on in a long-lived API process).
 * The editor's text layer is reproduced: font size fitted into the box by the
 * editor's formula, one rounded block hugging the wrapped text, centred in the
 * box vertically, centred or left by block. Without the brand font the text is
 * set in the bundled Raleway Bold.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { VIDEO_AI_LAYOUT, type VideoAiTimeline } from '@gruenerator/contracts';
import sharp from 'sharp';

import { createLogger } from '../../../utils/logger.js';
import { brandFontPath } from '../../fonts/brandFonts.js';

import { RALEWAY_BOLD_FILE } from './captionsAss.js';
import {
  type RenderBrollInput,
  type RenderMusicInput,
  type RenderOverlayInput,
} from './renderGraph.js';
import { fitFontSize } from './titleLines.js';

type Locale = VideoAiTimeline['locale'];
type Overlay = VideoAiTimeline['edl']['overlays'][number];
type FaceBox = NonNullable<VideoAiTimeline['pieces'][number]['faceBox']>;
type Box = { left: number; top: number; width: number; height: number };

const log = createLogger('videoAiOverlays');

const TANNE = '#005538';
const WHITE = '#FFFFFF';

const MUSIC_VOLUME = { leise: 0.12, mittel: 0.25 } as const;
/** Gap between the canvas edge and stickers or pictures beside a face, as a share of the short side. */
const ASIDE_MARGIN = 0.05;
const ABSPANN_SECONDS = 2.5;
/** The detector's box ends at the brows: this share of its height on top is forehead and hair. */
const FOREHEAD = 0.25;
/** A title moved down keeps this gap above the captions. */
const TITLE_GAP = 0.02;
const PIP_MAX_SHARE = 0.48;
const FRAME = 1 / 30;
const LINE_HEIGHT = 1.15;

type TextBlock = 'hook' | 'statement' | 'name' | 'rolle';

const BLOCK_STYLE: Record<
  TextBlock,
  { color: string; background: string; align: 'centre' | 'left' }
> = {
  hook: { color: WHITE, background: TANNE, align: 'centre' },
  statement: { color: TANNE, background: WHITE, align: 'centre' },
  name: { color: WHITE, background: TANNE, align: 'left' },
  rolle: { color: TANNE, background: WHITE, align: 'left' },
};

const LOGO_FILE_KEY = { 'de-DE': 'gruene-de-logo-weiss', 'de-AT': 'gruene-at-logo-weiss' } as const;

/** The packaged white logo of a locale (apps/api/public; same files the sites use). */
export function defaultLogoPaths(): Record<Locale, string> {
  const pub = join(dirname(fileURLToPath(import.meta.url)), '../../../public');
  return {
    'de-DE': join(pub, `${LOGO_FILE_KEY['de-DE']}.png`),
    'de-AT': join(pub, `${LOGO_FILE_KEY['de-AT']}.png`),
  };
}

interface Font {
  file: string;
  /** Pango family (+ style) without the size. */
  family: string;
}

function fontFor(fontsAvailable: boolean): Font {
  return fontsAvailable
    ? { file: brandFontPath('GrueneTypeNeue-Regular.ttf'), family: 'GrueneType Neue' }
    : { file: RALEWAY_BOLD_FILE, family: 'Raleway Bold' };
}

export interface BuildOverlayImagesOptions {
  /** Local file of each Mediathek asset (image, logo, audio) by asset id. */
  assetPaths: ReadonlyMap<string, string>;
  /** Local logo file per locale; defaults to the packaged white logos. */
  logoPaths?: Record<Locale, string>;
  /** Local file of each B-roll clip by clip id. */
  brollPaths?: ReadonlyMap<string, string>;
  /** False: set the text in Raleway Bold instead of the brand font. */
  fontsAvailable: boolean;
  /** Folder for the PNGs; the caller deletes it. */
  tmpDir: string;
}

export interface OverlayImages {
  overlays: RenderOverlayInput[];
  broll: RenderBrollInput[];
  music: RenderMusicInput | null;
}

const px = (share: number, total: number) => Math.round(share * total);

export function boxFor(block: TextBlock, canvas: { width: number; height: number }): Box {
  const b = VIDEO_AI_LAYOUT[block];
  return {
    left: px(b.left, canvas.width),
    top: px(b.top, canvas.height),
    width: px(b.width, canvas.width),
    height: px(b.height, canvas.height),
  };
}

const escapeMarkup = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function renderText(
  text: string,
  font: Font,
  size: number,
  color: string,
  align: 'centre' | 'left',
  width: number,
  spacing: number
) {
  return sharp({
    text: {
      text: `<span foreground="${color}">${escapeMarkup(text)}</span>`,
      rgba: true,
      font: `${font.family} ${size}`,
      fontfile: font.file,
      width,
      wrap: 'word',
      align,
      dpi: 72,
      spacing,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
}

/** One text block as a PNG the size of its box: a rounded block hugging the text. */
export async function renderTextBlock(
  block: TextBlock,
  content: string,
  box: Box,
  font: Font
): Promise<Buffer> {
  const style = BLOCK_STYLE[block];
  const size = Math.round(fitFontSize(content, box));
  const padX = 0.5 * size;
  const padY = 0.1 * size;
  const textMax = Math.max(1, box.width - 2 * padX);

  // pango's own line pitch differs from the editor's 1.15: measure it, then set the spacing.
  const one = await renderText('A', font, size, style.color, style.align, textMax, 0);
  const two = await renderText('A\nA', font, size, style.color, style.align, textMax, 0);
  const pitch = two.info.height - one.info.height;
  const spacing = Math.round(LINE_HEIGHT * size - pitch);
  const text = await renderText(content, font, size, style.color, style.align, textMax, spacing);

  const lines = Math.max(
    1,
    Math.round((text.info.height - one.info.height) / (LINE_HEIGHT * size)) + 1
  );
  const blockW = Math.min(box.width, text.info.width + Math.round(2 * padX));
  const blockH = Math.min(box.height, Math.round(lines * LINE_HEIGHT * size + 2 * padY));
  const blockX = style.align === 'centre' ? Math.round((box.width - blockW) / 2) : 0;
  const blockY = Math.round((box.height - blockH) / 2);
  const radius = Math.round(0.2 * size);
  const background = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${blockW}" height="${blockH}">` +
      `<rect width="${blockW}" height="${blockH}" rx="${radius}" fill="${style.background}"/></svg>`
  );
  // The text sits in the block's padding, centred vertically; cut what would overflow.
  const textW = Math.min(text.info.width, blockW);
  const textH = Math.min(text.info.height, blockH);
  const textX = blockX + Math.round((blockW - textW) / 2);
  const textY = blockY + Math.round((blockH - textH) / 2);
  const textImage =
    textW === text.info.width && textH === text.info.height
      ? text.data
      : await sharp(text.data)
          .extract({ left: 0, top: 0, width: textW, height: textH })
          .png()
          .toBuffer();

  return sharp({
    create: {
      width: box.width,
      height: box.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: background, left: blockX, top: blockY },
      { input: textImage, left: textX, top: textY },
    ])
    .png()
    .toBuffer();
}

async function renderImageBox(file: string, box: Box, fit: 'cover' | 'contain'): Promise<Buffer> {
  return sharp(file)
    .resize(box.width, box.height, { fit, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .png()
    .toBuffer();
}

/**
 * Where the title box goes. It stays in its own place while that covers no
 * face; otherwise it goes just above the captions (or a running lower third), or
 * up to the opening title's place, whichever covers the least.
 *
 * The video editor has the same rule for the preview (`src/ki/edlToOverlays.ts`): change both.
 */
export function titleBox(
  block: 'hook' | 'statement',
  canvas: { width: number; height: number },
  faces: readonly FaceBox[],
  lowerThirdRunning: boolean
): Box {
  const box = boxFor(block, canvas);
  const covered = (top: number) =>
    faces.reduce((sum, face) => {
      const from = Math.max(top, (face.y - face.h * FOREHEAD) * canvas.height);
      const to = Math.min(top + box.height, (face.y + face.h) * canvas.height);
      return sum + Math.max(0, to - from);
    }, 0);
  if (covered(box.top) === 0) return box;
  const floor = lowerThirdRunning ? VIDEO_AI_LAYOUT.name.top : VIDEO_AI_LAYOUT.captions.top;
  const places = [
    Math.round(canvas.height * (floor - TITLE_GAP) - box.height),
    boxFor('hook', canvas).top,
    box.top,
  ];
  const top = places.reduce((best, place) => (covered(place) < covered(best) ? place : best));
  return { ...box, top };
}

/** Box of a Mediathek image by layout, stepping aside from a face (picture-in-picture, sticker). */
export function assetBox(
  layout: 'vollbild' | 'bild-im-bild' | 'sticker',
  canvas: { width: number; height: number },
  face: FaceBox | null
): Box {
  const short = Math.min(canvas.width, canvas.height);
  const box: Box =
    layout === 'vollbild'
      ? { left: 0, top: 0, width: canvas.width, height: canvas.height }
      : layout === 'bild-im-bild'
        ? {
            left: px(0.15, canvas.width),
            top: px(0.12, canvas.height),
            width: px(0.7, canvas.width),
            height: px(0.32, canvas.height),
          }
        : {
            left: Math.round((canvas.width - short * 0.35) / 2),
            top: px(0.3, canvas.height),
            width: Math.round(short * 0.35),
            height: Math.round(short * 0.35),
          };
  if (face && layout !== 'vollbild') {
    const margin = Math.round(short * ASIDE_MARGIN);
    if (layout === 'bild-im-bild') {
      const width = Math.min(
        box.width,
        px(PIP_MAX_SHARE, canvas.width),
        Math.floor(canvas.width / 2) - margin
      );
      box.height = Math.round((box.height * width) / box.width);
      box.width = width;
    }
    box.left = face.x + face.w / 2 > 0.5 ? margin : canvas.width - box.width - margin;
  }
  return box;
}

/** Logo box, top right; top left when the face it would share the picture with is on the right. */
export function logoBox(canvas: { width: number; height: number }, face: FaceBox | null): Box {
  const short = Math.min(canvas.width, canvas.height);
  const width = Math.round(short * VIDEO_AI_LAYOUT.logo.width);
  const margin = canvas.width * VIDEO_AI_LAYOUT.logo.right;
  return {
    left: Math.round(face && face.x + face.w / 2 > 0.5 ? margin : canvas.width - width - margin),
    top: px(VIDEO_AI_LAYOUT.logo.top, canvas.height),
    width,
    height: Math.round(width * 0.5),
  };
}

/** The hook title as a PNG at its place on a cover frame of size `canvas` (face = the person's face on that frame). */
export async function renderCoverTitle(
  text: string,
  canvas: { width: number; height: number },
  face: FaceBox | null,
  fontsAvailable: boolean
): Promise<{ png: Buffer; left: number; top: number }> {
  const box = titleBox('hook', canvas, face ? [face] : [], false);
  const png = await renderTextBlock('hook', text, box, fontFor(fontsAvailable));
  return { png, left: box.left, top: box.top };
}

export async function buildOverlayImages(
  timeline: Pick<VideoAiTimeline, 'pieces' | 'edl' | 'duration' | 'locale' | 'person' | 'assets'>,
  output: { width: number; height: number },
  options: BuildOverlayImagesOptions
): Promise<OverlayImages> {
  const total = timeline.duration;
  const font = fontFor(options.fontsAvailable);
  const logos = options.logoPaths ?? defaultLogoPaths();
  const assetById = new Map(timeline.assets.map((a) => [a.id, a]));
  const overlays: RenderOverlayInput[] = [];
  const broll: RenderBrollInput[] = [];
  let seq = 0;
  // Names restart at 0 per call: the caller passes a fresh mkdtemp dir per render.
  const target = () => join(options.tmpDir, `overlay-${seq++}.png`);

  const unitStart = (unitId: string) =>
    timeline.pieces.find((p) => p.unitId === unitId)?.outStart ?? 0;
  const faceAt = (t: number): FaceBox | null =>
    timeline.pieces.find((p) => p.outStart <= t && t < p.outEnd)?.faceBox ?? null;
  /** Whole frames, as the editor counts them, so both look at the same pieces. */
  const facesDuring = ({ from, to }: { from: number; to: number }): FaceBox[] => {
    const frame = (t: number) => Math.round(t / FRAME);
    const end = frame(from) + frame(to - from);
    return timeline.pieces.flatMap((p) =>
      p.faceBox && frame(p.outStart) < end && frame(p.outEnd) > frame(from) ? [p.faceBox] : []
    );
  };
  const span = (atUnit: string, seconds: number) => {
    const from = Math.min(unitStart(atUnit), Math.max(0, total - FRAME));
    return { from, to: from + Math.max(FRAME, Math.min(seconds, total - from)) };
  };

  const place = async (png: Buffer, box: Box, from: number, to: number) => {
    const path = target();
    await sharp(png).toFile(path);
    overlays.push({ path, x: box.left, y: box.top, from, to });
  };

  const text = async (block: TextBlock, content: string, box: Box, from: number, to: number) => {
    await place(await renderTextBlock(block, content, box, font), box, from, to);
  };

  for (const o of timeline.edl.overlays as Overlay[]) {
    if (o.kind === 'titel') {
      const t = span(o.atUnit, o.durationSeconds);
      const lowerThird =
        timeline.person !== null &&
        timeline.edl.overlays.some((other) => {
          if (other.kind !== 'bauchbinde') return false;
          const s = span(other.atUnit, other.durationSeconds);
          return s.from < t.to && t.from < s.to;
        });
      await text(
        o.preset,
        o.text,
        titleBox(o.preset, output, facesDuring(t), lowerThird),
        t.from,
        t.to
      );
    } else if (o.kind === 'bauchbinde') {
      if (!timeline.person) continue;
      const t = span(o.atUnit, o.durationSeconds);
      await text('name', timeline.person.name, boxFor('name', output), t.from, t.to);
      if (timeline.person.role.trim()) {
        await text('rolle', timeline.person.role, boxFor('rolle', output), t.from, t.to);
      }
    } else if (o.kind === 'broll') {
      const path = options.brollPaths?.get(o.clipId);
      if (!path) continue;
      const t = span(o.atUnit, o.durationSeconds);
      broll.push({ path, sourceStart: o.sourceStart, from: t.from, to: t.to });
    } else if (o.kind === 'asset') {
      const asset = assetById.get(o.assetId);
      const file = options.assetPaths.get(o.assetId);
      if (!asset || asset.kind === 'audio' || !file) continue;
      const t = span(o.atUnit, o.durationSeconds);
      const face = o.layout === 'vollbild' ? null : faceAt(t.from);
      const box = assetBox(o.layout, output, face);
      await place(
        await renderImageBox(file, box, o.layout === 'vollbild' ? 'cover' : 'contain'),
        box,
        t.from,
        t.to
      );
    } else {
      const from = o.placement === 'ecke' ? 0 : Math.max(0, total - ABSPANN_SECONDS);
      // Shown all along it keeps one corner, whoever is in the picture.
      const box = logoBox(output, o.placement === 'ecke' ? null : faceAt(from));
      try {
        await place(await renderImageBox(logos[timeline.locale], box, 'contain'), box, from, total);
      } catch (error) {
        log.warn(`logo ${logos[timeline.locale]} skipped: ${(error as Error).message}`);
      }
    }
  }

  const music = timeline.edl.music;
  const track = music ? assetById.get(music.assetId) : undefined;
  const musicPath = music ? options.assetPaths.get(music.assetId) : undefined;
  const musicInput: RenderMusicInput | null =
    music && track && track.kind === 'audio' && musicPath
      ? {
          path: musicPath,
          volume: MUSIC_VOLUME[music.volume],
          seconds: track.durationSeconds ? Math.min(total, track.durationSeconds) : total,
        }
      : null;

  return { overlays, broll, music: musicInput };
}
