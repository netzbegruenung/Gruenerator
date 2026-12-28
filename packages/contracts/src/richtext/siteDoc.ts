/**
 * Y.Doc codec for site drafts: seed from a `SiteDraft`, decode back, and the
 * field-level mutators the editor uses.
 *
 * Subpath export ONLY (`@gruenerator/contracts/site-ydoc`). Never re-export
 * from `src/index.ts`: apps/mobile consumes the main export and Metro would
 * pull yjs, y-prosemirror and tiptap into the mobile bundle.
 */
import { getSchema } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from 'y-prosemirror';
import * as Y from 'yjs';

import { emptyRichTextDoc, type RichTextDoc } from '../schemas/richtext.js';
import { clampClaim, claimFromText, claimText, type SiteClaim } from '../schemas/siteClaim.js';
import { siteDraftFromSite, type SiteDraft } from '../schemas/siteDraft.js';
import { formatBlockTypes, patchSiteFormat, readSiteFormat } from '../schemas/siteFormat.js';
import { SITE_PAGE_REV_KEY, type SiteOp, type SiteOpIssue } from '../schemas/siteOps.js';
import {
  defaultSiteBlock,
  defaultSitePage,
  readSiteVariant,
  SITE_BLOCKS_MAX,
  SITE_PAGES_MAX,
  SITE_SOCIAL_LINKS_MAX,
  siteBlockBackgroundSchema,
  siteBlockSpec,
  siteBlockTypeSchema,
  sitePostsCategorySchema,
  sitePostsCountSchema,
  siteHeaderStyleSchema,
  siteNavSchema,
  compactSiteNav,
  siteCardColumnsSchema,
  siteClaimSizeSchema,
  siteHeroLayoutSchema,
  siteImagePositionSchema,
  siteImageFocusSchema,
  sitePageListSchema,
  sitePagesIssuePath,
  withHeroOnTop,
  type SiteBlock,
  type SiteBlockOf,
  type SiteBlockType,
  type SiteImageFocus,
  type SiteCard,
  type SiteCardType,
  type SitePage,
  type SitePageTemplateId,
} from '../schemas/sites.js';
import {
  SITE_BLOCK_ITEM_KEYS,
  SITE_FIELD_KEYS,
  SITE_META_KEYS,
  SITE_PAGE_KEYS,
  SITE_YDOC_KEYS,
  SITE_YDOC_SCHEMA_VERSION,
  siteBlockFragmentKey,
  siteClaim2FragmentKey,
  siteClaimFragmentKey,
  siteItemFragmentKey,
  type SiteFieldKey,
  type SiteFieldValues,
} from '../siteYdoc.js';

import { siteMarkdownToRichText } from './siteMarkdown.js';

import { siteClaimExtensions, siteRichTextExtensions } from './index.js';

export type { SiteFieldKey, SiteFieldValues } from '../siteYdoc.js';

export const SITE_LOCAL_ORIGIN = 'site-local';
export const SITE_SEED_ORIGIN = 'site-seed';

const siteSchema = getSchema(siteRichTextExtensions);
const claimSchema = getSchema(siteClaimExtensions);

const defaults = siteDraftFromSite({
  site_title: '',
  tagline: null,
  profile_image: null,
  theme: null,
  contact_email: null,
  contact_phone: null,
  social_links: {},
  sections: null,
  legal: null,
});

const defaultFieldValues: SiteFieldValues = {
  site_title: defaults.site_title,
  tagline: defaults.tagline,
  profile_image: defaults.profile_image,
  profileImageFocus: null,
  variant: defaults.variant,
  header: defaults.header,
  nav: null,
  format: null,
  contact_email: defaults.contact_email,
  contact_phone: defaults.contact_phone,
  social_links: defaults.social_links,
};

const newId = (): string => crypto.randomUUID();

type YBlock = Y.Map<unknown>;

const fieldsMap = (ydoc: Y.Doc) => ydoc.getMap<unknown>(SITE_YDOC_KEYS.fields);
const metaMap = (ydoc: Y.Doc) => ydoc.getMap<unknown>(SITE_YDOC_KEYS.meta);
const blocksMap = (ydoc: Y.Doc) => ydoc.getMap<YBlock>(SITE_YDOC_KEYS.blocks);
const pagesMap = (ydoc: Y.Doc) => ydoc.getMap<Y.Map<unknown>>(SITE_YDOC_KEYS.pages);
const pageOrder = (ydoc: Y.Doc) => ydoc.getArray<string>(SITE_YDOC_KEYS.pageOrder);

/** The block order of a page; a page map without one gets none (decode reads it as empty). */
function pageBlockOrder(page: Y.Map<unknown>): Y.Array<string> | null {
  const order = page.get(SITE_PAGE_KEYS.blockOrder);
  return order instanceof Y.Array ? (order as Y.Array<string>) : null;
}

export function getBlockFragment(ydoc: Y.Doc, blockId: string): Y.XmlFragment {
  return ydoc.getXmlFragment(siteBlockFragmentKey(blockId));
}

export function getHeroClaimFragment(ydoc: Y.Doc, blockId: string): Y.XmlFragment {
  return ydoc.getXmlFragment(siteClaimFragmentKey(blockId));
}

export function getHeroClaim2Fragment(ydoc: Y.Doc, blockId: string): Y.XmlFragment {
  return ydoc.getXmlFragment(siteClaim2FragmentKey(blockId));
}

export function getItemFragment(ydoc: Y.Doc, itemId: string): Y.XmlFragment {
  return ydoc.getXmlFragment(siteItemFragmentKey(itemId));
}

type PmNode = {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: PmNode[];
  marks?: PmNode[];
};

/** y-prosemirror emits `attrs: {}` on nodes that have none; the stored model omits it. */
function stripEmptyAttrs(node: PmNode): PmNode {
  const { attrs, content, marks, ...rest } = node;
  const out: PmNode = { ...rest };
  if (attrs && Object.keys(attrs).length > 0) out.attrs = attrs;
  if (content) out.content = content.map(stripEmptyAttrs);
  if (marks) out.marks = marks.map(stripEmptyAttrs);
  return out;
}

function fragmentToRichText(fragment: Y.XmlFragment): RichTextDoc {
  if (fragment.length === 0) return emptyRichTextDoc();
  const json = yXmlFragmentToProsemirrorJSON(fragment) as PmNode;
  // Boundary cast: y-prosemirror returns untyped JSON, shaped by siteSchema.
  const doc = stripEmptyAttrs(json);
  return doc as unknown as RichTextDoc;
}

function seedFragment(
  fragment: Y.XmlFragment,
  content: RichTextDoc | SiteClaim,
  schema = siteSchema
): void {
  if (fragment.length) fragment.delete(0, fragment.length);
  prosemirrorJSONToYXmlFragment(schema, content, fragment);
}

/**
 * The claim in a hero's fragment; absent while it holds no text or not the claim's shape. Text
 * past the limit is cut rather than dropping the claim, so preview and page keep the claim the
 * editor shows.
 */
