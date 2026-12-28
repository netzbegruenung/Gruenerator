import {
  type PublicSitePost,
  type SiteFormat,
  stripGreeting,
  type SupportedLocale,
} from '@gruenerator/contracts';

/** The articles a link page shows; absent as a whole while it shows fixed links only. */
export interface SiteFormatArticles {
  /** At most three, newest first. */
  posts: readonly PublicSitePost[];
  indexHref: string;
  postHref: (slug: string) => string;
}

/** What a form shows besides its snapshot. */
export interface SiteFormatData {
  /** Where the QR code and sharing lead. */
  canonicalUrl: string;
  vcardHref: string;
  /** Null: fixed links. */
  articles: SiteFormatArticles | null;
}

/** Whether the headings of this form are set in Raleway; Austria has Gotham Narrow only. */
export function formatUsesRaleway(
  format: SiteFormat | undefined,
  locale: SupportedLocale
): boolean {
  return format !== undefined && locale === 'de-DE' && format.design !== 'plakat';
}

/**
 * The name in at most two lines: the first names, then the last name with the lowercase words
 * right before it („von der Au“). One word, or an organisation's single name, stays one line.
 */
export function nameLines(siteTitle: string): readonly string[] {
  const words = stripGreeting(siteTitle.trim()).split(/\s+/).filter(Boolean);
  let last = words.length - 1;
  while (last > 0 && /^\p{Ll}/u.test(words[last - 1] ?? '')) last -= 1;
  return [words.slice(0, Math.max(last, 0)), words.slice(Math.max(last, 0))]
    .map((part) => part.join(' '))
    .filter((line) => line !== '');
}
