import { type NotificationDto } from '@gruenerator/contracts';
import { type InfiniteData } from '@tanstack/react-query';

/**
 * Which notifications a list holds: `unread` drops an entry once it is read
 * (web popover and its bell badge), `all` keeps it, marked as read (app menu).
 */
export const NOTIFICATION_LIST_SCOPES = ['unread', 'all'] as const;
export type NotificationListScope = (typeof NOTIFICATION_LIST_SCOPES)[number];

export const NOTIFICATIONS_PAGE_SIZE = 20;

export type NotificationPages = InfiniteData<NotificationDto[], number>;

/** Offset of the next page, or null when the last page was not full. */
export function nextNotificationOffset(pages: NotificationDto[][]): number | null {
  const last = pages.at(-1);
  if (!last || last.length < NOTIFICATIONS_PAGE_SIZE) return null;
  return pages.reduce((sum, page) => sum + page.length, 0);
}

export function withoutNotification(data: NotificationPages, id: string): NotificationPages {
  return { ...data, pages: data.pages.map((page) => page.filter((n) => n.id !== id)) };
}

export function withoutNotifications(data: NotificationPages): NotificationPages {
  return { ...data, pages: data.pages.map(() => []) };
}

export function withNotificationRead(
  data: NotificationPages,
  id: string,
  scope: NotificationListScope
): NotificationPages {
  if (scope === 'unread') return withoutNotification(data, id);
  const read_at = new Date().toISOString();
  return {
    ...data,
    pages: data.pages.map((page) =>
      page.map((n) => (n.id === id ? { ...n, is_read: true, read_at } : n))
    ),
  };
}
