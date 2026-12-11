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
import { claimText, siteClaimSchema, type SiteClaim } from '../schemas/siteClaim.js';
import { siteDraftFromSite, type SiteDraft } from '../schemas/siteDraft.js';
import { SITE_PAGE_REV_KEY, type SiteOp, type SiteOpIssue } from '../schemas/siteOps.js';
import {
  defaultSiteBlock,
  readSiteVariant,
  SITE_BLOCKS_MAX,
  siteBlockListSchema,
  siteBlockBackgroundSchema,
  siteBlockSpec,
  siteBlockTypeSchema,
  siteHeaderStyleSchema,
  siteHeroLayoutSchema,
  siteImageFocusSchema,
  withHeroOnTop,
  type SiteBlock,
  type SiteBlockOf,
  type SiteBlockType,
  type SiteImageFocus,
  type SiteCard,
  type SiteCardType,
} from '../schemas/sites.js';
import {
  SITE_BLOCK_ITEM_KEYS,
  SITE_FIELD_KEYS,
  SITE_META_KEYS,
  SITE_YDOC_KEYS,
  SITE_YDOC_SCHEMA_VERSION,
  siteBlockFragmentKey,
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
  contact_email: defaults.contact_email,
  contact_phone: defaults.contact_phone,
  social_links: defaults.social_links,
};

const newId = (): string => crypto.randomUUID();

type YBlock = Y.Map<unknown>;

const fieldsMap = (ydoc: Y.Doc) => ydoc.getMap<unknown>(SITE_YDOC_KEYS.fields);
const metaMap = (ydoc: Y.Doc) => ydoc.getMap<unknown>(SITE_YDOC_KEYS.meta);
const blocksMap = (ydoc: Y.Doc) => ydoc.getMap<YBlock>(SITE_YDOC_KEYS.blocks);
const blockOrder = (ydoc: Y.Doc) => ydoc.getArray<string>(SITE_YDOC_KEYS.blockOrder);

export function getBlockFragment(ydoc: Y.Doc, blockId: string): Y.XmlFragment {
  return ydoc.getXmlFragment(siteBlockFragmentKey(blockId));
}

