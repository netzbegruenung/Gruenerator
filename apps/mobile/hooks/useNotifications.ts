import { useUnreadNotificationCount } from '@gruenerator/shared/notifications';
import { useIsFocused } from 'expo-router';

/**
 * The badge count behind every screen header's profile menu. Each pushed or tab
 * screen mounts its own header, so only the focused one polls.
 */
export function useUnreadCount(): number {
  return useUnreadNotificationCount({ poll: useIsFocused() }).data ?? 0;
}
