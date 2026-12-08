import { resolveProjectTab, type GroupFeedItem } from '@gruenerator/shared/groups';
import { describe, expect, it } from 'vitest';

import { appProjectViews } from './projectTabs';

const item = (kind: string, format?: string) => ({ kind, format }) as unknown as GroupFeedItem;
const team = { is_system: false, archived_at: null, austausch_enabled: true };

describe('appProjectViews', () => {
  it('shows only the overview for a personal project with chats only', () => {
    expect(
      appProjectViews({
        group: team,
        hasOthers: false,
        showChatsTab: false,
        items: [item('chat')],
      })
    ).toEqual(['uebersicht']);
  });

  it('shows every tab for a team project with docs and sharepics', () => {
    expect(
      appProjectViews({
        group: team,
        hasOthers: true,
        showChatsTab: true,
        items: [item('doc'), item('sharepic')],
      })
    ).toEqual(['uebersicht', 'chats', 'austausch', 'office', 'studio']);
  });

  it('hides the chats tab in a system project or when archived', () => {
    const base = { hasOthers: true, showChatsTab: true, items: [] };
    expect(appProjectViews({ ...base, group: { ...team, is_system: true } })).not.toContain(
      'chats'
    );
    expect(
      appProjectViews({ ...base, group: { ...team, archived_at: '2026-12-01T00:00:00Z' } })
    ).not.toContain('chats');
  });

  it('drops austausch when switched off and empty, keeps it while posts exist', () => {
    const group = { ...team, austausch_enabled: false };
    expect(appProjectViews({ group, hasOthers: true, showChatsTab: false, items: [] })).toEqual([
      'uebersicht',
    ]);
    expect(
      appProjectViews({ group, hasOthers: true, showChatsTab: false, items: [item('post')] })
    ).toContain('austausch');
  });
});

describe('start view fallback', () => {
  const views = appProjectViews({
    group: team,
    hasOthers: true,
    showChatsTab: true,
    items: [item('doc')],
  });

  it('opens the overview for the tabs the app does not have', () => {
    expect(resolveProjectTab(null, false, 'aufgaben', views)).toBe('uebersicht');
    expect(resolveProjectTab(null, false, 'widgets', views)).toBe('uebersicht');
  });

  it('maps the former kontext view to office', () => {
    expect(resolveProjectTab(null, false, 'inhalte', views)).toBe('office');
  });

  it('opens austausch for a post link', () => {
    expect(resolveProjectTab(null, true, null, views)).toBe('austausch');
  });
});
