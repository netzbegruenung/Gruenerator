import { beforeEach, describe, expect, it } from 'vitest';

import { contentTabId, useDesktopTabsStore } from './desktopTabsStore';

const store = () => useDesktopTabsStore.getState();
const push = (path: string, suffix = '') => store().visit(path, suffix, false);
const redirect = (path: string) => store().visit(path, '', true);
const ids = () => store().tabs.map((tab) => tab.id);

beforeEach(() => store().reset());

describe('contentTabId', () => {
  it('gives documents, boards, designs and websites a tab', () => {
    expect(contentTabId('/office/abc')).toBe('/office/abc');
    expect(contentTabId('/boards/plan-x1')).toBe('/boards/plan-x1');
    expect(contentTabId('/studio/canvas/c1')).toBe('/studio/canvas/c1');
    // The blog belongs to its website.
    expect(contentTabId('/sites/anna/blog/7')).toBe('/sites/anna');
    expect(contentTabId('/sites/editha')).toBe('/sites/editha');
  });

  it('leaves everything else in the Start tab', () => {
    for (const path of [
      '/workplace',
      '/office',
      '/chat/abc',
      '/boards/public/abc',
      '/sites',
      '/sites/erstellen',
      '/sites/chatbots/bot',
      '/studio/video',
      '/studio/videoeditor/abc',
    ]) {
      expect(contentTabId(path)).toBeNull();
    }
  });
});

describe('desktopTabsStore', () => {
  it('opens a content once and finds its tab again', () => {
    push('/office/a');
    push('/workplace');
    push('/boards/b');
    push('/office/a', '?x=1');
    expect(ids()).toEqual(['/office/a', '/boards/b']);
    expect(store().activeTabId).toBe('/office/a');
    expect(store().tabs[0]?.route).toBe('/office/a?x=1');
  });

  it('remembers where the Start tab was left', () => {
    push('/projekte', '?neu=1');
    push('/office/a');
    expect(store().closeTab('/office/a')).toBe('/projekte?neu=1');
    expect(store().activeTabId).toBeNull();
    expect(ids()).toEqual([]);
  });

  it('goes back to the tab used before, not to the neighbour', () => {
    push('/office/a');
    push('/office/b');
    push('/office/c');
    push('/office/a');
    push('/office/c');
    expect(store().closeTab('/office/c')).toBe('/office/a');
    // Closing a tab in the background moves nowhere.
    expect(store().closeTab('/office/b')).toBeNull();
    expect(store().activeTabId).toBe('/office/a');
  });

  it('does not keep a creating page or an old link as the Start route', () => {
    push('/workplace');
    push('/studio/sharepic/neu');
    redirect('/studio/canvas/c1');
    expect(store().startRoute).toBe('/workplace');
    push('/docs/alt');
    redirect('/office/alt');
    expect(store().startRoute).toBe('/workplace');
    expect(ids()).toEqual(['/studio/canvas/c1', '/office/alt']);
  });

  it('follows a renamed address in place and drops a tab that redirects away', () => {
    push('/sites/anna');
    store().setTabTitle('/sites/anna', 'Anna');
    redirect('/sites/anna-neu');
    expect(store().tabs).toEqual([
      { id: '/sites/anna-neu', title: 'Anna', route: '/sites/anna-neu' },
    ]);
    redirect('/workplace');
    expect(ids()).toEqual([]);
    expect(store().activeTabId).toBeNull();
  });
});
