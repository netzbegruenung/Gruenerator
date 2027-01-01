import { useNotificationList } from '@gruenerator/shared/notifications';

import { useAuthStore } from '../../../stores/authStore';

/**
 * The single source of truth for unread notifications on web: the popover list
 * AND the bell badge both derive from this one query (shared cache key), so they
 * can never disagree. Mounted always (gated by auth) so the badge stays fresh
 * even while the popover is closed; SSE/mutations invalidate it to reconcile.
 */
export function useNotifications() {
  // Gate on auth: this runs on every route (SidebarAccount), and the endpoint
  // requires auth — without the gate, guests get a 401-retry storm.
  const enabled = useAuthStore((s) => s.isAuthenticated);
  return useNotificationList({ scope: 'unread', enabled, live: true });
}
