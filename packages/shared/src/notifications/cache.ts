import { type NotificationDto } from '@gruenerator/contracts';
import { type InfiniteData } from '@tanstack/react-query';

/**
 * Which notifications a list holds: `unread` drops an entry once it is read
 * (web popover and its bell badge), `all` keeps it, marked as read (app menu).
 */
export const NOTIFICATION_LIST_SCOPES = ['unread', 'all'] as const;
export type NotificationListScope = (typeof NOTIFICATION_LIST_SCOPES)[number];

export const NOTIFICATIONS_PAGE_SIZE = 20;

/**
 * `hasMore` is what the server answered. It cannot be read off `rows` later:
 * removing one from a full page would make it look like the last one.
 */
export interface NotificationPage {
  rows: NotificationDto[];
  hasMore: boolean;
}

export type NotificationPages = InfiniteData<NotificationPage, number>;

export function toNotificationPage(rows: NotificationDto[]): NotificationPage {
  return { rows, hasMore: rows.length === NOTIFICATIONS_PAGE_SIZE };
}

/** Offset of the next page, or null when there is none. */
export function nextNotificationOffset(pages: NotificationPage[]): number | null {
  if (!pages.at(-1)?.hasMore) return null;
  return pages.reduce((sum, page) => sum + page.rows.length, 0);
}

export function withoutNotification(data: NotificationPages, id: string): NotificationPages {
  return {
    ...data,
    pages: data.pages.map((page) => ({ ...page, rows: page.rows.filter((n) => n.id !== id) })),
  };
}

export function withoutNotifications(data: NotificationPages): NotificationPages {
  return { ...data, pages: data.pages.map(() => ({ rows: [], hasMore: false })) };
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
    pages: data.pages.map((page) => ({
      ...page,
      rows: page.rows.map((n) => (n.id === id ? { ...n, is_read: true, read_at } : n)),
    })),
  };
}
