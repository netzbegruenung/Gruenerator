/**
 * The two XML documents of a Website: its blog feed (RSS 2.0, full text) and its sitemap. Both
 * get absolute URLs only; the caller passes the origin the page itself would render with.
 */
import { type PublicSitePost, type SupportedLocale } from '@gruenerator/contracts';
import { renderArticleToHTMLString } from '@gruenerator/contracts/sites-richtext';

const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const escapeXml = (text: string): string => text.replace(/[&<>"']/g, (c) => XML_ESCAPES[c]!);

/** `]]>` would end the section early; split it across two sections. */
const cdata = (text: string): string => `<![CDATA[${text.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;

export interface BlogFeed {
  title: string;
  /** Absolute URL of the blog overview. */
  link: string;
  /** Absolute URL of the feed itself. */
  self: string;
  locale: SupportedLocale;
  origin: string;
  posts: readonly PublicSitePost[];
  /** Absolute URL of an article. */
  postUrl: (slug: string) => string;
}

export function renderBlogFeed(feed: BlogFeed): string {
  const items = feed.posts.map((post) => {
    const url = feed.postUrl(post.slug);
    const categories = [...post.categories, ...post.tags]
      .map((term) => `<category>${escapeXml(term.name)}</category>`)
      .join('');
    return [
      '<item>',
      `<title>${escapeXml(post.title)}</title>`,
      `<link>${escapeXml(url)}</link>`,
      `<guid isPermaLink="true">${escapeXml(url)}</guid>`,
      `<pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>`,
      post.excerpt ? `<description>${escapeXml(post.excerpt)}</description>` : '',
      `<content:encoded>${cdata(renderArticleToHTMLString(post.body, feed.origin))}</content:encoded>`,
      categories,
      '</item>',
    ].join('');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    '<channel>',
    `<title>${escapeXml(feed.title)}</title>`,
    `<link>${escapeXml(feed.link)}</link>`,
    `<description>${escapeXml(feed.title)}</description>`,
    `<language>${feed.locale.toLowerCase()}</language>`,
    `<atom:link href="${escapeXml(feed.self)}" rel="self" type="application/rss+xml"/>`,
    ...items,
    '</channel>',
    '</rss>',
  ].join('\n');
}

export interface SitemapEntry {
  /** Absolute URL. */
  loc: string;
  /** ISO time of the last change, when known. */
  lastmod?: string;
}

export function renderSitemap(entries: readonly SitemapEntry[]): string {
  const urls = entries.map(
    (entry) =>
      `<url><loc>${escapeXml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ''}</url>`
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
  ].join('\n');
}
