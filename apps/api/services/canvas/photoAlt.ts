/**
 * The alt text of a page's background photo, as the canvas templates name it
 * (`packages/canvas-editor/src/configs/photoAlt.ts`): the photo element reads
 * its picture from `currentImageSrc` and its description from
 * `currentImageAlt`, and the PDF export writes the photo as a `/Figure` with
 * that text as `/Alt`.
 *
 * The editor drops the text when a local edit swaps the photo, but takes a
 * remote state as it is. A server write through Hocuspocus is remote state,
 * so every server path that swaps `currentImageSrc` blanks the text itself.
 */
export const PHOTO_SRC_KEY = 'currentImageSrc';
export const PHOTO_ALT_KEY = 'currentImageAlt';

/**
 * `patch` with a blank alt text when it puts another photo on a page whose
 * state was `prev`. A patch that names the text itself keeps it.
 */
export function blankAltOnPhotoSwap(
  prev: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  if (!(PHOTO_SRC_KEY in patch) || PHOTO_ALT_KEY in patch) return patch;
  if (patch[PHOTO_SRC_KEY] === prev[PHOTO_SRC_KEY]) return patch;
  return { ...patch, [PHOTO_ALT_KEY]: '' };
}

/** The background photo of a page state, or null when it has none. */
export function photoOf(state: Record<string, unknown> | null | undefined): string | null {
  const src = state?.[PHOTO_SRC_KEY];
  return typeof src === 'string' && src !== '' ? src : null;
}

/**
 * A whole page state written back as a patch (a restored version): a photo without a stored
 * description gets a blank one, so the live text of whatever photo was on the page goes.
 */
export function withRestoredPhotoAlt(state: Record<string, unknown>): Record<string, unknown> {
  return PHOTO_SRC_KEY in state && !(PHOTO_ALT_KEY in state)
    ? { ...state, [PHOTO_ALT_KEY]: '' }
    : state;
}
