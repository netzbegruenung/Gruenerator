/**
 * The alt text of a template's background photo (`currentImageSrc`). The photo
 * element names this key as its `altKey`, so the vector PDF export writes the
 * photo as a `/Figure` with this text as `/Alt`; blank or missing leaves it an
 * artifact (decoration).
 *
 * The text describes one photo. The editor blanks it when an edit on the page
 * swaps or removes the photo (`clearReplacedPictureAlts`, @ggraphic/editor
 * alpha.29), but takes a restored history entry as it is: an action that
 * builds its history snapshot by hand from the state before the swap blanks it
 * there (`PHOTO_ALT_CLEARED`), or a redo puts the old text on the new photo.
 * Server writes are remote state and blank it themselves
 * (`apps/api/services/canvas/photoAlt.ts`). `createInitialState` carries it,
 * because card renders and `seedProps` call it outside the editor.
 */
export const PHOTO_ALT_KEY = 'currentImageAlt';

export interface PhotoAltState {
  currentImageAlt?: string;
}

/** Spread into a hand-built history snapshot of a photo swap: the old photo's text does not describe the new one. */
export const PHOTO_ALT_CLEARED = { currentImageAlt: '' } as const satisfies PhotoAltState;

/** The alt text from the props, for `createInitialState` and the host's `seedProps`. */
export function carryPhotoAlt(props: Record<string, unknown>): PhotoAltState {
  const alt = props[PHOTO_ALT_KEY];
  return typeof alt === 'string' && alt.trim() !== '' ? { currentImageAlt: alt } : {};
}
