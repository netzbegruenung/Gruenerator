/**
 * Where the people stand in a draft's background photos, measured once the
 * draft is settled and written into the spec as `fokus` (#6874). The composer
 * runs in the browser on a spec alone: without this it centres every photo and
 * cuts heads off or sets the text over them.
 *
 * YuNet runs in this process and returns positions only. It identifies no one,
 * nothing but the box is kept, and the photo goes nowhere for it.
 */
import {
  brandIdFor,
  faceOnCanvas,
  isSharepicSceneRef,
  placePhoto,
  SHAREPIC_BRAND_COLORS,
  sharepicBackgroundSchema,
  sharepicSizeLabel,
  sharepicSpecSchema,
  type SharepicBackground,
  type SharepicOwnPhoto,
  type SharepicPhotoFocus,
  type SharepicSlide,
  type SharepicSpec,
  type SharepicTextSide,
} from '@gruenerator/contracts';
import sharp from 'sharp';

import { createLogger } from '../../utils/logger.js';
import { toBgr } from '../videoAi/faces/bgrFrame.js';
import { loadYunet, type DetectedFace } from '../videoAi/faces/yunet.js';

const log = createLogger('sharepicCreator:photoFocus');

/** The bytes behind a background's `filename`, or null where they cannot be read. */
export type PhotoLoader = (
  filename: string,
  ownPhotos: readonly SharepicOwnPhoto[]
) => Promise<Buffer | null>;

/** Twice the detector's input: more pixels only cost time. */
const MAX_SIDE = 1280;
/** A face below this share of the largest one's height is a passer-by. */
const MAIN_FACE = 0.4;

type Focus = Omit<SharepicPhotoFocus, 'foto'>;

/** The box around the main faces with room for hair and chin, as shares of the picture. */
export function mainFaces(
  faces: readonly Pick<DetectedFace, 'x' | 'y' | 'w' | 'h'>[],
  width: number,
  height: number
): Focus['gesicht'] | null {
  const largest = Math.max(0, ...faces.map((f) => f.h));
  const main = faces.filter((f) => f.h >= largest * MAIN_FACE);
  if (!main.length) return null;
  const share = (v: number, size: number) => Math.min(1, Math.max(0, v / size));
  const x = share(Math.min(...main.map((f) => f.x - f.w * 0.15)), width);
  const y = share(Math.min(...main.map((f) => f.y - f.h * 0.35)), height);
  const right = share(Math.max(...main.map((f) => f.x + f.w * 1.15)), width);
  const bottom = share(Math.max(...main.map((f) => f.y + f.h * 1.1)), height);
  return { x, y, w: right - x, h: bottom - y };
}

/** Null when the detector is missing: a photo with undetected people is not „no face“. */
export async function measurePhoto(image: Buffer): Promise<Focus | null> {
  const detector = await loadYunet();
  if (!detector) return null;
  const { autoOrient } = await sharp(image).metadata();
  const small = await sharp(image)
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .toBuffer();
  const frame = await toBgr(small);
  const gesicht = mainFaces(await detector.detect(frame), frame.width, frame.height);
  return { aspekt: autoOrient.width / autoOrient.height, ...(gesicht && { gesicht }) };
}

const withFocus = (
  background: SharepicBackground,
  fokus: SharepicPhotoFocus | null
): SharepicBackground => {
  if (background.kind === 'farbe') return background;
  const { fokus: _old, ...rest } = background;
  // Parsed for the key order: two specs are compared as JSON.
  return sharepicBackgroundSchema.parse({ ...rest, ...(fokus && { fokus }) });
};

const mapBackgrounds = (
  spec: SharepicSpec,
  map: (background: SharepicBackground) => SharepicBackground
): SharepicSpec => ({
  ...spec,
  slides: spec.slides.map((slide) => ({ ...slide, background: map(slide.background) })),
});

/** The spec as the model may see it: the focus is the program's business. */
export const withoutPhotoFocus = (spec: SharepicSpec): SharepicSpec =>
  mapBackgrounds(spec, (background) => withFocus(background, null));

/**
 * `spec` with the focus of every background photo. A photo `previous` already
 * shows keeps what it had there, also nothing: measuring it now would move a
 * picture the person did not ask to change. A painted scene is made for its
 * text side and stays as painted.
 */
