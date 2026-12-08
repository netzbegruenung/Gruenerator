/**
 * The alt text of a template's background photo (`currentImageSrc`). The photo
 * element names this key as its `altKey`, so the vector PDF export writes the
 * photo as a `/Figure` with this text as `/Alt`; blank or missing leaves it an
 * artifact (decoration).
 *
 * The text describes one photo: every action that swaps or removes the photo
 * blanks it (`PHOTO_ALT_CLEARED`), and `createInitialState` carries it, because
 * card renders and remote-sync re-seeds run through that whitelist.
 */
export const PHOTO_ALT_KEY = 'currentImageAlt';

export interface PhotoAltState {
  currentImageAlt?: string;
}

/** Spread into a photo swap: the old photo's text does not describe the new one. */
export const PHOTO_ALT_CLEARED = { currentImageAlt: '' } as const satisfies PhotoAltState;

/** The alt text from the props, for `createInitialState` and the host's `seedProps`. */
export function carryPhotoAlt(props: Record<string, unknown>): PhotoAltState {
  const alt = props[PHOTO_ALT_KEY];
  return typeof alt === 'string' && alt.trim() !== '' ? { currentImageAlt: alt } : {};
}
