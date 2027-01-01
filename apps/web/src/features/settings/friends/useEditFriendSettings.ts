import { requestFriendVisitNow } from '@gruenerator/chat';
import { type FriendId, type FriendSettingsBody } from '@gruenerator/contracts';
import { useFriendSettings } from '@gruenerator/shared/hooks';
import { toast } from '@gruenerator/ui';

/** Die Einstellungen eines Friends im Web: Fehler melden, und Groala gleich nachsehen lassen. */
export function useEditFriendSettings(friendId: FriendId) {
  const friend = useFriendSettings(friendId, { onError: (message) => toast.error(message) });
  const set = (patch: FriendSettingsBody) => {
    // Erst nach dem Speichern: der Besuch kennt sonst die neue Einstellung nicht.
    if (friendId === 'assistenz' && (patch.proactive || patch.weekdays))
      void friend.save.mutateAsync(patch).then(requestFriendVisitNow, () => {});
    else friend.save.mutate(patch);
  };
  return { ...friend, set };
}
