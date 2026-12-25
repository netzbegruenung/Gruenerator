import {
  FRIEND_PROACTIVE_INTENT,
  type FriendClientSignalKind,
  type FriendSignalBody,
} from '@gruenerator/contracts';

import { useChatConfigStore } from '../stores/chatConfigStore';

/**
 * Eine Nachricht, die ein Friend von sich aus geschrieben hat: ohne Langfuse-
 * Trace, aber mit dem proaktiven Intent. Eine Erkennung für Bewertung und Signale.
 */
export function isFriendMessage(message: {
  metadata?: { custom?: Record<string, unknown> | null } | null;
}): boolean {
  const meta = message.metadata?.custom?.streamMetadata;
  if (typeof meta !== 'object' || meta === null) return false;
  const { traceId, intent } = meta as { traceId?: unknown; intent?: unknown };
  return !traceId && intent === FRIEND_PROACTIVE_INTENT;
}

/** Fire-and-forget: ein Signal zu einem Friend-Vorschlag; Fehler bleiben still. */
export function reportFriendSignal(body: {
  kind: FriendClientSignalKind;
  messageId?: string;
  variantId?: string;
  threadId?: string;
}): void {
  const { fetch: configFetch, endpoints } = useChatConfigStore.getState();
  const payload: FriendSignalBody = body;
  try {
    void configFetch(endpoints.friendSignal, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      // swallow-ok: Signale sind Beiwerk; sie dürfen nie den Nutzerweg stören.
    }).catch(() => {});
  } catch {
    // swallow-ok: Signale sind Beiwerk; sie dürfen nie den Nutzerweg stören.
  }
}
