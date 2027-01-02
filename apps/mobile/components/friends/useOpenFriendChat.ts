import { type FriendId } from '@gruenerator/contracts';
import { FRIENDS } from '@gruenerator/shared/agents';
import { getContractsClient } from '@gruenerator/shared/api';
import { FRIENDS_LIST_KEY } from '@gruenerator/shared/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

/** Where a Friend opens: the thread's row id and the agent that answers in it. */
export interface FriendTarget {
  threadId: string;
  agentId: string;
}

/** Opens the one chat with a friend; the server creates it the first time. */
export function useOpenFriendChat(onOpen: (target: FriendTarget) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (friendId: FriendId) => {
      const res = await getContractsClient().friends.thread({ params: { friendId } });
      if (res.status !== 200) throw new Error('friend thread failed');
      return res.body;
    },
    onSuccess: (thread, friendId) => {
      void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
      const friend = FRIENDS.find((f) => f.id === friendId);
      if (friend) onOpen({ threadId: thread.threadId, agentId: friend.agentId });
    },
    onError: () => {
      Alert.alert('Friend konnte nicht geöffnet werden', 'Bitte versuch es gleich noch einmal.');
    },
  });
}
