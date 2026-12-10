import { describe, expect, it, vi } from 'vitest';

import {
  markGroupSeen,
  PROJECT_ACTIVITY_NOTIFICATION_TYPES,
  setGroupViewPrefs,
} from './projectMemberView.js';

function pg(row: unknown) {
  return {
    queryOne: vi.fn().mockResolvedValue(row),
    exec: vi.fn().mockResolvedValue({ changes: 1 }),
  };
}

describe('markGroupSeen', () => {
  it('returns null and touches no notifications for a non-member', async () => {
    const postgres = pg(null);
    expect(await markGroupSeen('g1', 'u1', postgres as never)).toBeNull();
    expect(postgres.exec).not.toHaveBeenCalled();
  });

  it('stamps last_seen_at and reads project notifications except mentions', async () => {
    const postgres = pg({ last_seen_at: new Date('2026-12-09T10:00:00Z') });
    const result = await markGroupSeen('g1', 'u1', postgres as never);
    expect(result).toEqual({ last_seen_at: '2026-12-09T10:00:00.000Z' });
    const [sql, params] = postgres.exec.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('is_read = TRUE');
    expect(sql).toContain("group_key = $2 OR metadata->>'groupId' = $3");
    expect(sql).toContain('type = ANY($4::text[])');
    expect(params).toEqual(['u1', 'group:g1', 'g1', [...PROJECT_ACTIVITY_NOTIFICATION_TYPES]]);
    // Admin work and personal mentions stay unread when the project is opened.
    for (const kept of [
      'group_join_requested',
      'group_content_reported',
      'group_user_mentioned',
      'group_mention_all',
    ]) {
      expect(PROJECT_ACTIVITY_NOTIFICATION_TYPES).not.toContain(kept);
    }
  });
});

describe('setGroupViewPrefs', () => {
  it('returns null for a non-member', async () => {
    expect(await setGroupViewPrefs('g1', 'u1', {}, pg(null) as never)).toBeNull();
  });

  it('dedupes cards and writes only the given fields', async () => {
    const postgres = pg({ hidden_sidebar_cards: ['links'], start_view: null });
    const result = await setGroupViewPrefs(
      'g1',
      'u1',
      { hiddenSidebarCards: ['links', 'links'] },
      postgres as never
    );
    expect(result).toEqual({
      hidden_sidebar_cards: ['links'],
      widget_order: [],
      start_view: null,
      show_chats_tab: false,
      main_widgets: [],
    });
    const [sql, params] = postgres.queryOne.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('hidden_sidebar_cards = $3::text[]');
    expect(sql).not.toContain('start_view = $');
    expect(params).toEqual(['g1', 'u1', ['links']]);
  });

  it('writes the widget order without touching the hidden cards', async () => {
    const postgres = pg({
      hidden_sidebar_cards: [],
      widget_order: ['cloud', 'anweisungen'],
      start_view: null,
    });
    const result = await setGroupViewPrefs(
      'g1',
      'u1',
      { widgetOrder: ['cloud', 'anweisungen', 'cloud'] },
      postgres as never
    );
    expect(result?.widget_order).toEqual(['cloud', 'anweisungen']);
    const [sql, params] = postgres.queryOne.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('widget_order = $3::text[]');
    expect(sql).not.toContain('hidden_sidebar_cards = $');
    expect(params).toEqual(['g1', 'u1', ['cloud', 'anweisungen']]);
  });

  it('resets the start view with null', async () => {
    const postgres = pg({ hidden_sidebar_cards: [], start_view: null });
    await setGroupViewPrefs('g1', 'u1', { startView: null }, postgres as never);
    const [sql, params] = postgres.queryOne.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('start_view = $3');
    expect(params).toEqual(['g1', 'u1', null]);
  });

  it('writes the chats tab switch', async () => {
    const postgres = pg({ hidden_sidebar_cards: [], show_chats_tab: true });
    const result = await setGroupViewPrefs('g1', 'u1', { showChatsTab: true }, postgres as never);
    const [sql, params] = postgres.queryOne.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('show_chats_tab = $3');
    expect(params).toEqual(['g1', 'u1', true]);
    expect(result?.show_chats_tab).toBe(true);
  });

  it('writes the main column widgets without duplicates', async () => {
    const postgres = pg({ hidden_sidebar_cards: [], main_widgets: ['aktivitaet', 'chats'] });
    const result = await setGroupViewPrefs(
      'g1',
      'u1',
      { mainWidgets: ['aktivitaet', 'chats', 'aktivitaet'] },
      postgres as never
    );
    const [sql, params] = postgres.queryOne.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('main_widgets = $3::text[]');
    expect(params).toEqual(['g1', 'u1', ['aktivitaet', 'chats']]);
    expect(result?.main_widgets).toEqual(['aktivitaet', 'chats']);
  });
});