export function getHeroClaimFragment(ydoc: Y.Doc, blockId: string): Y.XmlFragment {
  return ydoc.getXmlFragment(siteClaimFragmentKey(blockId));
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

/** The claim in a hero's fragment; absent while it holds no text or not the claim's shape. */
function fragmentToClaim(fragment: Y.XmlFragment): SiteClaim | undefined {
  if (fragment.length === 0) return undefined;
  const parsed = siteClaimSchema.safeParse(
    stripEmptyAttrs(yXmlFragmentToProsemirrorJSON(fragment) as PmNode)
  );
  return parsed.success && claimText(parsed.data) !== '' ? parsed.data : undefined;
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
  hero: ['layout'],
  about: ['title'],
  text: ['title', 'lead'],
  quote: ['text', 'author', 'role'],
  callout: ['title', 'text', 'buttonLabel', 'buttonUrl'],
  highlights: ['title'],
  faq: ['title'],
  milestones: ['title'],
  heroImage: ['imageUrl', 'imageFocus', 'title', 'subtitle'],
  themes: [],
  actions: [],
  socialFeed: ['title', 'instagramUsername'],
  contact: ['title', 'backgroundImageUrl', 'backgroundFocus'],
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
  Omit<SiteBlockOf<T>, 'id' | 'type' | 'hidden' | 'items' | 'content' | 'claim'>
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
  if (key === 'background') {
    const parsed = siteBlockBackgroundSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  if (key === 'headingBar') return typeof value === 'boolean' ? value : undefined;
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
    contact_email: draft.contact_email,
    contact_phone: draft.contact_phone,
    social_links: draft.social_links,
  };
  for (const key of SITE_FIELD_KEYS) fields.set(key, values[key]);
}

export function seedSiteDoc(ydoc: Y.Doc, draft: SiteDraft, seededAt: string): void {
  ydoc.transact(() => {
    writeSeedFields(ydoc, draft);
    for (const block of draft.blocks) writeBlock(ydoc, block);
    blockOrder(ydoc).push(draft.blocks.map((block) => block.id));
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
 * Seeded in the block layout. The block order is the mark, not the meta: only a seed of this
 * layout writes it, and it is never empty afterwards (the hero cannot be removed). The meta
 * would not do: an editor tab of an older layout writes its own meta back, and Yjs settles the
 * concurrent entries by client id, so the old schema version can win.
 */
export function isSiteDocSeeded(ydoc: Y.Doc): boolean {
  return blockOrder(ydoc).length > 0;
}

/**
 * The blocks in page order, repaired so the page always parses: duplicate order entries go, a
 * block that lost its order entry is appended instead of lost, the hero sits on top (one is added
 * when none is left) and blocks past a type's limit or the page limit are dropped.
 */
function decodeBlocks(ydoc: Y.Doc): SiteBlock[] {
  const maps = blocksMap(ydoc);
  const ids = uniqueIds(blockOrder(ydoc));
  const ordered = new Set(ids);
  for (const id of maps.keys()) if (!ordered.has(id)) ids.push(id);
  const counts = new Map<SiteBlockType, number>();
  const out: SiteBlock[] = [];
  for (const id of ids) {
    const map = maps.get(id);
    if (!(map instanceof Y.Map)) continue;
    const block = decodeBlock(ydoc, id, map);
    if (!block) continue;
    const count = (counts.get(block.type) ?? 0) + 1;
    const max = siteBlockSpec(block.type).max;
    if (max !== null && count > max) continue;
    counts.set(block.type, count);
    out.push(block);
  }
  return withHeroOnTop(out).slice(0, SITE_BLOCKS_MAX);
}

export function decodeSiteDraft(ydoc: Y.Doc): SiteDraft {
  const fields = fieldsMap(ydoc);
  const profileImageFocus = readField(fields, 'profileImageFocus');
  return {
    site_title: readField(fields, 'site_title'),
    tagline: readField(fields, 'tagline'),
    profile_image: readField(fields, 'profile_image'),
    ...(profileImageFocus ? { profileImageFocus } : {}),
    variant: readField(fields, 'variant'),
    header: readField(fields, 'header'),
    contact_email: readField(fields, 'contact_email'),
    contact_phone: readField(fields, 'contact_phone'),
    social_links: readField(fields, 'social_links'),
    blocks: decodeBlocks(ydoc),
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

function countOf(draft: SiteDraft, type: SiteBlockType): number {
  return draft.blocks.filter((block) => block.type === type).length;
}

function roomFor(draft: SiteDraft, type: SiteBlockType): boolean {
  const spec = siteBlockSpec(type);
  if (spec.pinned || draft.blocks.length >= SITE_BLOCKS_MAX) return false;
  return spec.max === null || countOf(draft, type) < spec.max;
}

function insertBlock(ydoc: Y.Doc, block: SiteBlock, index: number): void {
  const order = blockOrder(ydoc);
  // Index 0 belongs to the hero.
  const target = Math.max(1, Math.min(index, order.length));
  ydoc.transact(() => {
    writeBlock(ydoc, block);
    order.insert(target, [block.id]);
  }, SITE_LOCAL_ORIGIN);
}

/** Adds an empty block of `type` at `index`; null when the page or the type is full. */
export function addSiteBlock(ydoc: Y.Doc, type: SiteBlockType, index: number): string | null {
  if (!roomFor(decodeSiteDraft(ydoc), type)) return null;
  const block = defaultSiteBlock(type, newId);
  insertBlock(ydoc, block, index);
  return block.id;
}

/** A copy right after the original, with new ids for the block and each card, and its texts. */
export function duplicateSiteBlock(ydoc: Y.Doc, id: string): string | null {
  const draft = decodeSiteDraft(ydoc);
  const index = draft.blocks.findIndex((block) => block.id === id);
  const original = draft.blocks[index];
  if (!original || !roomFor(draft, original.type)) return null;
  const copy = {
    ...structuredClone(original),
    id: newId(),
    ...('items' in original
      ? { items: original.items.map((item) => ({ ...structuredClone(item), id: newId() })) }
      : {}),
  } as SiteBlock;
  insertBlock(ydoc, copy, index + 1);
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
    const order = blockOrder(ydoc);
    for (let index = order.length - 1; index >= 0; index -= 1) {
      if (order.get(index) === id) order.delete(index, 1);
    }
  }, SITE_LOCAL_ORIGIN);
  return true;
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

export function moveSiteBlock(ydoc: Y.Doc, id: string, toIndex: number): boolean {
  const live = liveBlock(ydoc, id);
  if (!live || siteBlockSpec(live.type).pinned) return false;
  const ids = decodeSiteDraft(ydoc).blocks.map((block) => block.id);
  return moveInOrder(
    ydoc,
    blockOrder(ydoc),
    ids,
    id,
    Math.max(1, Math.min(toIndex, ids.length - 1))
  );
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
  const block = decodeSiteDraft(ydoc).blocks.find((entry) => entry.id === blockId);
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

// ── Operations from writers outside the editor (chat, MCP) ──────────────────

/** Origin of a server-side operation list, apart from the editor's own undo history. */
export const SITE_SERVER_ORIGIN = 'site-server-ops';

// Re-exported so Hocuspocus needs only this subpath for the ops route.
export {
  SITE_DRAFT_CHANGED_CODE,
  SITE_NOT_SEEDED_CODE,
  SITE_OPS_INVALID_CODE,
  siteOpsBodySchema,
} from '../schemas/siteOps.js';
export { siteMarkdownToRichText, siteRichTextToMarkdown } from './siteMarkdown.js';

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

/** The revision of each block by id, plus the page fields under `page`, as a read reports them. */
export function siteDraftRevs(draft: SiteDraft): Record<string, string> {
  const { blocks, ...page } = draft;
  const revs: Record<string, string> = { [SITE_PAGE_REV_KEY]: revOf(page) };
  for (const block of blocks) revs[block.id] = revOf(block);
  return revs;
}

const FRAGMENT = Symbol('fragment');
type OpTarget = string | typeof FRAGMENT;

/** Operation field → Y key of each block type; `background` fits every block. */
const BLOCK_OP_KEYS: { [T in SiteBlockType]: Partial<Record<string, OpTarget>> } = {
  hero: { layout: 'layout' },
  about: { title: 'title', text: FRAGMENT },
  text: { title: 'title', subtitle: 'lead', text: FRAGMENT },
  quote: { text: 'text', title: 'author', subtitle: 'role' },
  callout: { title: 'title', text: 'text' },
  highlights: { title: 'title' },
  faq: { title: 'title' },
  milestones: { title: 'title' },
  heroImage: { title: 'title', subtitle: 'subtitle', image: 'imageUrl' },
  themes: {},
  actions: {},
  socialFeed: { title: 'title', instagramUsername: 'instagramUsername' },
  contact: { title: 'title', image: 'backgroundImageUrl' },
};

/** Card field → Y key; an action card's `title` is its button text. */
const ITEM_OP_KEYS: { [T in SiteCardType]: Partial<Record<string, OpTarget>> } = {
  themes: { title: 'title', text: FRAGMENT, image: 'imageUrl' },
  actions: { title: 'text', link: 'link', image: 'imageUrl' },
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
  'instagramUsername',
] as const;
const ITEM_FIELD_NAMES = ['title', 'text', 'link', 'image'] as const;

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
    if (name === 'background') {
      if (value === null) map.delete('background');
      else map.set('background', value);
      continue;
    }
    const target = keys[name];
    if (target === undefined) {
      issues.push({ path, message: `Das Feld „${name}“ gibt es bei ${where} nicht` });
      continue;
    }
    if (target === FRAGMENT) seedFragment(fragment(), siteMarkdownToRichText(String(value)));
    else map.set(target, value);
  }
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

  ops.forEach((op, index) => {
    const path = `ops.${index}`;
    switch (op.op) {
      case 'set_page': {
        const fields = fieldsMap(ydoc);
        for (const name of PAGE_FIELD_NAMES) {
          const value = op[name];
          if (value !== undefined) fields.set(name, value);
        }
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
        return;
      }
      case 'add_block': {
        if (!roomFor(decodeSiteDraft(ydoc), op.type)) {
          issues.push({ path, message: `Für einen weiteren Baustein „${op.type}“ ist kein Platz` });
          return;
        }
        const order = uniqueIds(blockOrder(ydoc));
        const afterIndex = op.after ? order.indexOf(op.after) : order.length - 1;
        if (op.after && afterIndex < 0) return void missing(path);
        const block = defaultSiteBlock(op.type, nextId);
        insertBlock(ydoc, block, afterIndex + 1);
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
              insertItem(ydoc, list, nextId(), i, item, issues, `${path}.items.${i}`);
            });
          }
        }
        added.push({ op: index, id: block.id });
        return;
      }
      case 'move_block':
        if (!moveSiteBlock(ydoc, op.block, op.to)) {
          issues.push({ path, message: 'Baustein nicht gefunden oder nicht verschiebbar' });
        }
        return;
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
      case 'add_item': {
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
    }
  });
  return { issues, added };
}

/** Row-schema issues of the blocks, addressed by block id (`blocks.<id>.title`). */
function blockIssues(draft: SiteDraft): Issues {
  const parsed = siteBlockListSchema.safeParse(draft.blocks);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => {
    const [index, ...rest] = issue.path;
    const block = typeof index === 'number' ? draft.blocks[index] : undefined;
    if (block && rest[0] === 'items' && 'items' in block && typeof rest[1] === 'number') {
      rest[1] = block.items[rest[1]]?.id ?? rest[1];
    }
    const path = block ? ['blocks', block.id, ...rest.map(String)].join('.') : 'blocks';
    return { path, message: issue.message };
  });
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
    const key = op.op === 'set_page' ? SITE_PAGE_REV_KEY : op.block;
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
