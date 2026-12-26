import { type PublishedSiteSnapshot } from '@gruenerator/contracts';

import { type SiteArticle, type SiteBlogIndex } from './blog.js';
import { siteCopy } from './copy.js';
import { sitePageOf } from './pages.js';

/** `easy`: the text in Leichter Sprache. `blog`: a page of the blog, which one `SiteBlogView` says. */
export type SiteDocumentKind =
  'home' | 'page' | 'impressum' | 'datenschutz' | 'blog' | 'chat' | 'easy';

/** The blog page a document shows, when it shows one. */
export type SiteBlogView =
  { kind: 'index'; index: SiteBlogIndex } | { kind: 'article'; article: SiteArticle };

const DESCRIPTION_MAX = 160;
const DESCRIPTION_CUT = 157;

function describe(tagline: string): string {
  if (tagline.length <= DESCRIPTION_MAX) return tagline;
  const head = tagline.slice(0, DESCRIPTION_CUT);
  const space = head.lastIndexOf(' ');
  return `${(space > 0 ? head.slice(0, space) : head).trimEnd()}…`;
}

export function siteMeta(
  snapshot: PublishedSiteSnapshot,
  document: SiteDocumentKind,
  pageId?: string,
  blogView?: SiteBlogView | null
): { title: string; description: string; ogLocale: 'de_DE' | 'de_AT' } {
  const copy = siteCopy(snapshot.locale);
  const name = snapshot.site_title;
  const ogLocale = snapshot.locale === 'de-AT' ? 'de_AT' : 'de_DE';
  if (blogView?.kind === 'article') {
    const { post } = blogView.article;
    const summary = post.metaDescription.trim() || post.excerpt.trim();
    return {
      title: `${post.title} – ${name}`,
      description: summary === '' ? `${copy.blog} – ${name}` : describe(summary),
      ogLocale,
    };
  }
  if (blogView?.kind === 'index') {
    const { term } = blogView.index;
    return {
      title: term ? `${term.name} – ${copy.blog} – ${name}` : `${copy.blog} – ${name}`,
      description: `${copy.blog} – ${name}`,
      ogLocale,
    };
  }
  const title =
    document === 'home'
      ? `${name} – ${copy.partyShort}`
      : document === 'page'
        ? `${sitePageOf(snapshot, pageId).title.trim() || name} – ${name}`
        : document === 'impressum'
          ? `${copy.impressum} – ${name}`
          : document === 'datenschutz'
            ? `${copy.datenschutzTitle} – ${name}`
            : document === 'chat'
              ? `Chat – ${name}`
              : document === 'easy'
                ? `${copy.easyLanguage} – ${name}`
                : name;
  const tagline = snapshot.tagline.trim();
  return {
    title,
    description: tagline === '' ? `${name} – ${copy.partyName}` : describe(tagline),
    ogLocale,
  };
}
