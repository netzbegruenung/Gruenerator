import '../canvasHost';
import { type PhotoTone } from '@gruenerator/canvas-editor/composer';
import { getCanvasFormatOrDefault } from '@gruenerator/canvas-editor/formats';
import {
  focusOfBackground,
  placePhoto,
  shareCanvasPreviewUrl,
  type SharepicFormat,
  type SharepicPhotoFocus,
  type SharepicSpec,
  type SharepicTextSide,
} from '@gruenerator/contracts';

/** Sampling grid: the canvas of the spec's format, cover-cropped and shrunk to this width. */
const SAMPLE_W = 54;
const sampleHeight = (format?: SharepicFormat) => {
  const { width, height } = getCanvasFormatOrDefault(format);
  return Math.round((SAMPLE_W * height) / width);
};
/** Share of the picture the text side covers. */
const SIDE_SHARE = { links: 0.6, rechts: 0.6, unten: 0.62, oben: 0.62 } as const;

/**
 * The photo tier the tone is read from. The sample is 54px wide, and the bare
 * source is the original — up to 7.5 MB for a stock file, full size for a live
 * Unsplash photo — which every chat sharepic downloaded before it could render,
 * and then the canvas loaded the photo again at its own size.
 */
const TONE_SOURCE_WIDTH = 200;
const toneSource = (src: string): string => shareCanvasPreviewUrl(src, TONE_SOURCE_WIDTH) ?? src;

/** Longest wait for a photo; drafting never blocks longer on a tone. */
const LOAD_TIMEOUT_MS = 5000;

/** Mean and spread of the gamma-encoded luma (Rec. 601, 0–1) over the text side. */
export function sideLuminance(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  side: SharepicTextSide
): { mean: number; stdev: number } {
  const x0 = side === 'rechts' ? Math.floor(width * (1 - SIDE_SHARE.rechts)) : 0;
  const x1 = side === 'links' ? Math.ceil(width * SIDE_SHARE.links) : width;
  const y0 = side === 'unten' ? Math.floor(height * (1 - SIDE_SHARE.unten)) : 0;
  const y1 = side === 'oben' ? Math.ceil(height * SIDE_SHARE.oben) : height;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4;
      const l = (0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!) / 255;
      sum += l;
      sumSq += l * l;
      n++;
    }
  }
  if (n === 0) return { mean: 0.5, stdev: 0 };
  const mean = sum / n;
  return { mean, stdev: Math.sqrt(Math.max(0, sumSq / n - mean * mean)) };
}

export function classifyTone(mean: number, stdev: number): PhotoTone {
  if (mean > 0.55 || (mean > 0.4 && stdev > 0.22)) return 'hell';
  if (mean < 0.3 && stdev < 0.18) return 'dunkel';
  return 'mittel';
}

export const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    // The tone is read back with getImageData: without CORS a photo from another
    // origin (the MCP widget's signed URLs) taints the canvas and measures nothing.
    image.crossOrigin = 'anonymous';
    image.src = src;
  });

/** Measured tones only; a failed load is not cached, the next compose retries. */
const cache = new Map<string, PhotoTone>();
/** The crop, and so the tone, depends on the format's aspect and on where the faces are. */
const key = (
  filename: string,
  side: SharepicTextSide,
  sampleH: number,
  focus: SharepicPhotoFocus | null
) => `${filename}|${side}|${sampleH}|${focus ? JSON.stringify(focus) : ''}`;

/** The faces the composer moves this photo by; null where it centres it. */
function faceFocus(spec: SharepicSpec, filename: string): SharepicPhotoFocus | null {
  for (const { background: bg, items } of spec.slides) {
    if (bg.kind !== 'foto' || bg.filename !== filename) continue;
    if (items.some((i) => i.type === 'steckbrief')) continue;
    const focus = focusOfBackground(bg);
    if (focus?.gesicht) return focus;
  }
  return null;
}

/** Where the photo lies on the sample, as the composer places it on the canvas. */
export function samplePlacement(
  image: { width: number; height: number },
  side: SharepicTextSide,
  sampleH: number,
  focus: SharepicPhotoFocus | null
): { x: number; y: number; width: number; height: number } {
  const full = { x: 0, y: 0, width: SAMPLE_W, height: sampleH };
  if (focus) {
    const text = SIDE_SHARE[side];
    // The composer knows the text block's real height; its share is close enough for a tone.
    const free = {
      unten: { ...full, height: sampleH * (1 - text) },
      oben: { ...full, y: sampleH * text, height: sampleH * (1 - text) },
      links: { ...full, x: SAMPLE_W * text, width: SAMPLE_W * (1 - text) },
      rechts: { ...full, width: SAMPLE_W * (1 - text) },
    }[side];
    return placePhoto(focus, full, free);
  }
  const scale = Math.max(SAMPLE_W / image.width, sampleH / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (SAMPLE_W - width) / 2, y: (sampleH - height) / 2, width, height };
}

async function measure(
  src: string,
  side: SharepicTextSide,
  sampleH: number,
  focus: SharepicPhotoFocus | null
): Promise<PhotoTone | null> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const image = await Promise.race([
      loadImage(src),
      new Promise<never>((_, reject) => {
        timer = setTimeout(reject, LOAD_TIMEOUT_MS);
      }),
    ]);
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_W;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !image.naturalWidth) return null;
    const natural = { width: image.naturalWidth, height: image.naturalHeight };
    const at = samplePlacement(natural, side, sampleH, focus);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, at.x, at.y, at.width, at.height);
    const { data } = ctx.getImageData(0, 0, SAMPLE_W, sampleH);
    const { mean, stdev } = sideLuminance(data, SAMPLE_W, sampleH, side);
    return classifyTone(mean, stdev);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Measures every photo of the spec on its text side; never throws. */
export async function primePhotoTones(
  spec: SharepicSpec,
  photoSrc: (filename: string) => string
): Promise<void> {
  const jobs = new Map<string, Promise<void>>();
  const sampleH = sampleHeight(spec.format);
  for (const slide of spec.slides) {
    const bg = slide.background;
    if (bg.kind !== 'foto') continue;
    const focus = faceFocus(spec, bg.filename);
    const k = key(bg.filename, bg.textSeite, sampleH, focus);
    if (cache.has(k) || jobs.has(k)) continue;
    jobs.set(
      k,
      measure(toneSource(photoSrc(bg.filename)), bg.textSeite, sampleH, focus).then((tone) => {
        if (tone) cache.set(k, tone);
      })
    );
  }
  await Promise.all(jobs.values());
}

/** Own-photo ids (`upload:N`) are only unique within one creator session. */
export function forgetUploadTones(): void {
  for (const k of cache.keys()) if (k.startsWith('upload:')) cache.delete(k);
}

export const cachedPhotoTone = (
  filename: string,
  side: SharepicTextSide,
  spec: SharepicSpec
): PhotoTone | null =>
  cache.get(key(filename, side, sampleHeight(spec.format), faceFocus(spec, filename))) ?? null;
