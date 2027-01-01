/**
 * Y keys of a site draft's shared Y.Doc. Keys only, no yjs import, so
 * Hocuspocus and the API can read the seed marker without the codec's
 * dependency tree. The codec lives in `richtext/siteDoc.ts`
 * (`@gruenerator/contracts/site-ydoc`).
 */
import { type SiteDraft } from './schemas/siteDraft.js';
import { type SiteFormat } from './schemas/siteFormat.js';
import { type SiteImageFocus, type SiteNav } from './schemas/sites.js';

export const SITE_YDOC_KEYS = {
  /** Y.Map: seed guard and schema version. */
  meta: 'siteMeta',
  /** Y.Map of plain page values, last writer wins per key. */
  fields: 'siteFields',
  /**
   * Y.Map<blockId, Y.Map>: one map per block holding `type`, `hidden` and its scalar fields, and
   * for card lists `items` (Y.Map<itemId, Y.Map>) plus `itemOrder` (Y.Array<string>).
   */
  blocks: 'siteBlocks',
  /**
   * Y.Map<pageId, Y.Map>: one map per page holding `slug`, `title`, `hidden` and `blockOrder`
   * (Y.Array<string>, its block ids in page order). Blocks of every page share `blocks`.
   */
  pages: 'sitePages',
  /** Y.Array<string>: page ids in site order; the first is the home page. */
  pageOrder: 'sitePageOrder',
} as const;

/** Keys inside a page's Y.Map. */
export const SITE_PAGE_KEYS = {
  slug: 'slug',
  title: 'title',
  hidden: 'hidden',
  blockOrder: 'blockOrder',
} as const;

/** Keys inside a block's Y.Map that hold its card list. */
export const SITE_BLOCK_ITEM_KEYS = { items: 'items', order: 'itemOrder' } as const;

export const SITE_META_KEYS = {
  schemaVersion: 'schemaVersion',
  /** ISO string, set once the doc has been seeded from the row. */
  seededAt: 'seededAt',
} as const;

/**
 * 2: the page as a block list (21.11.2026). 3: pages, each with its block order (12.2026).
 * A doc of an older version is not read.
 */
export const SITE_YDOC_SCHEMA_VERSION = 3;

export const SITE_FIELD_KEYS = [
  'site_title',
  'tagline',
  'profile_image',
  'profileImageFocus',
  'variant',
  'header',
  'nav',
  'format',
  'contact_email',
  'contact_phone',
  'social_links',
] as const;

export type SiteFieldKey = (typeof SITE_FIELD_KEYS)[number];

export type SiteFieldValues = {
  site_title: SiteDraft['site_title'];
  tagline: SiteDraft['tagline'];
  profile_image: SiteDraft['profile_image'];
  profileImageFocus: SiteImageFocus | null;
  variant: SiteDraft['variant'];
  header: SiteDraft['header'];
  nav: SiteNav | null;
  format: SiteFormat | null;
  contact_email: SiteDraft['contact_email'];
  contact_phone: SiteDraft['contact_phone'];
  social_links: SiteDraft['social_links'];
};

/** The about text of a block. */
export const siteBlockFragmentKey = (blockId: string): string => `rt:block:${blockId}`;

/** The claim of a hero block. */
export const siteClaimFragmentKey = (blockId: string): string => `rt:claim:${blockId}`;

/** The second claim line of a hero block. */
export const siteClaim2FragmentKey = (blockId: string): string => `rt:claim2:${blockId}`;

/** The text of a theme card. */
export const siteItemFragmentKey = (itemId: string): string => `rt:item:${itemId}`;
