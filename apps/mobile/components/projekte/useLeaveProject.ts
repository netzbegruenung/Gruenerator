import { Alert } from 'react-native';

import { useLeaveGroup } from '../../hooks/useGroups';
import { useNoticeStore } from '../../stores/noticeStore';

/** Fragt nach und verlässt das Projekt. */
export function useLeaveProject() {
  const leave = useLeaveGroup();
  const confirm = (groupId: string, onLeft?: () => void) =>
    Alert.alert(
      'Projekt verlassen',
      'Du verlierst den Zugriff auf alle Inhalte dieses Projekts. Das Projekt selbst, deine eigenen Inhalte und deine Team-Chats im Projekt bleiben bestehen. Ein erneuter Beitritt ist nur über eine neue Einladung möglich.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Verlassen',
          style: 'destructive',
          onPress: () =>
            leave.mutate(groupId, {
              onSuccess: onLeft,
              onError: (error: Error) => useNoticeStore.getState().show('error', error.message),
            }),
        },
      ]
    );
  return { confirm, isPending: leave.isPending };
}
