import { describe, expect, it } from 'vitest';

import { groupByCategory, groupNotifications } from './notificationGrouping';

import type { Notification } from '../types';

const n = (
  id: string,
  type: Notification['type'],
  group_key: string | null = null
): Notification => ({
  id,
  user_id: 'u',
  type,
  title: id,
  body: null,
  metadata: {},
  action_url: null,
  group_key,
  is_read: false,
  read_at: null,
  created_at: '2026-12-08T08:00:00.000Z',
});

describe('"Braucht dich" section', () => {
  it('puts a paused friend above everything that is only for information', () => {
    const sections = groupByCategory(
      groupNotifications([
        n('doc', 'document_shared'),
        n('msg', 'friend_message', 'friend-social-2026-12-08'),
        n('pause', 'friend_attention', 'friend-social-paused'),
      ])
    );
    expect(sections[0]).toMatchObject({ category: 'attention', label: 'Braucht dich' });
    expect(sections[0]?.entries).toHaveLength(1);
    expect(sections.map((s) => s.category)).toContain('system');
  });
});
