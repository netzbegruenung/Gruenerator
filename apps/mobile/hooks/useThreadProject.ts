import { getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';

/**
 * The Projekt a chat is filed in, `null` for none, `undefined` until known. Asked
 * for by id: the thread list's cache only knows it once the drawer has loaded.
 */
export function useThreadProject(threadId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['chat-thread-project', threadId],
    enabled: enabled && threadId !== null,
    queryFn: async () => {
      const res = await getContractsClient().threads.list({ query: { threadId: threadId! } });
      if (res.status !== 200) throw new Error('Chat konnte nicht geladen werden.');
      return res.body.find((t) => t.id === threadId)?.groupId ?? null;
    },
  });
}
