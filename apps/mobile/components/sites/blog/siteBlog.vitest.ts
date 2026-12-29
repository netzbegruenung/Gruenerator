import { type SiteListItem } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { articlesOf, articleRoute } from './siteBlog';

const site = (over: Partial<SiteListItem> = {}): SiteListItem => ({
  id: 's1',
  subdomain: 'anna',
  site_title: 'Anna',
  is_published: true,
  last_published: '2026-12-01T10:00:00.000Z',
  moderation: 'ok',
  updated_at: '2026-12-13T10:00:00.000Z',
  profile_image: null,
  theme: null,
  preview: null,
  role: 'admin',
  group: null,
  is_creator: true,
  ...over,
});

describe('articlesOf', () => {
  const posts = [
    { id: 'a', status: 'draft' as const, hasUnpublishedChanges: false },
    { id: 'b', status: 'published' as const, hasUnpublishedChanges: true },
    { id: 'c', status: 'published' as const, hasUnpublishedChanges: false },
  ];
  it('lists drafts and changed articles as open, everything published as live', () => {
    expect(articlesOf(posts, 'open').map((p) => p.id)).toEqual(['a', 'b']);
    expect(articlesOf(posts, 'live').map((p) => p.id)).toEqual(['b', 'c']);
  });
});

describe('articleRoute', () => {
  it('App: ein Artikel öffnet sein Dokument in der Webansicht', () => {
    expect(articleRoute(site(), { documentId: 'd1' })).toEqual({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: '/office/d1?bereich=blog', title: 'Anna', chrome: 'page' },
    });
  });
});
