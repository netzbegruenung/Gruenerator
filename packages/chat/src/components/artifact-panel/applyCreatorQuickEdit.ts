import { type SharepicQuickEditBody } from '@gruenerator/contracts';

import { dropCachedSharepicRender } from '../../hooks/useSharepicThumbnail';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useSharepicAltStore } from '../../stores/sharepicAltStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';
import { useSharepicReviewStore } from '../../stores/sharepicReviewStore';

export type CreatorQuickEditOutcome = { ok: true } | { ok: false; error: string };

/**
 * Saves a quick edit of a chat CREATOR sharepic on the server and brings the
 * session in line: card and panel render the corrected props (like after the
 * vision review), the alt texts and the region mark of the replaced spec go.
 * One path for the panel and the size chip under the card.
 */
export async function applyCreatorQuickEdit(
  threadId: string,
  variantId: string,
  props: Record<string, unknown>,
  body: SharepicQuickEditBody
): Promise<CreatorQuickEditOutcome> {
  const edit = useChatConfigStore.getState().quickEditCreatorSharepic;
  if (!edit) return { ok: false, error: 'Die Änderung ist hier nicht möglich.' };
  try {
    const res = await edit(threadId, variantId, body);
    if (!res.ok) return { ok: false, error: res.error };
    const { creatorSpec, attributions, editorChangesDropped } = res.result;
    const next: Record<string, unknown> = {
      ...props,
      creatorSpec,
      attributions,
      ...(editorChangesDropped && { editorChangesDropped: true }),
    };
    dropCachedSharepicRender(variantId);
    useSharepicReviewStore.getState().setReviewed(variantId, next);
    const live = useSharepicLiveStore.getState();
    // The server dropped the alt texts of the replaced spec; so does the session.
    useSharepicAltStore.getState().clear(variantId);
    const active = live.activeVariant;
    if (active?.variantId === variantId) {
      const { confirmedAlts: _old, ...rest } = active;
      if (editorChangesDropped) {
        // The server let go of the canvas: the spec rules again.
        live.dropEntry(variantId);
        live.setActiveVariant({ ...rest, canvasId: null, initialProps: next });
      } else if (active.confirmedAlts) {
        live.setActiveVariant(rest);
      }
    } else if (editorChangesDropped) {
      live.dropEntry(variantId);
    }
    // The mark pointed into the version that was just replaced.
    live.setMarkedRegion(null);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Die Änderung konnte nicht gespeichert werden.' };
  }
}
