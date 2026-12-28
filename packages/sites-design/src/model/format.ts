import {
  type PublicSitePost,
  type PublishedSiteSnapshot,
  SITE_ACTIONS_MAX,
  type SiteFormat,
  stripGreeting,
  type SupportedLocale,
} from '@gruenerator/contracts';

import { safeHref } from './links.js';
import { visibleBlocks } from './visibility.js';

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

/** A name, and what stands after it („, MdB“, „ (sie/ihr)“). */
const NAME_AND_SUFFIX = /^([^,(]*[^\s,(])(\s?[,(].*)$/;

/**
 * The first names, the last name with the lowercase words right before it („von der Au“), and
 * what stands after the name. One word is a last name.
 */
export function nameParts(siteTitle: string): { first: string; last: string; suffix: string } {
  const title = stripGreeting(siteTitle.trim()).split(/\s+/).join(' ');
  const [, name = title, suffix = ''] = NAME_AND_SUFFIX.exec(title) ?? [];
  const words = name.split(' ');
  let last = words.length - 1;
  while (last > 0 && /^\p{Ll}/u.test(words[last - 1] ?? '')) last -= 1;
  return { first: words.slice(0, last).join(' '), last: words.slice(last).join(' '), suffix };
}

/** The name in at most two lines: the first names, then the last name and what follows it. */
export function nameLines(siteTitle: string): readonly string[] {
  const { first, last, suffix } = nameParts(siteTitle);
  return [first, last + suffix].filter((line) => line !== '');
}

/** The longest word `format-name.css` has a size for; a longer one breaks. */
export const NAME_UNITS_MAX = 30;

/**
 * How wide the longest word of a name runs, in letters of average width. A stylesheet cannot
 * measure text; `format-name.css` sets the name as large as this many letters fit its column.
 */
export function nameUnits(lines: readonly string[]): number {
  const width = (char: string) => {
    if (/[mw]/i.test(char)) return 1.5;
    if (/[-iljtfrıI.,'’]/u.test(char)) return 0.65;
    return /\p{Lu}/u.test(char) ? 1.2 : 1;
  };
  const words = lines.flatMap((line) => line.match(/[^\s-]*-|[^\s-]+/g) ?? []);
  const widest = Math.max(
    1,
    ...words.map((word) => [...word].reduce((sum, char) => sum + width(char), 0))
  );
  return Math.min(Math.ceil(widest), NAME_UNITS_MAX);
}

export interface FormatLink {
  id: string;
  label: string;
  href: string;
  /** The `data-field` path of the action, so a click in the editor opens it. */
  field: string;
}

/** The fixed links of a link page: a form has no anchors or further pages to lead to. */
export function formatLinks(snapshot: PublishedSiteSnapshot): FormatLink[] {
  return visibleBlocks(snapshot, 'public')
    .flatMap((block) =>
      block.type === 'actions'
        ? block.items.flatMap((item) => {
            const label = item.text.trim();
            const href = safeHref(item.link);
            return label === '' || href === null || href.startsWith('#')
              ? []
              : [{ id: item.id, label, href, field: `blocks.${block.id}.items.${item.id}.text` }];
          })
        : []
    )
    .slice(0, SITE_ACTIONS_MAX);
}
