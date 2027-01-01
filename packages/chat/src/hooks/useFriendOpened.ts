/**
 * „Geöffnet“: Steht der Chat eines Friends mit Ungelesenem auf dem Bildschirm,
 * erfährt es der Server — je Friend und Ungelesen-Stand einmal. Was „sichtbar“
 * heißt, entscheidet die Plattform (Web: Tab, App: `AppState` und Fokus).
 */
import { getContractsClient } from '@gruenerator/shared/api';
import { FRIENDS_LIST_KEY, useFriends } from '@gruenerator/shared/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import type { FriendId } from '@gruenerator/contracts';

export function useFriendOpened(friendId: FriendId | null, visible: boolean): void {
  const queryClient = useQueryClient();
  const summary = useFriends().data?.find((f) => f.id === friendId);
  const unreadState = summary?.unread ? `${summary.id}:${summary.lastMessageAt}` : null;
  const reported = useRef(new Set<string>());

  // Die Liste kann alt sein, wenn die Nachricht kam, während niemand hinsah
  // (die App hat keinen Live-Kanal).
  useEffect(() => {
    if (friendId && visible) void queryClient.refetchQueries({ queryKey: FRIENDS_LIST_KEY });
  }, [friendId, visible, queryClient]);

  useEffect(() => {
    if (!friendId || !visible || !unreadState || reported.current.has(unreadState)) return;
    reported.current.add(unreadState);
    // 404 und Netzfehler bleiben still; das nächste Sichtbarwerden versucht es wieder.
    const retryLater = () => void reported.current.delete(unreadState);
    getContractsClient()
      .friends.opened({ params: { friendId } })
      .then((res) => {
        if (res.status !== 200) return retryLater();
        void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      })
      .catch(retryLater);
  }, [friendId, visible, unreadState, queryClient]);
}
