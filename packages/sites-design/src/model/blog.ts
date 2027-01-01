import {
  getArticleTextLength,
  type SiteBlockOf,
  type PublicSitePost,
  type SiteTermKind,
  type SiteTermRef,
  type SupportedLocale,
} from '@gruenerator/contracts';

/** What every page of a Website knows of its blog: its newest articles, for the posts block. */
export interface SiteBlogData {
  latest: readonly PublicSitePost[];
}

/** The overview, or the archive of one category or tag. */
export interface SiteBlogIndex {
  posts: readonly PublicSitePost[];
  /** 1-based. */
  page: number;
  pageCount: number;
  term: (SiteTermRef & { kind: SiteTermKind }) | null;
}

export interface SiteArticle {
  post: PublicSitePost;
  older: PublicSitePost | null;
  newer: PublicSitePost | null;
}

const ZONES: Record<SupportedLocale, string> = {
  'de-DE': 'Europe/Berlin',
  'de-AT': 'Europe/Vienna',
};

/** „15. Dezember 2026“ in the Website's country. */
export function formatPostDate(iso: string, locale: SupportedLocale): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: ZONES[locale],
  }).format(new Date(iso));
}

/** „Heute“ for an article published today in the Website's time zone, else its date. */
export function formatPostDay(iso: string, locale: SupportedLocale, now: Date): string {
  return formatPostDate(iso, locale) === formatPostDate(now.toISOString(), locale)
    ? 'Heute'
    : formatPostDate(iso, locale);
}

/** Reading time at 200 words a minute, at least one minute. */
export function readingMinutes(post: Pick<PublicSitePost, 'body'>): number {
  // About six characters per German word, spaces included.
  return Math.max(1, Math.round(getArticleTextLength(post.body) / 6 / 200));
}

/** The small line above a card's title: first category and date. */
export function postKicker(post: PublicSitePost, locale: SupportedLocale): string {
  const date = formatPostDate(post.publishedAt, locale);
  const category = post.categories[0]?.name;
  return category ? `${category} · ${date}` : date;
}

/** The articles the block „Neueste Artikel“ shows: its category, newest first, up to its count. */
export function selectBlockPosts(
  block: SiteBlockOf<'posts'>,
  posts: readonly PublicSitePost[]
): PublicSitePost[] {
  return posts
    .filter((post) => !block.category || post.categories.some((c) => c.slug === block.category))
    .slice(0, block.count ?? 3);
}