export async function withPhotoFocus(
  spec: SharepicSpec,
  previous: SharepicSpec | null,
  ownPhotos: readonly SharepicOwnPhoto[],
  load: PhotoLoader
): Promise<SharepicSpec> {
  const focus = new Map<string, SharepicPhotoFocus | null>();
  for (const { background: bg } of previous?.slides ?? []) {
    if (bg.kind !== 'farbe') focus.set(bg.filename, bg.fokus ?? null);
  }
  const open = new Set(
    spec.slides.flatMap(({ background: bg }) =>
      bg.kind !== 'farbe' && !focus.has(bg.filename) && !isSharepicSceneRef(bg.filename)
        ? [bg.filename]
        : []
    )
  );
  await Promise.all(
    [...open].map(async (foto) => {
      try {
        const image = await load(foto, ownPhotos);
        const measured = image && (await measurePhoto(image));
        if (measured) focus.set(foto, { foto, ...measured });
      } catch (err) {
        // Unmeasured, the composer centres the photo as before.
        log.warn(`photo not measured: ${err instanceof Error ? err.message : String(err)}`);
      }
    })
  );
  return mapBackgrounds(spec, (bg) =>
    bg.kind === 'farbe' ? bg : withFocus(bg, focus.get(bg.filename) ?? null)
  );
}

/** Every sharepic size is this wide. */
const WIDTH = 1080;
/** How far from its edge a text block reaches, as a share of the canvas: it fills about half. */
const TEXT_SHARE = { unten: 0.52, oben: 0.52, links: 0.6, rechts: 0.6 } as const;

/** Whether the faces stay clear of a text on `side` once the composer has moved the photo. */
function facesClear(focus: SharepicPhotoFocus, height: number, side: SharepicTextSide): boolean {
  const full = { x: 0, y: 0, width: WIDTH, height };
  const text = TEXT_SHARE[side];
  const free = {
    unten: { ...full, height: height * (1 - text) },
    oben: { ...full, y: height * text, height: height * (1 - text) },
    links: { ...full, x: WIDTH * text, width: WIDTH * (1 - text) },
    rechts: { ...full, width: WIDTH * (1 - text) },
  }[side];
  const face = faceOnCanvas(focus, placePhoto(focus, full, free));
  if (!face) return true;
  // The box has room for hair and chin; a tenth of it under the text hides no one.
  const slackX = face.width / 10;
  const slackY = face.height / 10;
  return (
    face.x >= free.x - slackX &&
    face.y >= free.y - slackY &&
    face.x + face.width <= free.x + free.width + slackX &&
    face.y + face.height <= free.y + free.height + slackY
  );
}

function slideOffFaces(slide: SharepicSlide, spec: SharepicSpec): SharepicSlide[] {
  const bg = slide.background;
  if (bg.kind !== 'foto' || !bg.fokus?.gesicht) return [];
  if (slide.items.some((i) => i.type === 'steckbrief')) return [];
  const brand = brandIdFor(spec.locale, spec.brand);
  const [across, down] = sharepicSizeLabel(spec.format).split(':').map(Number) as [number, number];
  const height = (WIDTH * down) / across;
  // Top or bottom text follows `position`, side text its column.
  const beside = bg.textSeite === 'links' || bg.textSeite === 'rechts';
  const now = beside ? bg.textSeite : slide.position === 'oben' ? 'oben' : 'unten';
  if (facesClear(bg.fokus, height, now)) return [];
  // The Austrian poster quote always stands at the bottom.
  const poster = brand === 'gruene-at' && slide.items.some((i) => i.type === 'zitat');
  const sides = (['unten', 'oben'] as const).filter((s) => s !== now && !(poster && s === 'oben'));
  const side = sides.find((s) => facesClear(bg.fokus!, height, s));
  if (side) return [{ ...slide, position: side, background: { ...bg, textSeite: side } }];
  // No side is free: the photo gets the upper half to itself, the text a colour.
  const panelColor =
    spec.slides.flatMap(({ background: b }) =>
      b.kind === 'farbe' ? [b.color] : b.kind === 'foto' ? [] : [b.panelColor]
    )[0] ?? SHAREPIC_BRAND_COLORS[brand][0]!;
  const { zeilenboxen: _boxes, ...plain } = slide;
  const { filename, fokus } = bg;
  return [{ ...plain, background: { kind: 'foto-oben', filename, fokus, panelColor } }];
}

/**
 * A first draft's text off the faces: on the other side of the photo, or, where
 * the people fill it, beside the photo. The model places the text from a
 * description of the photo and does not see where the heads are.
 */
export function textOffFaces(spec: SharepicSpec): SharepicSpec {
  return spec.slides.reduce<SharepicSpec>((result, slide, i) => {
    const [moved] = slideOffFaces(slide, result);
    if (!moved) return result;
    const next = { ...result, slides: result.slides.map((s, k) => (k === i ? moved : s)) };
    // The schema decides whether the slide's extras fit the other layout.
    const parsed = sharepicSpecSchema.safeParse(next);
    return parsed.success ? parsed.data : result;
  }, spec);
}
