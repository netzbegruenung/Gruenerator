import { type GroupFeedItem } from './feed.js';
import { describe, expect, it } from 'vitest';

import {
  newSinceLabel,
  newSinceVisit,
  resolveProjectView,
  summaryPrompt,
  workplaceItems,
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

describe('resolveProjectView', () => {
  const all = { austausch: true, aufgaben: true };
  const at = (ansicht: string | null, rest: { art?: string; beitrag?: string } = {}) => ({
    ansicht,
    art: rest.art ?? null,
    beitrag: rest.beitrag ?? null,
  });

  it('opens the overview without a parameter and for unknown values', () => {
    expect(resolveProjectView(at(null), all)).toEqual({ view: 'uebersicht', filter: 'alle' });
    expect(resolveProjectView(at('mitglieder'), all).view).toBe('uebersicht');
  });

  it('reads the Workplace filter from the address', () => {
    expect(resolveProjectView(at('workplace', { art: 'medien' }), all)).toEqual({
      view: 'workplace',
      filter: 'medien',
    });
    expect(resolveProjectView(at('workplace', { art: 'x' }), all).filter).toBe('alle');
  });

  it('sends links to the former tabs to their new place', () => {
    const doc = { view: 'workplace', filter: 'dokumente' };
    expect(resolveProjectView(at('office'), all)).toEqual(doc);
    expect(resolveProjectView(at('inhalte'), all)).toEqual(doc);
    expect(resolveProjectView(at('studio'), all)).toEqual({ view: 'workplace', filter: 'medien' });
    expect(resolveProjectView(at('chats'), all).view).toBe('uebersicht');
    expect(resolveProjectView(at('aufgaben'), all).view).toBe('aufgaben');
  });

  it('a post link opens the Austausch, where there is one', () => {
    const link = at(null, { beitrag: 'p1' });
    expect(resolveProjectView(link, all).view).toBe('austausch');
    expect(resolveProjectView(link, { ...all, austausch: false }).view).toBe('uebersicht');
  });

  it('falls back to the overview for a view the project lacks', () => {
    const none = { austausch: false, aufgaben: false };
    expect(resolveProjectView(at('austausch'), none).view).toBe('uebersicht');
    expect(resolveProjectView(at('aufgaben'), none).view).toBe('uebersicht');
  });
});

describe('workplaceItems', () => {
  const at = '2026-12-08T10:00:00Z';
  const items = [
    item('a', 'post', at),
    item('b', 'sheet', at),
    item('c', 'pdf', at),
    item('d', 'video', at),
    item('e', 'sharepic', at),
    { ...item('f', 'sharepic', at), format: 'slide-16-9' } as GroupFeedItem,
    item('g', 'document', at),
    item('h', 'recipe', at),
  ];
  const ids = (list: GroupFeedItem[]) => list.map((i) => i.id).join('');

  it('holds shared creations, not posts, context or recipes', () => {
    expect(ids(workplaceItems(items))).toBe('bcdef');
  });
  it('splits into documents and media, slides count as documents', () => {
    expect(ids(workplaceItems(items, 'dokumente'))).toBe('bcf');
    expect(ids(workplaceItems(items, 'medien'))).toBe('de');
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
