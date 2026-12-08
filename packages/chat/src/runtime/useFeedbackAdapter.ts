'use client';

import { type FeedbackAdapter } from '@assistant-ui/react';
import { FRIEND_PROACTIVE_INTENT } from '@gruenerator/contracts';
import { useMemo, useRef } from 'react';

import { useChatConfigStore } from '../stores/chatConfigStore';

/**
 * Thumbs up/down → Langfuse score on this turn's trace. The backend put the
 * trace id into the turn metadata, which the parsers stored on
 * `custom.streamMetadata`. No traceId (Langfuse off) → no-op. A per-trace guard
 * skips re-POSTing the same rating when the user toggles/double-clicks.
 *
 * Shared by every surface that renders the thumbs: the chat runtime, the
 * notebook runtime and the embedded editor sidebars. assistant-ui's
 * `submitFeedback` THROWS when no feedback adapter is registered, so a surface
 * that shows the buttons must register one — useFeedbackAdapter.vitest.ts
 * checks every `useLocalRuntime` call in this package for it.
 *
 * A message a Friend wrote on its own has no trace; its rating goes to
 * `/api/friends/feedback` by message id, and the friend's next run reads it.
 */
export function useFeedbackAdapter(): FeedbackAdapter {
  const lastFeedbackRef = useRef(new Map<string, 'positive' | 'negative'>());
  return useMemo<FeedbackAdapter>(
    () => ({
      submit: ({ message, type }) => {
        const custom = message.metadata?.custom as
          { streamMetadata?: { traceId?: string; intent?: string } } | undefined;
        const traceId = custom?.streamMetadata?.traceId;
        const friendMessage =
          !traceId && custom?.streamMetadata?.intent === FRIEND_PROACTIVE_INTENT;
        const key = traceId ?? (friendMessage ? message.id : null);
        if (!key) return;
        if (lastFeedbackRef.current.get(key) === type) return;
        lastFeedbackRef.current.set(key, type);
        const { fetch: configFetch, endpoints } = useChatConfigStore.getState();
        const request = traceId
          ? { url: endpoints.feedback, body: { traceId, value: type } }
          : { url: endpoints.friendFeedback, body: { messageId: message.id, value: type } };
        void configFetch(request.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request.body),
        })
          .then((res) => {
            // fetch resolves on 4xx/5xx too, so the guard above would otherwise
            // lock in a rating the backend rejected and block every retry.
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
          })
          .catch((err) => {
            lastFeedbackRef.current.delete(key);
            console.warn('[Feedback] submit failed', err);
          });
      },
    }),
    []
  );
}
