import { type SiteListItem, type SitePostListItem } from '@gruenerator/contracts';

export type BlogTab = 'open' | 'live';

/** „Offen“: drafts and articles with unpublished changes; „Live“: everything published. */
export function articlesOf<P extends Pick<SitePostListItem, 'status' | 'hasUnpublishedChanges'>>(
  posts: readonly P[],
  tab: BlogTab
): P[] {
  return posts.filter((p) =>
    tab === 'live' ? p.status === 'published' : p.status === 'draft' || p.hasUnpublishedChanges
  );
}

export function articleTitle(post: Pick<SitePostListItem, 'title'>): string {
  return post.title.trim() || 'Ohne Titel';
}

/** An article opens as its document in the web view (a wide screen also shows the article panel). */
export function articleRoute(site: SiteListItem, post: Pick<SitePostListItem, 'documentId'>) {
  return {
    pathname: '/(fullscreen)/web-viewer' as const,
    params: {
      path: `/office/${encodeURIComponent(post.documentId)}?bereich=blog`,
      title: site.site_title,
      chrome: 'page',
    },
  };
}