function fragmentToClaim(fragment: Y.XmlFragment): SiteClaim | undefined {
  if (fragment.length === 0) return undefined;
  return clampClaim(stripEmptyAttrs(yXmlFragmentToProsemirrorJSON(fragment) as PmNode));
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function readFocus(value: unknown): SiteImageFocus | null {
  const parsed = siteImageFocusSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function readField<K extends SiteFieldKey>(fields: Y.Map<unknown>, key: K): SiteFieldValues[K];
function readField(fields: Y.Map<unknown>, key: SiteFieldKey): SiteFieldValues[SiteFieldKey] {
  const value = fields.get(key);
  switch (key) {
    case 'profileImageFocus':
      return readFocus(value);
    case 'nav': {
      const parsed = siteNavSchema.safeParse(value);
      return parsed.success ? compactSiteNav(parsed.data) : null;
    }
    case 'format':
      return readSiteFormat(value);
    case 'variant':
      return readSiteVariant(typeof value === 'string' ? value : null);
    case 'header': {
      const parsed = siteHeaderStyleSchema.safeParse(value);
      return parsed.success ? parsed.data : defaultFieldValues.header;
    }
    case 'social_links': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return defaultFieldValues.social_links;
      }
      return Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        )
      );
    }
    default:
      return str(value, defaultFieldValues[key]);
  }
}

// ── Block layout in the doc ─────────────────────────────────────────────────

/** Plain fields each block type keeps as single keys of its Y.Map (rich text lives apart). */
const OWN_SCALARS: { [T in SiteBlockType]: readonly string[] } = {
  hero: ['layout', 'kicker', 'greeting', 'buttonLabel', 'claimSize', 'claim2Size'],
  about: ['title'],
  text: ['title', 'lead', 'imageUrl', 'imageFocus', 'imagePosition'],
  quote: ['text', 'author', 'role'],
  callout: ['title', 'text', 'buttonLabel', 'buttonUrl'],
  highlights: ['title', 'columns'],
  faq: ['title'],
  milestones: ['title'],
  heroImage: ['imageUrl', 'imageFocus', 'title', 'subtitle'],
  themes: ['title', 'columns'],
  actions: ['title', 'columns'],
  socialFeed: ['title', 'instagramUsername'],
  contact: ['title', 'backgroundImageUrl', 'backgroundFocus'],
  posts: ['title', 'linkLabel', 'count', 'columns', 'category'],
  chat: ['title', 'text', 'buttonLabel'],
};

/**
 * Every block type also keeps its own background (absent: the variant decides) and whether its
 * heading carries the accent bar (absent: no bar).
 */
const blockScalars = (type: SiteBlockType): readonly string[] => [
  'background',
  'headingBar',
  ...OWN_SCALARS[type],
];

/** Plain fields of each card type; a card's rich text lives apart (`ITEM_RICH_TEXT`). */
const ITEM_SCALARS: { [T in SiteCardType]: readonly string[] } = {
  themes: ['title', 'imageUrl', 'imageFocus'],
  actions: ['text', 'link', 'imageUrl', 'imageFocus'],
  highlights: ['title', 'text'],
  faq: ['title'],
  milestones: ['title', 'text'],
};
const EMPTY_ITEM: { [T in SiteCardType]: Record<string, string> } = {
  themes: { title: '', imageUrl: '' },
  actions: { text: '', link: '', imageUrl: '' },
  highlights: { title: '', text: '' },
  faq: { title: '' },
  milestones: { title: '', text: '' },
};

/** Block types whose `content` is a rich-text fragment of the block. */
const BLOCK_RICH_TEXT: ReadonlySet<SiteBlockType> = new Set<SiteBlockType>(['about', 'text']);
/** Card types whose `content` is a rich-text fragment of the card. */
const ITEM_RICH_TEXT: ReadonlySet<SiteCardType> = new Set<SiteCardType>(['themes', 'faq']);

const isListType = (type: SiteBlockType): type is SiteCardType => type in ITEM_SCALARS;

/** A patch value: `null` or `undefined` clears an optional field such as a focus. */
type Clearable<T> = { [K in keyof T]?: T[K] | null };
export type SiteBlockPatch<T extends SiteBlockType> = Clearable<
  Omit<SiteBlockOf<T>, 'id' | 'type' | 'hidden' | 'items' | 'content' | 'claim' | 'claim2'>
>;
/** Distributes over the card types, so each keeps its own fields. */
export type SiteItemPatch = SiteCard extends infer C
  ? C extends SiteCard
    ? Clearable<Omit<C, 'id' | 'content'>>
    : never
  : never;

