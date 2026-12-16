import {
  siteBlogErrorSchema,
  type SiteListItem,
  type SitePostListItem,
  type SiteStatus,
} from '@gruenerator/contracts';

import { siteLiveUrl } from '../siteCards';
import { type PublishOutcome } from '../siteDetail';

/** The web editor of a site's blog, or of one article, opened in the web viewer. */
export function blogEditorPath(subdomain: string, postId?: string): string {
  const blog = `/sites/${encodeURIComponent(subdomain)}/blog`;
  return postId ? `${blog}/${encodeURIComponent(postId)}` : blog;
}

/** The public address of an article: only while it and its website are online. */
export function articleLiveUrl(
  site: SiteListItem,
  post: Pick<SitePostListItem, 'status' | 'slug'>,
  publicOrigin: string | null
): string | null {
  const live = siteLiveUrl(site, publicOrigin);
  if (!live || post.status !== 'published') return null;
  return `${live}/blog/${encodeURIComponent(post.slug)}`;
}

/** An article's state in the colours of a website's: online or draft. */
export function articleStatus(post: Pick<SitePostListItem, 'status'>): SiteStatus {
  return post.status === 'published' ? 'published' : 'draft';
}

/** „Veröffentlicht am 3. Dez.“, „Änderungen nicht veröffentlicht“ or „Entwurf“. */
export function articleStatusLabel(
  post: Pick<SitePostListItem, 'status' | 'publishedAt' | 'hasUnpublishedChanges'>
): string {
  if (post.status !== 'published') return 'Entwurf';
  if (post.hasUnpublishedChanges) return 'Änderungen nicht veröffentlicht';
  const since = post.publishedAt ? new Date(post.publishedAt) : null;
  if (!since || Number.isNaN(since.getTime())) return 'Veröffentlicht';
  return `Veröffentlicht am ${since.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`;
}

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

/**
 * The answer of `POST /api/sites/:id/posts/:postId/publish`, in the shape of a website's: a
 * refused publish lists what is missing, a changed article asks to reload.
 */
export function articlePublishOutcome(res: { status: number; body: unknown }): PublishOutcome {
  if (res.status === 200) return { kind: 'ok' };
  const parsed = siteBlogErrorSchema.safeParse(res.body);
  if (res.status === 422 && parsed.success) {
    const issues = parsed.data.issues ?? [];
    const messages = issues.map((issue) => issue.message);
    return {
      kind: 'not_ready',
      messages: messages.length > 0 ? messages : [parsed.data.error],
      fields: issues.map((issue) => issue.field),
    };
  }
  if (res.status === 409) {
    return {
      kind: 'unavailable',
      message: 'Der Artikel wurde gerade woanders geändert. Bitte versuche es noch einmal.',
    };
  }
  if (parsed.success && res.status === 403)
    return { kind: 'unavailable', message: parsed.data.error };
  return { kind: 'failed' };
}
