import { type NotificationDto } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  NOTIFICATIONS_PAGE_SIZE,
  nextNotificationOffset,
  toNotificationPage,
  withNotificationRead,
  withoutNotification,
  withoutNotifications,
  type NotificationPages,
} from './cache.js';

const row = (id: string): NotificationDto => ({
  id,
  user_id: 'u1',
  type: 'daily_briefing',
  title: id,
  body: null,
  metadata: {},
  action_url: null,
  group_key: null,
  is_read: false,
  read_at: null,
  created_at: '2026-12-25T06:00:00.000Z',
});
const fullPage = (prefix: string) =>
  Array.from({ length: NOTIFICATIONS_PAGE_SIZE }, (_, i) => row(`${prefix}${i}`));
const data = (...pages: NotificationDto[][]): NotificationPages => ({
  pages: pages.map(toNotificationPage),
  pageParams: pages.map((_, i) => i * NOTIFICATIONS_PAGE_SIZE),
});
const ids = (d: NotificationPages) => d.pages.map((p) => p.rows.map((n) => n.id));

describe('nextNotificationOffset', () => {
  it('continues after full pages and stops at a short or empty one', () => {
    expect(nextNotificationOffset(data(fullPage('a')).pages)).toBe(NOTIFICATIONS_PAGE_SIZE);
    expect(nextNotificationOffset(data(fullPage('a'), [row('b')]).pages)).toBeNull();
    expect(nextNotificationOffset(data([]).pages)).toBeNull();
  });

  // Counting pages instead of rows would skip as many as were removed.
  it('counts rows, so a removed one does not skip an unseen one', () => {
    const before = data(fullPage('a'), fullPage('b'));
    const offset = 2 * NOTIFICATIONS_PAGE_SIZE - 1;
    expect(nextNotificationOffset(withoutNotification(before, 'a0').pages)).toBe(offset);
    // Also on the last page: it was full when it came, so more may follow.
    expect(nextNotificationOffset(withoutNotification(before, 'b0').pages)).toBe(offset);
  });
});

describe('list patches', () => {
  it('removes one row wherever it sits', () => {
    expect(ids(withoutNotification(data([row('a')], [row('b'), row('c')]), 'b'))).toEqual([
      ['a'],
      ['c'],
    ]);
  });

  it('empties every page', () => {
    const emptied = withoutNotifications(data(fullPage('a'), fullPage('b')));
    expect(ids(emptied)).toEqual([[], []]);
    expect(nextNotificationOffset(emptied.pages)).toBeNull();
  });

  it('drops a read row from the unread list and only marks it in the full one', () => {
    const before = data([row('a'), row('b')]);
    expect(ids(withNotificationRead(before, 'a', 'unread'))).toEqual([['b']]);

    const all = withNotificationRead(before, 'a', 'all').pages[0]!.rows;
    expect(all.map((n) => n.is_read)).toEqual([true, false]);
    expect(all[0]!.read_at).not.toBeNull();
    expect(before.pages[0]!.rows[0]!.is_read).toBe(false);
  });
});
