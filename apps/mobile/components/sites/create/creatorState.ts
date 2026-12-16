import { type SiteCreatedEventDetail, type SiteSketchEventDetail } from '@gruenerator/contracts';
import { type WebViewInboundMessage } from '@gruenerator/shared';

/** What the creator knows, as the phone preview draws it. */
export interface CreatorState {
  sketch: SiteSketchEventDetail;
  created: SiteCreatedEventDetail | null;
}

export const EMPTY_CREATOR_STATE: CreatorState = { sketch: {}, created: null };

/**
 * One `site_skizze` call on top of the ones before: its fields win, the rest stay. The question
 * is the exception — each call says what is asked now, and one without `frage` ends the choice
 * (the phone's own rule in `useCreatorSketch`).
 */
export function mergeSketch(
  prev: SiteSketchEventDetail,
  next: SiteSketchEventDetail
): SiteSketchEventDetail {
  const { frage: _asked, ...known } = prev;
  return { ...known, ...next };
}

/**
 * The messages that bring a freshly loaded preview to the creator's state. The page merges
 * sketches field by field, so the merged sketch draws the same phone as every call did.
 */
export function previewMessages(state: CreatorState): WebViewInboundMessage[] {
  const messages: WebViewInboundMessage[] = [];
  if (Object.keys(state.sketch).length > 0) {
    messages.push({ type: 'SITE_PREVIEW_SKETCH', detail: state.sketch });
  }
  if (state.created) messages.push({ type: 'SITE_PREVIEW_CREATED', detail: state.created });
  return messages;
}
