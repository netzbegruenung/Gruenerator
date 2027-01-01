import { offerDraft } from '@gruenerator/chat/stores';
import { type FriendId } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { FRIENDS_LIST_KEY } from '@gruenerator/shared/hooks';
import { buildChatThreadSlug } from '@gruenerator/shared/utils';
import { toast } from '@gruenerator/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

/**
 * Öffnet den einen Chat mit einem Friend (beim ersten Mal legt der Server ihn
 * an). Ein `draft` landet im Eingabefeld und wird nicht gesendet; hat die
 * Person dort schon etwas angefangen, bleibt ihr Text stehen.
 */
export function useOpenFriendChat(navigateTo?: (path: string) => void) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationFn: async ({ friendId }: { friendId: FriendId; draft?: string }) => {
      const res = await getContractsClient().friends.thread({ params: { friendId } });
      if (res.status !== 200) throw new Error('friend thread failed');
      return res.body;
    },
    onSuccess: (thread, { draft }) => {
      void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
      if (draft && !offerDraft(thread.threadId, draft)) {
        toast.info('Im Chat steht noch ein Text von dir.');
      }
      const path = `/chat/${buildChatThreadSlug(thread.threadTitle, thread.slugSuffix)}`;
      if (navigateTo) navigateTo(path);
      else void navigate(path);
    },
    onError: () => toast.error('Der Chat ließ sich nicht öffnen.'),
  });
  return {
    open: (friendId: FriendId, draft?: string) => mutate({ friendId, ...(draft && { draft }) }),
    isPending,
  };
}
