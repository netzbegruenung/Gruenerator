/**
 * The alt text a person confirmed in the chat („Alt-Text vorschlagen“ → „Übernehmen“) becomes
 * the description of the photo on the sharepic's canvas page (`currentImageAlt`), so the PDF
 * export writes that photo as a `/Figure` with it (#6405).
 *
 * A text describes the image the person saw: the canvas version on screen (`version`, 0 when
 * the chat had not seen a canvas version yet, which is the image as generated and minted as
 * version 1) and the slide. It is written only while that image is still the page: the head
 * is still that version, and the page still shows the photo that version had. A studio edit
 * does not make a version, so the photo is compared too. Anything else drops the text on the
 * canvas; it stays on the chat variant (`confirmedAlts`).
 */
import { getSharepicTemplateDescriptor } from '@gruenerator/contracts';

import { baseForPatch } from '../../../services/canvas/canvasPatchBase.js';
import { checkCanvasWriteAccess } from '../../../services/canvas/canvasRepository.js';
import {
  applyCanvasStatePatch,
  applyDeckChanges,
  getCurrentCanvasState,
  getCurrentDeckState,
} from '../../../services/canvas/canvasStateService.js';
import {
  getCanvasVersion,
  getLatestCanvasVersionNumber,
} from '../../../services/canvas/canvasVersionRepository.js';
import { PHOTO_ALT_KEY, photoOf } from '../../../services/canvas/photoAlt.js';

/** The version a mint writes (`createSeededCanvas`): what the chat shows as version 0. */
const MINT_VERSION = 1;

export type AltBridgeOutcome = 'written' | 'not_writable' | 'stale' | 'no_photo';

interface PageState {
  state?: Record<string, unknown>;
}

/** The state of page `slide` in a stored version: a deck keeps `pages`, a single page is flat. */
function pageStateOf(
  state: Record<string, unknown>,
  slide: number
): Record<string, unknown> | null {
  const pages = state.pages;
  if (Array.isArray(pages)) return (pages[slide] as PageState | undefined)?.state ?? null;
  return slide === 0 ? state : null;
}

export async function bridgeConfirmedAltToCanvas(args: {
  canvasId: string;
  canvasType: string;
  userId: string;
  version: number;
  slide: number;
  text: string;
}): Promise<AltBridgeOutcome> {
  const { canvasId, slide } = args;
  // The write goes past the canvas ACL (internal Yjs API), like a chat edit.
  if ((await checkCanvasWriteAccess(canvasId, args.userId)).kind !== 'ok') return 'not_writable';

  const confirmed = args.version || MINT_VERSION;
  if ((await getLatestCanvasVersionNumber(canvasId)) !== confirmed) return 'stale';
  const snapshot = await getCanvasVersion(canvasId, confirmed);
  const described = photoOf(snapshot ? pageStateOf(snapshot.state, slide) : null);
  if (!described) return 'no_photo';

  const patch = { [PHOTO_ALT_KEY]: args.text };
  if (getSharepicTemplateDescriptor(args.canvasType)?.deck) {
    const { pages } = await getCurrentDeckState(canvasId);
    const page = pages[slide];
    if (!page || photoOf(page.state) !== described) return 'stale';
    await applyDeckChanges(canvasId, {
      seedPages: pages,
      pagePatches: [{ pageId: page.id, patch, base: baseForPatch(page.state, patch) }],
      newPages: pages.map((p) =>
        p.id === page.id ? { ...p, state: { ...p.state, ...patch } } : p
      ),
    });
    return 'written';
  }

  if (slide !== 0) return 'no_photo';
  const live = (await getCurrentCanvasState(canvasId)).state;
  if (photoOf(live) !== described) return 'stale';
  await applyCanvasStatePatch(canvasId, patch, {
    seedState: { ...live, ...patch },
    base: baseForPatch(live, patch),
  });
  return 'written';
}
