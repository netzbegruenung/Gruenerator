import { type SiteTermKind } from '@gruenerator/contracts';

/** Paths of the blog under a Website; absent from `SiteLinks` while no article is online. */
export interface SiteBlogLinks {
  index: string;
  /** Page `n` of the overview (1 is the overview itself). */
  indexPage: (n: number) => string;
  post: (slug: string) => string;
  term: (kind: SiteTermKind, slug: string) => string;
  feed: string;
}

export interface SiteLinks {
  home: string;
  impressum: string;
  datenschutz: string;
  /** Path of a further page by its slug. */
  page: (slug: string) => string;
  /** The blog, or null while the Website has no published article. */
  blog: SiteBlogLinks | null;
  report: string | null;
}

/** The archive word of a term kind in its path (`/blog/kategorie/<slug>`). */
export const TERM_PATH_SEGMENTS: Record<SiteTermKind, string> = {
  category: 'kategorie',
  tag: 'schlagwort',
};

const pageQuery = (n: number): string => (n > 1 ? `?seite=${n}` : '');

/** `atRoot`: the Website owns the whole host (an own domain), so its pages sit at `/`. */
export function sitePaths(
  handle: string,
  atRoot = false
): Omit<SiteLinks, 'report' | 'blog'> & {
  blogPaths: SiteBlogLinks;
  sitemap: string;
  /** The Chatbot's page, and where its questions are posted. */
  chat: string;
} {
  const base = atRoot ? '' : `/${encodeURIComponent(handle)}`;
  const blog = `${base}/blog`;
  return {
    home: base || '/',
    impressum: `${base}/impressum`,
    datenschutz: `${base}/datenschutz`,
    page: (slug) => `${base}/${encodeURIComponent(slug)}`,
    sitemap: `${base}/sitemap.xml`,
    chat: `${base}/chat`,
    blogPaths: {
      index: blog,
      indexPage: (n) => `${blog}${pageQuery(n)}`,
      post: (slug) => `${blog}/${encodeURIComponent(slug)}`,
      term: (kind, slug) => `${blog}/${TERM_PATH_SEGMENTS[kind]}/${encodeURIComponent(slug)}`,
      feed: `${blog}/feed.xml`,
    },
  };
}
