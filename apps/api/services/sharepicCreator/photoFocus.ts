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
import { getBrandPack } from '@gruenerator/contracts/brand';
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
 * text side and stays as painted. A colour wash never stays on a known face,
 * no matter which round asked for it.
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
  // `upload:N` can name another photo by now, so a kept box of one is measured again.
  const settled = (name: string) =>
    focus.has(name) && !(focus.get(name) && name.startsWith('upload:'));
  const open = new Set(
    spec.slides.flatMap(({ background: bg }) =>
      bg.kind !== 'farbe' && !settled(bg.filename) && !isSharepicSceneRef(bg.filename)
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
  return mapBackgrounds(spec, (bg) => {
    if (bg.kind === 'farbe') return bg;
    const fokus = focus.get(bg.filename) ?? null;
    if (bg.kind === 'foto' && bg.toenung && fokus?.gesicht) {
      const { toenung: _wash, ...plain } = bg;
      return withFocus(plain, fokus);
    }
    return withFocus(bg, fokus);
  });
}

/**
 * People are never dyed green: a `bild` the draft wants tinted keeps its own
 * colours when a face is in it. One `previous` already showed tinted stays.
 */
export async function withoutGreenFaces(
  spec: SharepicSpec,
  previous: SharepicSpec | null,
  ownPhotos: readonly SharepicOwnPhoto[],
  load: PhotoLoader
): Promise<SharepicSpec> {
  const tinted = (from: SharepicSpec | null) =>
    new Set(
      (from?.slides ?? []).flatMap((slide) =>
        slide.items.flatMap((i) => (i.type === 'bild' && i.filter === 'gruen' ? [i.quelle] : []))
      )
    );
  const kept = tinted(previous);
  const faces = new Set<string>();
  await Promise.all(
    [...tinted(spec)]
      .filter((quelle) => !kept.has(quelle))
      .map(async (quelle) => {
        try {
          const image = await load(quelle, ownPhotos);
          if (image && (await measurePhoto(image))?.gesicht) faces.add(quelle);
        } catch (err) {
          log.warn(`tint not checked: ${err instanceof Error ? err.message : String(err)}`);
        }
      })
  );
  if (!faces.size) return spec;
  return {
    ...spec,
    slides: spec.slides.map((slide) => ({
      ...slide,
      items: slide.items.map((i) =>
        i.type === 'bild' && i.filter === 'gruen' && faces.has(i.quelle)
          ? { ...i, filter: 'original' as const }
          : i
      ),
    })),
  };
}

/** Every sharepic size is this wide. */
const WIDTH = 1080;
/** A quote alone is lower: its type never grows into a headline's. */
const QUOTE_SHARE = 0.44;
/** How far from its edge a text block reaches, as a share of the canvas: it fills about half. */
const TEXT_SHARE = { unten: 0.48, oben: 0.48, links: 0.6, rechts: 0.6 } as const;

/** Boxes in the middle leave the photo free above them. */
const MIDDLE_SHARE = 0.74;

/** Whether the faces stay clear of a text on `side` once the composer has moved the photo. */
function facesClear(
  focus: SharepicPhotoFocus,
  height: number,
  side: SharepicTextSide,
  text: number = TEXT_SHARE[side]
): boolean {
  const full = { x: 0, y: 0, width: WIDTH, height };
  const free = {
    unten: { ...full, height: height * (1 - text) },
    oben: { ...full, y: height * text, height: height * (1 - text) },
    links: { ...full, x: WIDTH * text, width: WIDTH * (1 - text) },
    rechts: { ...full, width: WIDTH * (1 - text) },
  }[side];
  const face = faceOnCanvas(focus, placePhoto(focus, full, free));
  if (!face) return true;
  // The box has room for hair and chin: this much of it may lie under the text.
  // More at the chin, where the box also reaches onto the neck.
  const hair = face.height * 0.1;
  const chin = face.height * 0.2;
  const slackX = face.width * 0.1;
  return (
    face.x >= free.x - slackX &&
    face.y >= free.y - hair &&
    face.x + face.width <= free.x + free.width + slackX &&
    face.y + face.height <= free.y + free.height + chin
  );
}

function slideOffFaces(slide: SharepicSlide, spec: SharepicSpec, order: string): SharepicSlide[] {
  const bg = slide.background;
  if (bg.kind !== 'foto' || !bg.fokus) return [];
  if (slide.items.some((i) => i.type === 'steckbrief')) return [];
  const brand = brandIdFor(spec.locale, spec.brand);
  const { composer } = getBrandPack(spec.locale, spec.brand);
  const [across, down] = sharepicSizeLabel(spec.format).split(':').map(Number) as [number, number];
  const height = (WIDTH * down) / across;
  const quote = slide.items.length === 1 && slide.items[0]!.type === 'zitat';
  const clear = (side: SharepicTextSide) =>
    facesClear(
      bg.fokus!,
      height,
      side,
      quote && (side === 'unten' || side === 'oben') ? QUOTE_SHARE : TEXT_SHARE[side]
    );
  // The Austrian poster quote always stands at the bottom.
  const poster = composer.quoteStyle === 'poster' && slide.items.some((i) => i.type === 'zitat');
  // Line boxes stand where `position` says, also in the middle; free text keeps its column.
  const boxed = composer.features.zeilenboxen && !!slide.zeilenboxen;
  const boxesOnly = boxed && !slide.items.some((i) => i.type === 'zitat' || i.type === 'frage');
  const beside = !poster && !boxesOnly && (bg.textSeite === 'links' || bg.textSeite === 'rechts');
  // Top or bottom text follows `position`, side text its column.
  const now = beside ? bg.textSeite : !poster && slide.position === 'oben' ? 'oben' : 'unten';
  const middle = boxed && !beside && slide.position === 'mitte';
  if (middle ? facesClear(bg.fokus, height, 'unten', MIDDLE_SHARE) : !beside && clear(now))
    return [];
  // The person asked for this column.
  if (beside && new RegExp(`\\b${now}\\b`, 'i').test(order) && clear(now)) return [];
  const sides = (['unten', 'oben'] as const).filter(
    (s) => (middle || s !== now) && !(poster && s === 'oben')
  );
  // Also for a column no face asks for: it is half as wide and sets the type small.
  const side = sides.find(clear);
  if (side) return [{ ...slide, position: side, background: { ...bg, textSeite: side } }];
  if (beside && clear(now)) return [];
  // No side is free: the photo gets the upper half to itself, the text a colour.
  const panelColor =
    spec.slides.flatMap(({ background: b }) =>
      b.kind === 'farbe' ? [b.color] : b.kind === 'foto' ? [] : [b.panelColor]
    )[0] ?? SHAREPIC_BRAND_COLORS[brand][0]!;
  const { zeilenboxen: _boxes, ...plain } = slide;
  const { filename, fokus } = bg;
  // `unten` would leave the upper half of the panel empty; a date or place needs its foot.
  const position = slide.datum || slide.ort ? 'oben' : 'mitte';
  return [{ ...plain, position, background: { kind: 'foto-oben', filename, fokus, panelColor } }];
}

/**
 * A first draft's text off the faces and out of a needless side column: on the other side of the photo, or, where
 * the people fill it, beside the photo. The model places the text from a
 * description of the photo and does not see where the heads are. A free column
 * the order names stays.
 */
export function textOffFaces(spec: SharepicSpec, order: string): SharepicSpec {
  return spec.slides.reduce<SharepicSpec>((result, slide, i) => {
    const [moved] = slideOffFaces(slide, result, order);
    if (!moved) return result;
    const next = { ...result, slides: result.slides.map((s, k) => (k === i ? moved : s)) };
    // The schema decides whether the slide's extras fit the other layout.
    const parsed = sharepicSpecSchema.safeParse(next);
    return parsed.success ? parsed.data : result;
  }, spec);
}
