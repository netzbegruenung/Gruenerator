import * as Haptics from 'expo-haptics';

import { useNoticeStore } from '../../stores/noticeStore';

/**
 * A finished step the person should see and feel: publishing, taking offline, a saved address,
 * a deletion. The toast also announces itself to screen readers.
 */
export function confirmDone(message: string, description?: string) {
  useNoticeStore.getState().show('success', message, description);
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}