function readScalar(key: string, value: unknown, fallback: unknown): unknown {
  if (key.endsWith('Focus')) return readFocus(value) ?? undefined;
  if (key === 'layout') {
    const parsed = siteHeroLayoutSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  if (key === 'claimSize' || key === 'claim2Size') {
    const parsed = siteClaimSizeSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  if (key === 'background') {
    const parsed = siteBlockBackgroundSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  if (key === 'headingBar') return typeof value === 'boolean' ? value : undefined;
  if (key === 'imagePosition') {
    const parsed = siteImagePositionSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  if (key === 'columns') {
    const parsed = siteCardColumnsSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  if (key === 'count') {
    const parsed = sitePostsCountSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  if (key === 'category') {
    const parsed = sitePostsCategorySchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  // A field the type's defaults leave out is optional: unset unless the doc holds a value.
  if (fallback === undefined) return typeof value === 'string' && value !== '' ? value : undefined;
  if (typeof fallback === 'boolean') return typeof value === 'boolean' ? value : fallback;
  return str(value, typeof fallback === 'string' ? fallback : '');
}

/** Copies the known keys of `source` onto `target`, leaving out unset ones. */
function readScalars(
  target: Record<string, unknown>,
  map: Y.Map<unknown>,
  keys: readonly string[]
) {
  for (const key of keys) {
    const value = readScalar(key, map.get(key), target[key]);
    if (value === undefined) delete target[key];
    else target[key] = value;
  }
}

function writeScalars(map: Y.Map<unknown>, source: object, keys: readonly string[]) {
  for (const key of keys) {
    const value = (source as Record<string, unknown>)[key];
    if (value === undefined || value === null) map.delete(key);
    else map.set(key, value);
  }
}

function blockType(map: YBlock): SiteBlockType | null {
  const parsed = siteBlockTypeSchema.safeParse(map.get('type'));
  return parsed.success ? parsed.data : null;
}

function itemMaps(map: YBlock): { items: Y.Map<Y.Map<unknown>>; order: Y.Array<string> } | null {
  const items = map.get(SITE_BLOCK_ITEM_KEYS.items);
  const order = map.get(SITE_BLOCK_ITEM_KEYS.order);
  return items instanceof Y.Map && order instanceof Y.Array
    ? { items: items as Y.Map<Y.Map<unknown>>, order: order as Y.Array<string> }
    : null;
}

/** Concurrent moves each delete and re-insert an id, so an order array can hold it twice. */
function uniqueIds(order: Y.Array<string>): string[] {
  return [...new Set(order.toArray().filter((id) => typeof id === 'string'))];
}

function decodeBlock(ydoc: Y.Doc, id: string, map: YBlock): SiteBlock | null {
  const type = blockType(map);
  if (!type) return null;
  const block = defaultSiteBlock(type, () => id) as Record<string, unknown>;
  readScalars(block, map, blockScalars(type));
  // `hidden` comes from the doc only, never from the type's defaults.
  delete block['hidden'];
  if (map.get('hidden') === true && !siteBlockSpec(type).pinned) block['hidden'] = true;
  if (BLOCK_RICH_TEXT.has(type)) block['content'] = fragmentToRichText(getBlockFragment(ydoc, id));
  if (type === 'hero') {
    const claim = fragmentToClaim(getHeroClaimFragment(ydoc, id));
    if (claim) block['claim'] = claim;
    const claim2 = fragmentToClaim(getHeroClaim2Fragment(ydoc, id));
    if (claim2) block['claim2'] = claim2;
  }
  if (isListType(type)) {
    const lists = itemMaps(map);
    const max = siteBlockSpec(type).itemMax;
    const items: Record<string, unknown>[] = [];
    for (const itemId of lists ? uniqueIds(lists.order) : []) {
      const itemMap = lists?.items.get(itemId);
      if (!(itemMap instanceof Y.Map)) continue;
      const item: Record<string, unknown> = { id: itemId, ...EMPTY_ITEM[type] };
      readScalars(item, itemMap, ITEM_SCALARS[type]);
      if (ITEM_RICH_TEXT.has(type)) {
        item['content'] = fragmentToRichText(getItemFragment(ydoc, itemId));
      }
      items.push(item);
      if (items.length >= max) break;
    }
    block['items'] = items;
  }
  // Boundary cast: built from the type's defaults and its known keys only.
  return block as SiteBlock;
}

function writeBlock(ydoc: Y.Doc, block: SiteBlock): YBlock {
  const map = new Y.Map<unknown>();
  map.set('type', block.type);
  if (block.hidden) map.set('hidden', true);
  writeScalars(map, block, blockScalars(block.type));
  blocksMap(ydoc).set(block.id, map);
  if (BLOCK_RICH_TEXT.has(block.type) && 'content' in block) {
    seedFragment(getBlockFragment(ydoc, block.id), block.content);
  }
  if (block.type === 'hero' && block.claim) {
    seedFragment(getHeroClaimFragment(ydoc, block.id), block.claim, claimSchema);
  }
  if (block.type === 'hero' && block.claim2) {
    seedFragment(getHeroClaim2Fragment(ydoc, block.id), block.claim2, claimSchema);
  }
  if ('items' in block) {
    const items = new Y.Map<Y.Map<unknown>>();
    const order = new Y.Array<string>();
    map.set(SITE_BLOCK_ITEM_KEYS.items, items);
    map.set(SITE_BLOCK_ITEM_KEYS.order, order);
    for (const item of block.items) {
      const itemMap = new Y.Map<unknown>();
      writeScalars(itemMap, item, ITEM_SCALARS[block.type]);
      items.set(item.id, itemMap);
      if (ITEM_RICH_TEXT.has(block.type) && 'content' in item) {
        seedFragment(getItemFragment(ydoc, item.id), item.content);
      }
    }
    order.push(block.items.map((item) => item.id));
  }
  return map;
}

function clearFragment(fragment: Y.XmlFragment): void {
  if (fragment.length > 0) fragment.delete(0, fragment.length);
}

// ── Seed and decode ─────────────────────────────────────────────────────────

function writeSeedFields(ydoc: Y.Doc, draft: SiteDraft): void {
  const fields = fieldsMap(ydoc);
  const values: SiteFieldValues = {
    site_title: draft.site_title,
    tagline: draft.tagline,
    profile_image: draft.profile_image,
    profileImageFocus: draft.profileImageFocus ?? null,
    variant: draft.variant,
    header: draft.header,
    nav: compactSiteNav(draft.nav),
    format: draft.format ?? null,
    contact_email: draft.contact_email,
    contact_phone: draft.contact_phone,
    social_links: draft.social_links,
  };
  for (const key of SITE_FIELD_KEYS) fields.set(key, values[key]);
}

function writePage(ydoc: Y.Doc, page: SitePage): void {
  const map = new Y.Map<unknown>();
  map.set(SITE_PAGE_KEYS.slug, page.slug);
  map.set(SITE_PAGE_KEYS.title, page.title);
  if (page.hidden) map.set(SITE_PAGE_KEYS.hidden, true);
  const order = new Y.Array<string>();
  map.set(SITE_PAGE_KEYS.blockOrder, order);
  pagesMap(ydoc).set(page.id, map);
  for (const block of page.blocks) writeBlock(ydoc, block);
  order.push(page.blocks.map((block) => block.id));
}

export function seedSiteDoc(ydoc: Y.Doc, draft: SiteDraft, seededAt: string): void {
  ydoc.transact(() => {
    writeSeedFields(ydoc, draft);
    for (const page of draft.pages) writePage(ydoc, page);
    pageOrder(ydoc).push(draft.pages.map((page) => page.id));
    const meta = metaMap(ydoc);
    meta.set(SITE_META_KEYS.schemaVersion, SITE_YDOC_SCHEMA_VERSION);
    meta.set(SITE_META_KEYS.seededAt, seededAt);
  }, SITE_SEED_ORIGIN);
}

export function encodeSiteSeed(draft: SiteDraft, seededAt: string): Uint8Array {
  const ydoc = new Y.Doc();
  try {
    seedSiteDoc(ydoc, draft, seededAt);
    return Y.encodeStateAsUpdate(ydoc);
  } finally {
    ydoc.destroy();
  }
}

/**
 * Seeded in the page layout. The page order is the mark, not the meta: only a seed of this layout
 * writes it, and it is never empty afterwards (the home page cannot be removed). The meta would
 * not do: an editor tab of an older layout writes its own meta back, and Yjs settles the
 * concurrent entries by client id, so the old schema version can win.
 */
export function isSiteDocSeeded(ydoc: Y.Doc): boolean {
  return pageOrder(ydoc).length > 0;
}

/** Id of the home page a doc without pages decodes to. */
const FALLBACK_HOME_ID = 'start';

/**
 * The blocks of one page, repaired so it always parses: blocks past a type's limit or the page
 * limit are dropped; the home page has the hero on top (one is added when none is left), a
 * further page has none.
 */
function decodePageBlocks(ydoc: Y.Doc, ids: readonly string[], home: boolean): SiteBlock[] {
  const maps = blocksMap(ydoc);
  const counts = new Map<SiteBlockType, number>();
  const out: SiteBlock[] = [];
  for (const id of ids) {
    const map = maps.get(id);
    if (!(map instanceof Y.Map)) continue;
    const block = decodeBlock(ydoc, id, map);
    if (!block || (!home && block.type === 'hero')) continue;
    const count = (counts.get(block.type) ?? 0) + 1;
    const max = siteBlockSpec(block.type).max;
    if (max !== null && count > max) continue;
    counts.set(block.type, count);
    out.push(block);
  }
  return (home ? withHeroOnTop(out) : out).slice(0, SITE_BLOCKS_MAX);
}

/**
 * The pages in site order, repaired so the site always parses: duplicate order entries go, a page
 * or block that lost its order entry is appended instead of lost (a block to the home page), a
 * block listed on two pages stays on the first, and the home page keeps no path and cannot be
 * hidden.
 */
function decodePages(ydoc: Y.Doc): SitePage[] {
  const maps = pagesMap(ydoc);
  const ids = uniqueIds(pageOrder(ydoc));
  const ordered = new Set(ids);
  for (const id of maps.keys()) if (!ordered.has(id)) ids.push(id);
  const claimed = new Set<string>();
  const entries: { id: string; map: Y.Map<unknown>; blockIds: string[] }[] = [];
  for (const id of ids) {
    const map = maps.get(id);
    if (!(map instanceof Y.Map) || entries.length >= SITE_PAGES_MAX) continue;
    const order = pageBlockOrder(map);
    const blockIds = (order ? uniqueIds(order) : []).filter((blockId) => !claimed.has(blockId));
    for (const blockId of blockIds) claimed.add(blockId);
    entries.push({ id, map, blockIds });
  }
  const orphans = [...blocksMap(ydoc).keys()].filter((blockId) => !claimed.has(blockId));
  if (entries[0]) entries[0].blockIds.push(...orphans);
  if (entries.length === 0) {
    return [
      { id: FALLBACK_HOME_ID, slug: '', title: '', blocks: decodePageBlocks(ydoc, orphans, true) },
    ];
  }
  return entries.map((entry, index) => {
    const home = index === 0;
    const hidden = !home && entry.map.get(SITE_PAGE_KEYS.hidden) === true;
    return {
      id: entry.id,
      slug: home ? '' : str(entry.map.get(SITE_PAGE_KEYS.slug), ''),
      title: str(entry.map.get(SITE_PAGE_KEYS.title), ''),
      ...(hidden ? { hidden: true } : {}),
      blocks: decodePageBlocks(ydoc, entry.blockIds, home),
    };
  });
}

export function decodeSiteDraft(ydoc: Y.Doc): SiteDraft {
  const fields = fieldsMap(ydoc);
  const profileImageFocus = readField(fields, 'profileImageFocus');
  const nav = readField(fields, 'nav');
  const format = readField(fields, 'format');
  return {
    site_title: readField(fields, 'site_title'),
    tagline: readField(fields, 'tagline'),
    profile_image: readField(fields, 'profile_image'),
    ...(profileImageFocus ? { profileImageFocus } : {}),
    variant: readField(fields, 'variant'),
    header: readField(fields, 'header'),
    ...(nav ? { nav } : {}),
    ...(format ? { format } : {}),
    contact_email: readField(fields, 'contact_email'),
    contact_phone: readField(fields, 'contact_phone'),
    social_links: readField(fields, 'social_links'),
    pages: decodePages(ydoc),
  };
}

// ── Mutators ────────────────────────────────────────────────────────────────

export function setSiteField<K extends SiteFieldKey>(
  ydoc: Y.Doc,
  key: K,
  value: SiteFieldValues[K]
): void {
  ydoc.transact(() => {
    fieldsMap(ydoc).set(key, value);
  }, SITE_LOCAL_ORIGIN);
}

function liveBlock(ydoc: Y.Doc, id: string): { map: YBlock; type: SiteBlockType } | null {
  const map = blocksMap(ydoc).get(id);
  if (!(map instanceof Y.Map)) return null;
  const type = blockType(map);
  return type ? { map, type } : null;
}

function roomFor(page: SitePage, type: SiteBlockType): boolean {
  const spec = siteBlockSpec(type);
  if (spec.pinned || page.blocks.length >= SITE_BLOCKS_MAX) return false;
  return spec.max === null || page.blocks.filter((block) => block.type === type).length < spec.max;
}

/** The first index a block may take on a page: 1 on the home page (0 is the hero), else 0. */
const firstMovable = (pages: readonly SitePage[], pageId: string): number =>
  pages[0]?.id === pageId ? 1 : 0;

/** The live page `pageId` with its Y.Map, as decoded. */
function livePage(ydoc: Y.Doc, pageId: string) {
  const pages = decodeSiteDraft(ydoc).pages;
  const page = pages.find((entry) => entry.id === pageId);
  const map = pagesMap(ydoc).get(pageId);
  const order = map instanceof Y.Map ? pageBlockOrder(map) : null;
  return page && map instanceof Y.Map && order ? { page, map, order, pages } : null;
}

/** The page that holds block `blockId`, as decoded (a stray order entry elsewhere does not count). */
function pageOfBlock(ydoc: Y.Doc, blockId: string) {
  const owner = decodeSiteDraft(ydoc).pages.find((page) =>
    page.blocks.some((block) => block.id === blockId)
  );
  return owner ? livePage(ydoc, owner.id) : null;
}

function insertBlock(
  ydoc: Y.Doc,
  live: { order: Y.Array<string>; first: number },
  block: SiteBlock,
  index: number
): void {
  const target = Math.max(live.first, Math.min(index, live.order.length));
  ydoc.transact(() => {
    writeBlock(ydoc, block);
    live.order.insert(target, [block.id]);
  }, SITE_LOCAL_ORIGIN);
}

/** Adds an empty block of `type` at `index` of page `pageId`; null when the page or type is full. */
export function addSiteBlock(
  ydoc: Y.Doc,
  pageId: string,
  type: SiteBlockType,
  index: number
): string | null {
  const live = livePage(ydoc, pageId);
  if (!live || !roomFor(live.page, type)) return null;
  const block = defaultSiteBlock(type, newId);
  insertBlock(ydoc, { order: live.order, first: firstMovable(live.pages, pageId) }, block, index);
  return block.id;
}

/** A copy right after the original, with new ids for the block and each card, and its texts. */
export function duplicateSiteBlock(
  ydoc: Y.Doc,
  id: string,
  makeId: () => string = newId
): string | null {
  const live = pageOfBlock(ydoc, id);
  const index = live ? live.page.blocks.findIndex((block) => block.id === id) : -1;
  const original = live?.page.blocks[index];
  if (!live || !original || !roomFor(live.page, original.type)) return null;
  const copy = {
    ...structuredClone(original),
    id: makeId(),
    ...('items' in original
      ? { items: original.items.map((item) => ({ ...structuredClone(item), id: makeId() })) }
      : {}),
  } as SiteBlock;
  insertBlock(
    ydoc,
    { order: live.order, first: firstMovable(live.pages, live.page.id) },
    copy,
    index + 1
  );
  return copy.id;
}

// A removed block leaves empty `rt:` fragment stubs behind: Yjs cannot delete a top-level type,
// so only their content is cleared; decode never reaches them.
export function removeSiteBlock(ydoc: Y.Doc, id: string): boolean {
  const live = liveBlock(ydoc, id);
  if (!live || siteBlockSpec(live.type).pinned) return false;
  ydoc.transact(() => {
    clearFragment(getBlockFragment(ydoc, id));
    for (const itemId of itemMaps(live.map)?.items.keys() ?? []) {
      clearFragment(getItemFragment(ydoc, itemId));
    }
    blocksMap(ydoc).delete(id);
    for (const page of pagesMap(ydoc).values()) {
      const order = page instanceof Y.Map ? pageBlockOrder(page) : null;
      if (order) removeFromOrder(order, id);
    }
  }, SITE_LOCAL_ORIGIN);
  return true;
}

function removeFromOrder(order: Y.Array<string>, id: string): void {
  for (let index = order.length - 1; index >= 0; index -= 1) {
    if (order.get(index) === id) order.delete(index, 1);
  }
}

/**
 * Moves `id` to `target` in page coordinates. `live` is the list as decoded (deduped, orphans
 * appended, dangling ids gone); the order array is rewritten from it, so a move also heals what
 * concurrent edits left behind. A concurrent add elsewhere survives, a concurrent remove leaves a
 * dangling id that decode skips.
 */
function moveInOrder(
  ydoc: Y.Doc,
  order: Y.Array<string>,
  live: string[],
  id: string,
  target: number
): boolean {
  if (!live.includes(id)) return false;
  const next = live.filter((entry) => entry !== id);
  next.splice(target, 0, id);
  const current = order.toArray();
  if (current.length === next.length && current.every((entry, i) => entry === next[i])) {
    return true;
  }
  ydoc.transact(() => {
    order.delete(0, order.length);
    order.insert(0, next);
  }, SITE_LOCAL_ORIGIN);
  return true;
}

/** Moves block `id` to `toIndex` on its own page. */
export function moveSiteBlock(ydoc: Y.Doc, id: string, toIndex: number): boolean {
  const block = liveBlock(ydoc, id);
  const live = pageOfBlock(ydoc, id);
  if (!block || !live || siteBlockSpec(block.type).pinned) return false;
  const ids = live.page.blocks.map((entry) => entry.id);
  const first = firstMovable(live.pages, live.page.id);
  return moveInOrder(ydoc, live.order, ids, id, Math.max(first, Math.min(toIndex, ids.length - 1)));
}

export function setSiteBlockHidden(ydoc: Y.Doc, id: string, hidden: boolean): boolean {
  const live = liveBlock(ydoc, id);
  if (!live || siteBlockSpec(live.type).pinned) return false;
  ydoc.transact(() => {
    if (hidden) live.map.set('hidden', true);
    else live.map.delete('hidden');
  }, SITE_LOCAL_ORIGIN);
  return true;
}

/** Sets plain fields of a block of `type`; false when the block is missing or of another type. */
export function setSiteBlockField<T extends SiteBlockType>(
  ydoc: Y.Doc,
  id: string,
  type: T,
  patch: SiteBlockPatch<T>
): boolean {
  const live = liveBlock(ydoc, id);
  if (!live || live.type !== type) return false;
  const keys = blockScalars(type).filter((key) => key in patch);
  ydoc.transact(() => writeScalars(live.map, patch, keys), SITE_LOCAL_ORIGIN);
  return true;
}

function liveList(ydoc: Y.Doc, blockId: string) {
  const live = liveBlock(ydoc, blockId);
  if (!live || !isListType(live.type)) return null;
  const lists = itemMaps(live.map);
  return lists ? { ...lists, type: live.type } : null;
}

/** The card ids of a block as decoded: deduped, without dangling ids, capped at the limit. */
function liveItemIds(ydoc: Y.Doc, blockId: string): string[] {
  const block = decodeSiteDraft(ydoc)
    .pages.flatMap((page) => page.blocks)
    .find((entry) => entry.id === blockId);
  return block && 'items' in block ? block.items.map((item) => item.id) : [];
}

/** Adds an empty card at `index` (default: the end); null at the type's card limit. */
export function addSiteItem(ydoc: Y.Doc, blockId: string, index?: number): string | null {
  const list = liveList(ydoc, blockId);
  if (!list || liveItemIds(ydoc, blockId).length >= siteBlockSpec(list.type).itemMax) return null;
  const id = newId();
  ydoc.transact(() => {
    const item = new Y.Map<unknown>();
    for (const [key, value] of Object.entries(EMPTY_ITEM[list.type])) item.set(key, value);
    list.items.set(id, item);
    const target = Math.max(0, Math.min(index ?? list.order.length, list.order.length));
    list.order.insert(target, [id]);
  }, SITE_LOCAL_ORIGIN);
  return id;
}

export function updateSiteItem(
  ydoc: Y.Doc,
  blockId: string,
  itemId: string,
  patch: SiteItemPatch
): boolean {
  const list = liveList(ydoc, blockId);
  const item = list?.items.get(itemId);
  if (!list || !(item instanceof Y.Map)) return false;
  const keys = ITEM_SCALARS[list.type].filter((key) => key in patch);
  ydoc.transact(() => writeScalars(item, patch, keys), SITE_LOCAL_ORIGIN);
  return true;
}

export function removeSiteItem(ydoc: Y.Doc, blockId: string, itemId: string): boolean {
  const list = liveList(ydoc, blockId);
  if (!list || !list.items.has(itemId)) return false;
  ydoc.transact(() => {
    list.items.delete(itemId);
    clearFragment(getItemFragment(ydoc, itemId));
    for (let index = list.order.length - 1; index >= 0; index -= 1) {
      if (list.order.get(index) === itemId) list.order.delete(index, 1);
    }
  }, SITE_LOCAL_ORIGIN);
  return true;
}

export function moveSiteItem(
  ydoc: Y.Doc,
  blockId: string,
  itemId: string,
  toIndex: number
): boolean {
  const list = liveList(ydoc, blockId);
  if (!list) return false;
  const ids = liveItemIds(ydoc, blockId);
  return moveInOrder(ydoc, list.order, ids, itemId, Math.max(0, Math.min(toIndex, ids.length - 1)));
}

// ── Pages ───────────────────────────────────────────────────────────────────

/**
 * Adds a further page from `template` at `index` of the site (default: the end); its path comes
 * from the title and is free. Null at the page limit.
 */
export function addSitePage(
  ydoc: Y.Doc,
  template: SitePageTemplateId,
  options: { title?: string | undefined; index?: number | undefined; newId?: () => string } = {}
): string | null {
  const pages = decodeSiteDraft(ydoc).pages;
  if (pages.length >= SITE_PAGES_MAX) return null;
  const page = defaultSitePage(template, options.newId ?? newId, {
    title: options.title,
    takenSlugs: pages.map((entry) => entry.slug),
  });
  const order = pageOrder(ydoc);
  const target = Math.max(1, Math.min(options.index ?? order.length, order.length));
  ydoc.transact(() => {
    writePage(ydoc, page);
    order.insert(target, [page.id]);
  }, SITE_LOCAL_ORIGIN);
  return page.id;
}

export interface SitePagePatch {
  title?: string | undefined;
  slug?: string | undefined;
  hidden?: boolean | undefined;
}

/**
 * Sets the title, path or visibility of a page. The home page keeps no path and stays visible.
 * The path is written as given; `sitePageSlugProblem` says beforehand whether it fits.
 */
export function updateSitePage(ydoc: Y.Doc, pageId: string, patch: SitePagePatch): boolean {
  const live = livePage(ydoc, pageId);
  if (!live) return false;
  const home = live.pages[0]?.id === pageId;
  if (home && (patch.slug !== undefined || patch.hidden !== undefined)) return false;
  ydoc.transact(() => {
    if (patch.title !== undefined) live.map.set(SITE_PAGE_KEYS.title, patch.title);
    if (patch.slug !== undefined) live.map.set(SITE_PAGE_KEYS.slug, patch.slug);
    if (patch.hidden === true) live.map.set(SITE_PAGE_KEYS.hidden, true);
    if (patch.hidden === false) live.map.delete(SITE_PAGE_KEYS.hidden);
  }, SITE_LOCAL_ORIGIN);
  return true;
}

/** Moves a further page to `toIndex` of the site; the home page stays first. */
export function moveSitePage(ydoc: Y.Doc, pageId: string, toIndex: number): boolean {
  const pages = decodeSiteDraft(ydoc).pages;
  if (pages[0]?.id === pageId) return false;
  const ids = pages.map((page) => page.id);
  return moveInOrder(
    ydoc,
    pageOrder(ydoc),
    ids,
    pageId,
    Math.max(1, Math.min(toIndex, ids.length - 1))
  );
}

/** Removes a further page with its blocks and their texts; the home page stays. */
export function removeSitePage(ydoc: Y.Doc, pageId: string): boolean {
  const live = livePage(ydoc, pageId);
  if (!live || live.pages[0]?.id === pageId) return false;
  ydoc.transact(() => {
    for (const block of live.page.blocks) {
      clearFragment(getBlockFragment(ydoc, block.id));
      if ('items' in block) {
        for (const item of block.items) clearFragment(getItemFragment(ydoc, item.id));
      }
      blocksMap(ydoc).delete(block.id);
    }
    pagesMap(ydoc).delete(pageId);
    removeFromOrder(pageOrder(ydoc), pageId);
  }, SITE_LOCAL_ORIGIN);
  return true;
}

// ── Operations from writers outside the editor (chat, MCP) ──────────────────

/** Origin of a server-side operation list, apart from the editor's own undo history. */
export const SITE_SERVER_ORIGIN = 'site-server-ops';

// Re-exported so Hocuspocus needs only this subpath for the ops route.
export {
  SITE_DRAFT_CHANGED_CODE,
  SITE_NOT_SEEDED_CODE,
  SITE_OPS_INVALID_CODE,
  SITE_UNDO_GONE_CODE,
  siteOpsBodySchema,
  siteUndoBodySchema,
} from '../schemas/siteOps.js';
export {
  articleDocToMarkdown,
  articleMarkdownToDoc,
  siteMarkdownToRichText,
  siteRichTextToMarkdown,
} from './siteMarkdown.js';

/** FNV-1a over the JSON form: 8 hex characters, enough to tell a read from a later state. */
function revOf(value: unknown): string {
  const input = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * The revision of each block and each page by id (a page's covers its title, path and
 * visibility), plus the site fields under `page`, as a read reports them.
 */
export function siteDraftRevs(draft: SiteDraft): Record<string, string> {
  const { pages, ...fields } = draft;
  const revs: Record<string, string> = { [SITE_PAGE_REV_KEY]: revOf(fields) };
  for (const page of pages) {
    revs[page.id] = revOf({ slug: page.slug, title: page.title, hidden: page.hidden ?? false });
    for (const block of page.blocks) revs[block.id] = revOf(block);
  }
  return revs;
}

const FRAGMENT = Symbol('fragment');
/** The hero claim: written together from `claim` and `claim_highlight` (`writeClaim`). */
const CLAIM = Symbol('claim');
type OpTarget = string | typeof FRAGMENT | typeof CLAIM;

/** Operation field → Y key of each block type; `background` and `heading_bar` fit every block. */
const BLOCK_OP_KEYS: { [T in SiteBlockType]: Partial<Record<string, OpTarget>> } = {
  hero: { layout: 'layout', claim: CLAIM, claim_highlight: CLAIM },
  about: { title: 'title', text: FRAGMENT },
  text: {
    title: 'title',
    subtitle: 'lead',
    text: FRAGMENT,
    image: 'imageUrl',
    imagePosition: 'imagePosition',
  },
  quote: { text: 'text', title: 'author', subtitle: 'role' },
  callout: { title: 'title', text: 'text', button: 'buttonLabel', link: 'buttonUrl' },
  highlights: { title: 'title', columns: 'columns' },
  faq: { title: 'title' },
  milestones: { title: 'title' },
  heroImage: { title: 'title', subtitle: 'subtitle', image: 'imageUrl', image_focus: 'imageFocus' },
  themes: { title: 'title', columns: 'columns' },
  actions: { title: 'title', columns: 'columns' },
  socialFeed: { title: 'title', instagramUsername: 'instagramUsername' },
  contact: { title: 'title', image: 'backgroundImageUrl', image_focus: 'backgroundFocus' },
  posts: { title: 'title', button: 'linkLabel', columns: 'columns' },
  chat: { title: 'title', text: 'text', button: 'buttonLabel' },
};

/** Card field → Y key; an action card's `title` is its button text. */
const ITEM_OP_KEYS: { [T in SiteCardType]: Partial<Record<string, OpTarget>> } = {
  themes: { title: 'title', text: FRAGMENT, image: 'imageUrl', image_focus: 'imageFocus' },
  actions: { title: 'text', link: 'link', image: 'imageUrl', image_focus: 'imageFocus' },
  highlights: { title: 'title', text: 'text' },
  faq: { title: 'title', text: FRAGMENT },
  milestones: { title: 'title', text: 'text' },
};

/** How an issue names a card of each list, e.g. „Das Feld … gibt es bei einem Thema nicht“. */
const ITEM_NOUN: { [T in SiteCardType]: string } = {
  themes: 'einem Thema',
  actions: 'einer Aktion',
  highlights: 'einem Kernpunkt',
  faq: 'einer Frage',
  milestones: 'einem Erfolg',
};

const BLOCK_FIELD_NAMES = [
  'title',
  'subtitle',
  'text',
  'image',
  'layout',
  'background',
  'imagePosition',
  'columns',
  'instagramUsername',
  'author',
  'role',
  'button',
  'link',
  'heading_bar',
  'image_focus',
  'claim',
  'claim_highlight',
] as const;
const ITEM_FIELD_NAMES = ['title', 'text', 'link', 'image', 'image_focus'] as const;

const PAGE_FIELD_NAMES = [
  'site_title',
  'tagline',
  'profile_image',
  'variant',
  'header',
  'contact_email',
  'contact_phone',
] as const;

type Issues = SiteOpIssue[];

function writeFields(
  map: Y.Map<unknown>,
  fragment: () => Y.XmlFragment,
  keys: Partial<Record<string, OpTarget>>,
  values: Record<string, unknown>,
  names: readonly string[],
  where: string,
  issues: Issues,
  path: string
): void {
  for (const name of names) {
    const value = values[name];
    if (value === undefined) continue;
    const target =
      name === 'background' ? 'background' : name === 'heading_bar' ? 'headingBar' : keys[name];
    if (target === undefined) {
      issues.push({ path, message: `Das Feld „${name}“ gibt es bei ${where} nicht` });
      continue;
    }
    if (target === CLAIM) continue;
    if (target === FRAGMENT) seedFragment(fragment(), siteMarkdownToRichText(String(value)));
    else if (value === null) map.delete(target);
    else map.set(target, value);
  }
}

/**
 * The hero claim from `claim` and `claim_highlight`. A highlight alone re-marks the claim that is
 * there; an empty claim removes it.
 */
function writeClaim(ydoc: Y.Doc, blockId: string, claim?: string, highlight?: string): void {
  if (claim === undefined && highlight === undefined) return;
  const fragment = getHeroClaimFragment(ydoc, blockId);
  const text = claim ?? claimText(fragmentToClaim(fragment));
  const next = claimFromText(text, highlight ?? '');
  if (next) seedFragment(fragment, next, claimSchema);
  else clearFragment(fragment);
}

/** Merges the named platforms into the profile links; '' removes one. */
function writeSocialLinks(
  ydoc: Y.Doc,
  patch: Partial<Record<string, string>>,
  issues: Issues,
  path: string
): void {
  const fields = fieldsMap(ydoc);
  const links: Record<string, string> = { ...readField(fields, 'social_links') };
  for (const [platform, url] of Object.entries(patch)) {
    if (url) links[platform] = url;
    else delete links[platform];
  }
  if (Object.keys(links).length > SITE_SOCIAL_LINKS_MAX) {
    issues.push({ path, message: `Höchstens ${SITE_SOCIAL_LINKS_MAX} Social-Media-Links` });
    return;
  }
  fields.set('social_links', links);
}

function insertItem(
  ydoc: Y.Doc,
  list: { items: Y.Map<Y.Map<unknown>>; order: Y.Array<string>; type: SiteCardType },
  id: string,
  index: number,
  values: Record<string, unknown>,
  issues: Issues,
  path: string
): void {
  const item = new Y.Map<unknown>();
  for (const [key, value] of Object.entries(EMPTY_ITEM[list.type])) item.set(key, value);
  list.items.set(id, item);
  list.order.insert(Math.max(0, Math.min(index, list.order.length)), [id]);
  writeFields(
    item,
    () => getItemFragment(ydoc, id),
    ITEM_OP_KEYS[list.type],
    values,
    ITEM_FIELD_NAMES,
    ITEM_NOUN[list.type],
    issues,
    path
  );
}

/** A form has one page and no anchors: a link that only works inside a website is refused. */
function checkFormLink(link: string | undefined, issues: Issues, path: string): void {
  if (link && !/^(?:https?:\/\/|mailto:)/i.test(link)) {
    issues.push({ path, message: 'Hier führt ein Link auf https:// oder mailto:' });
  }
}

function runOps(
  ydoc: Y.Doc,
  ops: readonly SiteOp[],
  nextId: () => string
): {
  issues: Issues;
  added: { op: number; id: string }[];
} {
  const issues: Issues = [];
  const added: { op: number; id: string }[] = [];
  const missing = (path: string) => issues.push({ path, message: 'Baustein nicht gefunden' });
  // No operation adds or removes a form, so one read holds for the whole list.
  const isForm = readField(fieldsMap(ydoc), 'format') !== null;
  const drawn = formatBlockTypes(readField(fieldsMap(ydoc), 'format'));

  ops.forEach((op, index) => {
    const path = `ops.${index}`;
    switch (op.op) {
      case 'set_page': {
        const fields = fieldsMap(ydoc);
        for (const name of PAGE_FIELD_NAMES) {
          const value = op[name];
          if (value !== undefined) fields.set(name, value);
        }
        if (op.profile_image_focus !== undefined) {
          fields.set('profileImageFocus', op.profile_image_focus);
        }
        if (op.social_links) writeSocialLinks(ydoc, op.social_links, issues, path);
        return;
      }
      case 'set_format': {
        const fields = fieldsMap(ydoc);
        const patched = patchSiteFormat(readField(fields, 'format'), {
          design: op.design,
          intro: op.intro,
          address: op.address,
          live: op.live,
          postsFrom: op.posts_from,
        });
        if (patched.ok) fields.set('format', patched.format);
        else issues.push({ path, message: patched.message });
        return;
      }
      case 'set_block': {
        const live = liveBlock(ydoc, op.block);
        if (!live) return void missing(path);
        writeFields(
          live.map,
          () => getBlockFragment(ydoc, op.block),
          BLOCK_OP_KEYS[live.type],
          op,
          BLOCK_FIELD_NAMES,
          `einem Baustein „${live.type}“`,
          issues,
          path
        );
        if (live.type === 'hero') writeClaim(ydoc, op.block, op.claim, op.claim_highlight);
        return;
      }
      case 'add_block': {
        const pages = decodeSiteDraft(ydoc).pages;
        const pageId =
          op.page ??
          (op.after
            ? pages.find((page) => page.blocks.some((block) => block.id === op.after))?.id
            : pages[0]?.id);
        const live = pageId ? livePage(ydoc, pageId) : null;
        if (!live) {
          issues.push({
            path,
            message: op.page ? 'Seite nicht gefunden' : 'Baustein nicht gefunden',
          });
          return;
        }
        if (drawn && !drawn.includes(op.type)) {
          issues.push({
            path,
            message: drawn.length
              ? `Einen Baustein „${op.type}“ zeigt diese Seite nicht, nur ${drawn.join(' und ')}`
              : `Diese Seite zeigt keine Bausteine, auch keinen „${op.type}“`,
          });
          return;
        }
        if (!roomFor(live.page, op.type)) {
          issues.push({ path, message: `Für einen weiteren Baustein „${op.type}“ ist kein Platz` });
          return;
        }
        // The order array may hold stale entries; insert relative to the live one.
        const ids = live.page.blocks.map((block) => block.id);
        const anchor = op.after ?? ids.at(-1);
        if (op.after && !ids.includes(op.after)) return void missing(path);
        const raw = live.order.toArray();
        const at = anchor === undefined ? raw.length : raw.lastIndexOf(anchor) + 1;
        const block = defaultSiteBlock(op.type, nextId);
        insertBlock(
          ydoc,
          { order: live.order, first: firstMovable(live.pages, live.page.id) },
          block,
          at
        );
        const map = blocksMap(ydoc).get(block.id) as YBlock;
        writeFields(
          map,
          () => getBlockFragment(ydoc, block.id),
          BLOCK_OP_KEYS[op.type],
          op,
          BLOCK_FIELD_NAMES,
          `einem Baustein „${op.type}“`,
          issues,
          path
        );
        if (op.type === 'socialFeed' && op.instagramUsername) map.delete('hidden');
        if (op.items?.length) {
          const list = liveList(ydoc, block.id);
          if (!list) {
            issues.push({ path, message: `Ein Baustein „${op.type}“ hat keine Karten` });
          } else {
            const max = siteBlockSpec(list.type).itemMax;
            if (op.items.length > max) issues.push({ path, message: `Höchstens ${max} Karten` });
            op.items.slice(0, max).forEach((item, i) => {
              if (isForm) checkFormLink(item.link, issues, `${path}.items.${i}`);
              insertItem(ydoc, list, nextId(), i, item, issues, `${path}.items.${i}`);
            });
          }
        }
        added.push({ op: index, id: block.id });
        return;
      }
      case 'move_block': {
        const live = pageOfBlock(ydoc, op.block);
        // `to` counts from 1 below the profile on the home page and from 1 on a further page.
        const index = live ? op.to - 1 + firstMovable(live.pages, live.page.id) : 0;
        if (!live || !moveSiteBlock(ydoc, op.block, index)) {
          issues.push({ path, message: 'Baustein nicht gefunden oder nicht verschiebbar' });
        }
        return;
      }
      case 'hide_block':
        if (!setSiteBlockHidden(ydoc, op.block, op.hidden)) {
          issues.push({ path, message: 'Baustein nicht gefunden oder nicht ausblendbar' });
        }
        return;
      case 'remove_block':
        if (!removeSiteBlock(ydoc, op.block)) {
          issues.push({ path, message: 'Baustein nicht gefunden oder nicht entfernbar' });
        }
        return;
      case 'duplicate_block': {
        const id = duplicateSiteBlock(ydoc, op.block, nextId);
        if (id) added.push({ op: index, id });
        else
          issues.push({ path, message: 'Baustein nicht gefunden oder kein Platz für eine Kopie' });
        return;
      }
      case 'reset_page': {
        const page = decodeSiteDraft(ydoc).pages.find((candidate) => candidate.id === op.page);
        if (!page) return void issues.push({ path, message: 'Seite nicht gefunden' });
        for (const block of page.blocks) {
          if (!siteBlockSpec(block.type).pinned) removeSiteBlock(ydoc, block.id);
        }
        return;
      }
      case 'add_item': {
        if (isForm) checkFormLink(op.link, issues, path);
        const list = liveList(ydoc, op.block);
        if (!list) {
          issues.push({ path, message: 'Kein Baustein mit Karten unter dieser Kennung' });
          return;
        }
        const ids = liveItemIds(ydoc, op.block);
        if (ids.length >= siteBlockSpec(list.type).itemMax) {
          issues.push({ path, message: `Höchstens ${siteBlockSpec(list.type).itemMax} Karten` });
          return;
        }
        const after = op.after ? ids.indexOf(op.after) : ids.length - 1;
        if (op.after && after < 0) {
          issues.push({ path, message: 'Karte nicht gefunden' });
          return;
        }
        const id = nextId();
        // The order array may hold stale entries; insert relative to the live one.
        const anchor = ids[after];
        const raw = list.order.toArray();
        const at = anchor === undefined ? 0 : raw.lastIndexOf(anchor) + 1;
        insertItem(ydoc, list, id, at, op, issues, path);
        added.push({ op: index, id });
        return;
      }
      case 'set_item': {
        if (isForm) checkFormLink(op.link, issues, path);
        const list = liveList(ydoc, op.block);
        const item = list?.items.get(op.item);
        if (!list || !(item instanceof Y.Map)) {
          issues.push({ path, message: 'Karte nicht gefunden' });
          return;
        }
        writeFields(
          item,
          () => getItemFragment(ydoc, op.item),
          ITEM_OP_KEYS[list.type],
          op,
          ITEM_FIELD_NAMES,
          ITEM_NOUN[list.type],
          issues,
          path
        );
        return;
      }
      case 'move_item':
        if (
          !liveItemIds(ydoc, op.block).includes(op.item) ||
          !moveSiteItem(ydoc, op.block, op.item, op.to)
        ) {
          issues.push({ path, message: 'Karte nicht gefunden' });
        }
        return;
      case 'remove_item':
        if (!removeSiteItem(ydoc, op.block, op.item)) {
          issues.push({ path, message: 'Karte nicht gefunden' });
        }
        return;
      case 'add_page': {
        if (isForm) {
          issues.push({
            path,
            message: 'Eine Linkseite oder eine Visitenkarte hat nur eine Seite',
          });
          return;
        }
        const pages = decodeSiteDraft(ydoc).pages;
        const after = op.after ? pages.findIndex((page) => page.id === op.after) : pages.length - 1;
        if (after < 0) {
          issues.push({ path, message: 'Seite nicht gefunden' });
          return;
        }
        const id = addSitePage(ydoc, op.template ?? 'leer', {
          title: op.title,
          index: after + 1,
          newId: nextId,
        });
        if (id) added.push({ op: index, id });
        else issues.push({ path, message: 'Mehr Seiten gehen nicht' });
        return;
      }
      case 'set_subpage':
        if (!updateSitePage(ydoc, op.page, { title: op.title, slug: op.slug, hidden: op.hidden })) {
          issues.push({
            path,
            message: 'Unterseite nicht gefunden (die Startseite hat keinen Pfad)',
          });
        }
        return;
      case 'move_page':
        if (!moveSitePage(ydoc, op.page, op.to)) {
          issues.push({ path, message: 'Unterseite nicht gefunden' });
        }
        return;
      case 'remove_page':
        if (!removeSitePage(ydoc, op.page)) {
          issues.push({ path, message: 'Unterseite nicht gefunden (die Startseite bleibt)' });
        }
        return;
    }
  });
  return { issues, added };
}

/** Row-schema issues of the pages, by id (`blocks.<blockId>.title`, `pages.<pageId>.slug`). */
function blockIssues(draft: SiteDraft): Issues {
  const parsed = sitePageListSchema.safeParse(draft.pages);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => ({
    path: sitePagesIssuePath(issue.path, draft.pages),
    message: issue.message,
  }));
}

export type ApplySiteOpsResult =
  | { ok: true; added: { op: number; id: string }[] }
  | { ok: false; code: 'not_seeded' }
  | { ok: false; code: 'changed'; stale: string[] }
  | { ok: false; code: 'invalid'; issues: SiteOpIssue[] };

/**
 * Applies `ops` to the draft as one step, or not at all. Yjs has no rollback, so the list runs on
 * a copy first: a stale `rev`, an operation that does not fit, a limit or a block that the result
 * would leave invalid refuses the whole list before the live doc is touched. Only issues the list
 * adds count, so an old flaw elsewhere on the page never blocks an unrelated change.
 */
export function applySiteOps(
  ydoc: Y.Doc,
  ops: readonly SiteOp[],
  options: { maxBytes?: number; newId?: () => string } = {}
): ApplySiteOpsResult {
  if (!isSiteDocSeeded(ydoc)) return { ok: false, code: 'not_seeded' };
  const before = decodeSiteDraft(ydoc);
  const revs = siteDraftRevs(before);
  const stale = new Set<string>();
  for (const op of ops) {
    if (!('rev' in op)) continue;
    const key =
      op.op === 'set_page' || op.op === 'set_format'
        ? SITE_PAGE_REV_KEY
        : op.op === 'set_subpage' || op.op === 'remove_page' || op.op === 'reset_page'
          ? op.page
          : op.block;
    const current = revs[key];
    if (current !== undefined && current !== op.rev) stale.add(key);
  }
  if (stale.size > 0) return { ok: false, code: 'changed', stale: [...stale] };

  // The same ids for the trial and the real run, so both write the same doc.
  const pool: string[] = [];
  const make = options.newId ?? newId;
  const replay = () => {
    let at = 0;
    return () => ((pool[at] ??= make()), pool[at++] as string);
  };

  const copy = new Y.Doc();
  try {
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(ydoc));
    const trial = runOps(copy, ops, replay());
    const known = new Set(blockIssues(before).map((issue) => `${issue.path}|${issue.message}`));
    const fresh = blockIssues(decodeSiteDraft(copy)).filter(
      (issue) => !known.has(`${issue.path}|${issue.message}`)
    );
    const issues = [...trial.issues, ...fresh];
    if (options.maxBytes !== undefined && Y.encodeStateAsUpdate(copy).length > options.maxBytes) {
      issues.push({ path: 'ops', message: 'Die Website würde zu groß' });
    }
    if (issues.length > 0) return { ok: false, code: 'invalid', issues };
  } finally {
    copy.destroy();
  }

  let added: { op: number; id: string }[] = [];
  ydoc.transact(() => {
    added = runOps(ydoc, ops, replay()).added;
  }, SITE_SERVER_ORIGIN);
  return { ok: true, added };
}

// ── Taking back a change from outside the editor ────────────────────────────

const UNDO_ORIGIN = 'site-undo-replay';

/**
 * The update that takes back `change` (a Yjs update) made on a doc in state `before`. Replayed on
 * a copy as a tracked change and undone there, so the result only removes what the change added
 * and restores what it removed: applied to the live doc, edits made by others since stay. Works
 * when the doc has been unloaded in between, because it needs nothing but the two updates.
 */
export function siteUndoUpdate(before: Uint8Array, change: Uint8Array): Uint8Array {
  const copy = new Y.Doc();
  try {
    Y.applyUpdate(copy, before);
    const manager = new Y.UndoManager(copy, {
      trackedOrigins: new Set<unknown>([UNDO_ORIGIN]),
      captureTimeout: Number.POSITIVE_INFINITY,
    });
    Y.applyUpdate(copy, change, UNDO_ORIGIN);
    const mark = Y.encodeStateVector(copy);
    while (manager.canUndo()) manager.undo();
    manager.destroy();
    return Y.encodeStateAsUpdate(copy, mark);
  } finally {
    copy.destroy();
  }
}
