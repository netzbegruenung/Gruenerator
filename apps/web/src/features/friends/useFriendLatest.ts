import {
  type FriendId,
  type FriendLatestResponse,
  type FriendLvPostsResponse,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { FRIENDS_LIST_KEY } from '@gruenerator/shared/hooks';
import { useQuery } from '@tanstack/react-query';

/** Liegt unter der Friends-Liste: Kommt ein Briefing an, lädt `useFriendVisit` beides neu. */
const latestKey = (friendId: FriendId) => [...FRIENDS_LIST_KEY, 'latest', friendId] as const;

const PENDING_POLL_MS = 10_000;

/** Die letzte Nachricht, die ein Friend von sich aus schrieb, und der heutige Lauf. */
export function useFriendLatest(friendId: FriendId, enabled: boolean) {
  return useQuery({
    queryKey: latestKey(friendId),
    enabled,
    staleTime: 60_000,
    refetchInterval: (query) => (query.state.data?.today === 'pending' ? PENDING_POLL_MS : false),
    queryFn: async (): Promise<FriendLatestResponse> => {
      const res = await getContractsClient().friends.latest({ params: { friendId } });
      if (res.status !== 200) throw new ApiError(res.status, 'Friend-Nachricht nicht geladen');
      return res.body;
    },
  });
}

/** Von jedem Landesverband der neueste Post. */
export function useFriendLvPosts(enabled: boolean) {
  return useQuery({
    queryKey: [...latestKey('social'), 'lv-posts'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<FriendLvPostsResponse> => {
      const res = await getContractsClient().friends.lvPosts();
      if (res.status !== 200) throw new ApiError(res.status, 'LV-Posts nicht geladen');
      return res.body;
    },
  });
}
