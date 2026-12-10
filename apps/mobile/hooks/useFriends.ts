import { type FriendSummary } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';

export const FRIENDS_KEY = ['friends'] as const;

/**
 * The server decides access (FRIENDS_ADMIN_ONLY answers 404), not the app: a
 * client-side admin check would keep shipped binaries blind once Friends opens
 * up. "No access" is cached as `null` data, so the drawer doesn't re-ask on
 * every mount.
 */
export function useFriends() {
  return useQuery({
    queryKey: FRIENDS_KEY,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async (): Promise<FriendSummary[] | null> => {
      const res = await getContractsClient().friends.list();
      if (res.status === 404 || res.status === 403) return null;
      if (res.status !== 200) throw new Error('friends list failed');
      return res.body.friends;
    },
  });
}
