import { type GroupFeedItem } from './feed.js';
import { describe, expect, it } from 'vitest';

import {
  newCountsByTab,
  newSinceLabel,
  newSinceVisit,
  resolveProjectTab,
  summaryPrompt,
  tabOfItem,
  visibleProjectViews,
} from './projectView.js';

const item = (
  id: string,
  kind: GroupFeedItem['kind'],
  sharedAt: string,
  sharedById = 'u2'
): GroupFeedItem =>
  ({
    key: `x:${id}`,
    id,
    contentType: 'documents',
    kind,
    title: `Titel ${id}`,
    excerpt: null,
    thumbnailUrl: null,
    slug: null,
    sharedByName: 'Lea Müller',
    sharedById,
    sharedAt,
    share: null,
    projectWrite: null,
    post:
      kind === 'post'
        ? {
            body: 'Hallo @[Jonas](user:00000000-0000-4000-8000-000000000003), bitte lesen.',
            files: [],
          }
        : null,
  }) as GroupFeedItem;

describe('visibleProjectViews', () => {
  it('personal project: overview, chats, contents only', () => {
    expect(
      visibleProjectViews({
        showChats: true,
        showAustausch: false,
        hasOffice: true,
        hasStudio: true,
        hasBoard: false,
      })
    ).toEqual(['uebersicht', 'chats', 'office', 'studio']);
  });

  it('team with board: all tabs in the fixed order', () => {
    expect(
      visibleProjectViews({
        showChats: true,
        showAustausch: true,
        hasOffice: true,
        hasStudio: true,
        hasBoard: true,
      })
    ).toEqual(['uebersicht', 'chats', 'austausch', 'office', 'studio', 'aufgaben']);
  });
});

describe('resolveProjectTab', () => {
  const visible = ['uebersicht', 'chats', 'austausch'] as const;

  it('?ansicht= wins over start view and post link', () => {
    expect(resolveProjectTab('chats', true, 'austausch', visible)).toBe('chats');
  });

  it('a post link opens the Austausch', () => {
    expect(resolveProjectTab(null, true, 'chats', visible)).toBe('austausch');
  });

  it('the retired Kontext tab opens the Office, as link or as stored start view', () => {
    const withOffice = ['uebersicht', 'office', 'studio'] as const;
    expect(resolveProjectTab('inhalte', false, null, withOffice)).toBe('office');
    expect(resolveProjectTab(null, false, 'inhalte', withOffice)).toBe('office');
    expect(resolveProjectTab('inhalte', false, 'inhalte', visible)).toBe('uebersicht');
  });

  it('falls back to the start view, then the overview', () => {
    expect(resolveProjectTab(null, false, 'chats', visible)).toBe('chats');
    expect(resolveProjectTab(null, false, 'aufgaben', visible)).toBe('uebersicht');
    expect(resolveProjectTab('mitglieder', false, null, visible)).toBe('uebersicht');
  });
});

describe('tabOfItem', () => {
  const at = '2026-12-08T10:00:00Z';
  it('sends posts to the Austausch and creations to their tab', () => {
    expect(tabOfItem(item('a', 'post', at))).toBe('austausch');
    expect(tabOfItem(item('b', 'sheet', at))).toBe('office');
    expect(tabOfItem(item('c', 'pdf', at))).toBe('office');
    expect(tabOfItem(item('d', 'video', at))).toBe('studio');
    expect(tabOfItem(item('e', 'sharepic', at))).toBe('studio');
    expect(tabOfItem({ ...item('f', 'sharepic', at), format: 'slide-16-9' })).toBe('office');
  });

  it('has no tab for context and recipes', () => {
    expect(tabOfItem(item('g', 'document', at))).toBeNull();
    expect(tabOfItem(item('h', 'recipe', at))).toBeNull();
  });
});

describe('newSinceVisit', () => {
  const items = [
    item('a', 'post', '2026-12-08T09:00:00Z'),
    item('b', 'doc', '2026-12-08T10:00:00Z'),
    item('c', 'doc', '2026-12-06T10:00:00Z'),
    item('d', 'post', '2026-12-08T11:00:00Z', 'me'),
  ];

  it('first visit: nothing is new', () => {
    expect(newSinceVisit(items, null, 'me').latest).toEqual([]);
  });

  it('counts what others shared after the last visit, newest first', () => {
    const news = newSinceVisit(items, '2026-12-07T18:40:00Z', 'me');
    expect(news.latest.map((i) => i.id)).toEqual(['b', 'a']);
    expect(news.posts.map((i) => i.id)).toEqual(['a']);
    expect(news.contents.map((i) => i.id)).toEqual(['b']);
  });
});

describe('newSinceLabel', () => {
  const now = new Date('2026-12-09T12:00:00');
  it('reads like the mockup', () => {
    expect(newSinceLabel('2026-12-09T08:00:00', now)).toBe('Neu seit heute');
    expect(newSinceLabel('2026-12-08T08:00:00', now)).toBe('Neu seit gestern');
    expect(newSinceLabel('2026-12-07T18:40:00', now)).toBe('Neu seit Montag');
    expect(newSinceLabel('2026-11-20T18:40:00', now)).toBe('Neu seit 20. Nov.');
  });
});

describe('summaryPrompt', () => {
  it('carries the new entries with plain mentions', () => {
    const text = summaryPrompt('OV Musterstadt', 'Neu seit Montag', [
      item('a', 'post', '2026-12-08T09:00:00Z'),
      item('b', 'doc', '2026-12-08T10:00:00Z'),
    ]);
    expect(text).toContain('Neu seit Montag im Projekt „OV Musterstadt“');
    expect(text).toContain('Lea Müller schreibt: Hallo @Jonas, bitte lesen.');
    expect(text).toContain('Lea Müller hat „Titel b“ geteilt');
  });
});

describe('newCountsByTab', () => {
  const at = '2026-12-08T10:00:00Z';
  const news = newSinceVisit(
    [item('a', 'post', at), item('b', 'post', at), item('c', 'doc', at), item('d', 'sharepic', at)],
    '2026-12-07T00:00:00Z',
    'me'
  );

  it('counts posts for austausch and contents by their tab', () => {
    expect(newCountsByTab(news, new Set())).toEqual({ austausch: 2, office: 1, studio: 1 });
  });

  it('a visited tab counts 0', () => {
    expect(newCountsByTab(news, new Set(['office'])).office).toBe(0);
  });
});
