import { requestFriendVisitNow } from '@gruenerator/chat';
import { type FriendId, type FriendSettingsBody } from '@gruenerator/contracts';
import { useFriendSettings } from '@gruenerator/shared/hooks';
import { Alert } from 'react-native';

/** A friend's settings and how one of them is changed, on both of its pages. */
export function useEditFriendSettings(friendId: FriendId) {
  const { settings, save } = useFriendSettings(friendId, {
    onError: (message) => Alert.alert('Nicht gespeichert', message),
  });
  const set = (patch: FriendSettingsBody) => {
    // Erst nach dem Speichern: der Besuch kennt sonst die neue Einstellung nicht.
    if (friendId === 'assistenz' && (patch.proactive || patch.weekdays))
      void save.mutateAsync(patch).then(requestFriendVisitNow, () => {});
    else save.mutate(patch);
  };
  return { settings, set };
}
