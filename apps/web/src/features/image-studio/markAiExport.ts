import { hasAiMarker, injectAiMarker, SHAREPIC_SOURCE_KEY } from '@gruenerator/contracts';

import { resolveApiAssetUrl } from '../../utils/platform';

import { webCanvasImageUrls } from './webCanvasImageUrls';

/**
 * Whether an image on the canvas is AI-made, read from its original's own
 * metadata: `upload_source` cannot tell, cut-outs share `ai_generated`. Only
 * the original has it, the WebP tier the canvas draws is written without.
 */
const markerOf = new Map<string, Promise<boolean>>();

function carriesAiMarker(src: string): Promise<boolean> {
  let marked = markerOf.get(src);
  if (!marked) {
    marked = fetch(resolveApiAssetUrl(webCanvasImageUrls.originalUrl(src)))
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return hasAiMarker(new Uint8Array(await res.arrayBuffer()));
      })
      .catch((error: unknown) => {
        // The next export asks again; this one goes out without waiting for an answer.
        markerOf.delete(src);
        console.warn('[markAiExport] original not readable:', src, error);
        return false;
      });
    markerOf.set(src, marked);
  }
  return marked;
}

/** Images from the media library, and one still uploading (`blob:`). Stock photos and assets are not AI-made. */
const isPersonalImage = (value: string): boolean =>
  value.startsWith('blob:') || webCanvasImageUrls.originalUrl(value) !== value;

function collectImages(value: unknown, into: Set<string>): void {
  if (typeof value === 'string') {
    if (isPersonalImage(value)) into.add(value);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      // The spec the page was composed from, not what it shows now.
      if (key !== SHAREPIC_SOURCE_KEY) collectImages(child, into);
    }
  }
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

/**
 * An exported page image, marked `compositeWithTrainedAlgorithmicMedia` when the
 * page shows an AI image: the canvas drops the metadata of what it draws. A page
 * without one stays unmarked on purpose, or Instagram labels plain templates
 * „AI info" (docs/CLAUDE-ki-vo.md). Never rejects: an image without metadata
 * beats a failed download.
 */
export async function markAiExport(
  dataUrl: string,
  { state }: { state: Record<string, unknown> }
): Promise<string> {
  const images = new Set<string>();
  // On a colour background the freeform page keeps its photo in state, hidden.
  const hidesPhoto = state.backgroundMode === 'color';
  collectImages(hidesPhoto ? { ...state, currentImageSrc: null } : state, images);
  if (images.size === 0) return dataUrl;
  try {
    const marked = await Promise.all([...images].map(carriesAiMarker));
    if (!marked.includes(true)) return dataUrl;
    const blob = await (await fetch(dataUrl)).blob();
    const out = injectAiMarker(
      new Uint8Array(await blob.arrayBuffer()),
      'compositeWithTrainedAlgorithmicMedia'
    );
    return out ? await readAsDataUrl(new Blob([out], { type: blob.type })) : dataUrl;
  } catch (error) {
    console.warn('[markAiExport] marker not written:', error);
    return dataUrl;
  }
}
