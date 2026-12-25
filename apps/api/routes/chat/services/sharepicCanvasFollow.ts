/**
 * Whether the canvas a chat sharepic was saved as may follow the sharepic's
 * spec (#6572). Every chat sharepic is saved as a canvas right after the turn,
 * so "the variant has a canvas" says nothing about editor work. What does: the
 * editor writes no version (editor saves go through Hocuspocus), every server
 * write does. A canvas whose pages are still the pages of its newest version
 * holds nothing the editor changed, so replacing them loses nothing.
 *
 * The check can only err towards "touched": a canvas the editor merely
 * normalised on open counts as edited and is let go of, as before.
 */
import { isDeepStrictEqual } from 'node:util';

import { checkCanvasWriteAccess } from '../../../services/canvas/canvasRepository.js';
import { getCurrentDeckState } from '../../../services/canvas/canvasStateService.js';
import {
  getCanvasVersion,
  getLatestCanvasVersionNumber,
} from '../../../services/canvas/canvasVersionRepository.js';
import { PHOTO_ALT_KEY } from '../../../services/canvas/photoAlt.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('sharepicCanvasFollow');

type ComparablePage = { configId: unknown; state: Record<string, unknown> };

/**
 * Pages as the comparison sees them: by position (a seed without ids gets
 * `seed-<i>`), without the photo description — the chat writes it past the
 * version history (`sharepicAltBridge.ts`), and a replaced spec drops it anyway.
 */
function comparablePages(pages: unknown): ComparablePage[] | null {
  if (!Array.isArray(pages) || pages.length === 0) return null;
  const out: ComparablePage[] = [];
  for (const page of pages) {
    const state = (page as { state?: unknown } | null)?.state;
    if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
    const { [PHOTO_ALT_KEY]: _alt, ...rest } = state as Record<string, unknown>;
    out.push({ configId: (page as { configId?: unknown }).configId, state: rest });
  }
  return out;
}

/** The canvas still shows exactly what the server last wrote into it. */
export async function canvasUntouchedSinceLastVersion(canvasId: string): Promise<boolean> {
  try {
    const head = await getLatestCanvasVersionNumber(canvasId);
    if (head == null) return false;
    const written = comparablePages((await getCanvasVersion(canvasId, head))?.state.pages);
    if (!written) return false;
    const live = comparablePages((await getCurrentDeckState(canvasId)).pages);
    return live !== null && isDeepStrictEqual(written, live);
  } catch (err) {
    // swallow-ok: unknown means "touched", which keeps the editor's work
    log.warn(`[SharepicFollow] Could not compare ${canvasId}: ${err}`);
    return false;
  }
}

/** `userId` may rewrite the canvas, and nothing on it came from the editor. */
export async function canvasCanFollowVariant(canvasId: string, userId: string): Promise<boolean> {
  if ((await checkCanvasWriteAccess(canvasId, userId)).kind !== 'ok') return false;
  return canvasUntouchedSinceLastVersion(canvasId);
}
