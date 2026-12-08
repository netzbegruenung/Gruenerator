import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { describe, expect, it } from 'vitest';

import {
  newSinceLabel,
  newSinceVisit,
  resolveProjectTab,
  summaryPrompt,
  visibleProjectViews,
} from './projectView';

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
        hasContents: true,
        hasBoard: false,
        showMembers: false,
      })
    ).toEqual(['uebersicht', 'chats', 'inhalte']);
  });

  it('team with board: all six in the fixed order', () => {
    expect(
      visibleProjectViews({
        showChats: true,
        showAustausch: true,
        hasContents: true,
        hasBoard: true,
        showMembers: true,
      })
    ).toEqual(['uebersicht', 'chats', 'austausch', 'inhalte', 'aufgaben', 'mitglieder']);
  });
});

describe('resolveProjectTab', () => {
  const visible = ['uebersicht', 'chats', 'austausch'] as const;

  it('?ansicht= wins over start view and post link', () => {
    expect(resolveProjectTab('chats', true, 'austausch', visible, false)).toBe('chats');
  });

  it('a post link opens the Austausch', () => {
    expect(resolveProjectTab(null, true, 'chats', visible, false)).toBe('austausch');
  });

  it('falls back to the start view, then the overview', () => {
    expect(resolveProjectTab(null, false, 'chats', visible, false)).toBe('chats');
    expect(resolveProjectTab(null, false, 'aufgaben', visible, false)).toBe('uebersicht');
    expect(resolveProjectTab('mitglieder', false, null, visible, false)).toBe('uebersicht');
  });

  it('Infos exists only narrow', () => {
    expect(resolveProjectTab('infos', false, null, visible, true)).toBe('infos');
    expect(resolveProjectTab('infos', false, null, visible, false)).toBe('uebersicht');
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
