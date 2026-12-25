import {
  getThreadAgentId,
  requestThreadListReload,
  useAgentStore,
  type ForkFromMessage,
} from '@gruenerator/chat';
import { friendForAgent } from '@gruenerator/shared/agents';
import { getContractsClient } from '@gruenerator/shared/api';
import { buildChatThreadSlug } from '@gruenerator/shared/utils';
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { useIsTemporaryChat } from '@/features/chat/TemporaryChat';

/**
 * „Ab hier neuer Chat" for the open chat: copies it up to an answer and opens
 * the copy. Null where the server refuses a copy (temporary and friend chats).
 */
export function useForkFromAnswer(): ForkFromMessage | null {
  const navigate = useNavigate();
  const threadId = useAgentStore((s) => s.currentThreadId);
  const temporary = useIsTemporaryChat();

  const fork = useCallback<ForkFromMessage>(
    async (messageId) => {
      if (!threadId) return;
      try {
        const res = await getContractsClient().chatThreadSharing.fork({
          params: { threadId },
          body: { upToMessageId: messageId },
        });
        if (res.status === 200) {
          const { slugSuffix, title } = res.body;
          requestThreadListReload();
          void navigate(
            `/chat/${slugSuffix ? buildChatThreadSlug(title, slugSuffix) : res.body.threadId}`
          );
          return;
        }
        if (res.status === 404) {
          // The answer was replaced (edited, regenerated) or not stored.
          toast.error('Diese Antwort wurde nicht gefunden. Lade die Seite neu.');
          return;
        }
      } catch (error) {
        console.error('Fork error:', error);
      }
      toast.error('Der Chat konnte nicht kopiert werden. Bitte versuche es erneut.');
    },
    [navigate, threadId]
  );

  if (!threadId || temporary || friendForAgent(getThreadAgentId(threadId))) return null;
  return fork;
}
