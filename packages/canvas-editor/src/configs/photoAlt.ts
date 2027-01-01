/**
 * The alt text of a template's background photo (`currentImageSrc`). The photo
 * element names this key as its `altKey`, so the vector PDF export writes the
 * photo as a `/Figure` with this text as `/Alt`; blank or missing leaves it an
 * artifact (decoration).
 *
 * The text describes one photo. The editor blanks it when an edit on the page
 * swaps or removes the photo (`clearReplacedPictureAlts`, @ggraphic/editor
 * alpha.29). Host-built history snapshots need no blanking of their own:
 * GenericCanvas passes `readState` to `useCanvasUndoRedo`, so both history
 * savers ignore the snapshot argument an action hands `saveToHistory` and
 * snapshot the committed state, which already went through that wrapper
 * (Movm/ggraphic#267). Server writes are remote state and blank it themselves
 * (`apps/api/services/canvas/photoAlt.ts`). `createInitialState` carries it,
 * because card renders and `seedProps` call it outside the editor.
 */
export const PHOTO_ALT_KEY = 'currentImageAlt';

export interface PhotoAltState {
  currentImageAlt?: string;
}

/** The alt text from the props, for `createInitialState` and the host's `seedProps`. */
export function carryPhotoAlt(props: Record<string, unknown>): PhotoAltState {
  const alt = props[PHOTO_ALT_KEY];
  return typeof alt === 'string' && alt.trim() !== '' ? { currentImageAlt: alt } : {};
}
