import { buildSitePreviewSnapshot, siteDraftToSnapshotSource } from '@gruenerator/contracts';
import { type PublicSitePost, type SiteFormat } from '@gruenerator/contracts';
import { type SiteFormatData } from '@gruenerator/sites-design';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ data: [] as unknown[] }));

vi.mock('@gruenerator/sites-design', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  SiteBody: ({ formatData }: { formatData: unknown }) => {
    seen.data.push(formatData);
    return null;
  },
}));
vi.mock('@gruenerator/shared/media-library/ui/unsplashCredits', () => ({
  useUnsplashCredits: () => new Map(),
}));

import { BASE_DRAFT } from '../draft/testDoc';

import { SitePreviewFrame } from './SitePreviewFrame';

const post = (slug: string, day: number) =>
  ({ slug, publishedAt: `2026-12-0${day}T10:00:00Z` }) as PublicSitePost;
const POSTS = [post('a', 1), post('d', 4), post('b', 2), post('c', 3)];

function articles(format: SiteFormat, posts: PublicSitePost[] = POSTS) {
  const snapshot = buildSitePreviewSnapshot(
    siteDraftToSnapshotSource({ ...BASE_DRAFT, format }, null),
    'de-DE'
  );
  seen.data = [];
  const { container, unmount } = render(
    <SitePreviewFrame snapshot={snapshot} handle="anna" title="Vorschau" latestPosts={posts} />
  );
  fireEvent.load(container.querySelector('iframe')!);
  const data = seen.data.at(-1) as SiteFormatData;
  unmount();
  return data.articles;
}

describe('SitePreviewFrame articles', () => {
  it('hands a live link page its three newest articles', () => {
    const shown = articles({ kind: 'links', design: 'klar' });
    expect(shown?.posts.map((entry) => entry.slug)).toEqual(['d', 'c', 'b']);
    expect(shown?.indexHref).toBe('/anna/blog');
    expect(shown?.postHref('d')).toBe('/anna/blog/d');
  });

  it.each<SiteFormat>([
    { kind: 'links', design: 'kacheln' },
    { kind: 'links', design: 'klar', live: false },
    { kind: 'card', design: 'karte' },
  ])('keeps fixed links for %o', (format) => {
    expect(articles(format)).toBeNull();
  });

  it('keeps fixed links while there is no article', () => {
    expect(articles({ kind: 'links', design: 'plakat' }, [])).toBeNull();
  });
});
