import { type SiteListItem } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  articleLiveUrl,
  articlePublishOutcome,
  articleStatusLabel,
  blogEditorPath,
} from './siteBlog';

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

describe('blogEditorPath', () => {
  it('opens the blog or one article in the web editor', () => {
    expect(blogEditorPath('anna')).toBe('/sites/anna/blog');
    expect(blogEditorPath('anna', 'p1')).toBe('/sites/anna/blog/p1');
  });
});

describe('articleLiveUrl', () => {
  const post = { status: 'published' as const, slug: 'radweg' };

  it('points to the article while it and the website are online', () => {
    expect(articleLiveUrl(site(), post, 'https://grsites.de')).toBe(
      'https://grsites.de/anna/blog/radweg'
    );
  });

  it('has no address for a draft or an offline website', () => {
    expect(articleLiveUrl(site(), { ...post, status: 'draft' }, 'https://grsites.de')).toBeNull();
    expect(articleLiveUrl(site({ is_published: false }), post, 'https://grsites.de')).toBeNull();
  });
});

describe('articleStatusLabel', () => {
  it('names drafts, pending changes and the publishing day', () => {
    const base = { publishedAt: '2026-12-03T10:00:00.000Z', hasUnpublishedChanges: false };
    expect(articleStatusLabel({ ...base, status: 'draft' })).toBe('Entwurf');
    expect(articleStatusLabel({ ...base, status: 'published', hasUnpublishedChanges: true })).toBe(
      'Änderungen nicht veröffentlicht'
    );
    expect(articleStatusLabel({ ...base, status: 'published' })).toMatch(/^Veröffentlicht am 3\./);
  });
});

describe('articlePublishOutcome', () => {
  it('lists what a refused publish misses', () => {
    const body = { error: 'x', issues: [{ field: 'title', message: 'Der Titel fehlt.' }] };
    expect(articlePublishOutcome({ status: 422, body })).toEqual({
      kind: 'not_ready',
      messages: ['Der Titel fehlt.'],
    });
  });

  it('asks to try again when the article changed meanwhile', () => {
    const outcome = articlePublishOutcome({ status: 409, body: { error: 'x' } });
    expect(outcome.kind).toBe('unavailable');
  });

  it('passes success through', () => {
    expect(articlePublishOutcome({ status: 200, body: {} })).toEqual({ kind: 'ok' });
  });
});
