/**
 * Die Friends, die der Server dieser Person zeigt, für Web und App. Über den
 * Zugang entscheidet allein der Server: kein Zugang ist eine leere Liste, ein
 * Ausfall bleibt ein Fehler.
 */
import { type FriendSummary } from '@gruenerator/contracts';
import { useQuery } from '@tanstack/react-query';

import { FRIENDS } from '../agents/friends.js';
import { ApiError, getContractsClient } from '../api/index.js';

import { FRIENDS_LIST_KEY } from './useFriendSettings.js';

export function useFriends() {
  return useQuery({
    queryKey: FRIENDS_LIST_KEY,
    staleTime: 60_000,
    queryFn: async (): Promise<FriendSummary[]> => {
      const res = await getContractsClient().friends.list({
        // Nur was dieser Client zeichnen kann, nennt ihm der Server.
        query: { known: FRIENDS.map((f) => f.id).join(',') },
      });
      if (res.status === 404 || res.status === 403) return [];
      if (res.status !== 200) throw new ApiError(res.status, 'Friends nicht geladen');
      return res.body.friends;
    },
  });
}
