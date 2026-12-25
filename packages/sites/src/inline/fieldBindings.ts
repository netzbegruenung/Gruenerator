import {
  LEGAL_EMAIL_MAX,
  SITE_ABOUT_MAX_LENGTH,
  SITE_ACTION_TEXT_MAX,
  SITE_HERO_LINE_MAX,
  SITE_CARD_TEXT_MAX,
  SITE_CLAIM_MAX,
  SITE_FAQ_ANSWER_MAX_LENGTH,
  SITE_LEAD_MAX,
  SITE_PERSON_NAME_MAX,
  SITE_PHONE_MAX,
  SITE_QUOTE_MAX,
  SITE_ROLE_MAX,
  SITE_SECTION_TITLE_MAX,
  SITE_TAGLINE_MAX,
  SITE_TEXT_MAX_LENGTH,
  SITE_THEME_CONTENT_MAX_LENGTH,
  SITE_TITLE_MAX,
  type SiteBlock,
  siteBlocksOf,
  type SiteBlockType,
  type SiteCardType,
  type SiteDraft,
} from '@gruenerator/contracts';
import {
  getBlockFragment,
  getHeroClaim2Fragment,
  getHeroClaimFragment,
  getItemFragment,
} from '@gruenerator/contracts/site-ydoc';

import { type SiteDraftActions } from '../draft/SiteDraftContext';
import { parseFieldPath } from '../preview/fieldPaths';

import type * as Y from 'yjs';

/** A plain-text field of the draft, addressed by the `data-field` path the page renders. */
export interface TextBinding {
  read(draft: SiteDraft): string;
  write(actions: SiteDraftActions, draft: SiteDraft, value: string): void;
  maxLength: number;
}

export interface RichTextBinding {
  fragment(ydoc: Y.Doc, draft: SiteDraft): Y.XmlFragment | null;
  maxLength: number;
  /** `claim`: the hero claim's one-line schema with its highlight mark, not the block schema. */
  schema: 'richText' | 'claim';
}

// Same limits as the former sidebar inputs.
const BANNER_TITLE_MAX = 60;
const BANNER_SUBTITLE_MAX = 200;

const SITE_TEXT = {
  site_title: SITE_TITLE_MAX,
  tagline: SITE_TAGLINE_MAX,
  contact_email: LEGAL_EMAIL_MAX,
  contact_phone: SITE_PHONE_MAX,
} as const;
type SiteTextKey = keyof typeof SITE_TEXT;
const isSiteText = (key: string): key is SiteTextKey => key in SITE_TEXT;

/** Text leaves each block type renders in place, with their limits. */
const BLOCK_TEXT: Partial<Record<SiteBlockType, Record<string, number>>> = {
  hero: {
    kicker: SITE_HERO_LINE_MAX,
    greeting: SITE_HERO_LINE_MAX,
    buttonLabel: SITE_ACTION_TEXT_MAX,
  },
  about: { title: SITE_SECTION_TITLE_MAX },
  text: { title: SITE_SECTION_TITLE_MAX, lead: SITE_LEAD_MAX },
  quote: { text: SITE_QUOTE_MAX, author: SITE_PERSON_NAME_MAX, role: SITE_ROLE_MAX },
  callout: {
    title: SITE_SECTION_TITLE_MAX,
    text: SITE_TAGLINE_MAX,
    buttonLabel: SITE_ACTION_TEXT_MAX,
  },
  highlights: { title: SITE_SECTION_TITLE_MAX },
  faq: { title: SITE_SECTION_TITLE_MAX },
  milestones: { title: SITE_SECTION_TITLE_MAX },
  heroImage: { title: BANNER_TITLE_MAX, subtitle: BANNER_SUBTITLE_MAX },
  contact: { title: SITE_SECTION_TITLE_MAX },
  socialFeed: { title: SITE_SECTION_TITLE_MAX },
  posts: { title: SITE_SECTION_TITLE_MAX, linkLabel: SITE_ACTION_TEXT_MAX },
  chat: {
    title: SITE_SECTION_TITLE_MAX,
    text: SITE_TAGLINE_MAX,
    buttonLabel: SITE_ACTION_TEXT_MAX,
  },
  themes: { title: SITE_SECTION_TITLE_MAX },
  actions: { title: SITE_SECTION_TITLE_MAX },
};
/** Text leaves of each card type, with their limits. */
const ITEM_TEXT: Partial<Record<SiteCardType, Record<string, number>>> = {
  themes: { title: SITE_SECTION_TITLE_MAX },
  actions: { text: SITE_ACTION_TEXT_MAX },
  highlights: { title: SITE_SECTION_TITLE_MAX, text: SITE_CARD_TEXT_MAX },
  faq: { title: SITE_SECTION_TITLE_MAX },
  milestones: { title: SITE_SECTION_TITLE_MAX, text: SITE_CARD_TEXT_MAX },
};

/** Rich-text `content` of a block or of its cards, with its limit. */
const RICH_TEXT: {
  block: Partial<Record<SiteBlockType, number>>;
  item: Partial<Record<SiteCardType, number>>;
} = {
  block: { about: SITE_ABOUT_MAX_LENGTH, text: SITE_TEXT_MAX_LENGTH },
  item: { themes: SITE_THEME_CONTENT_MAX_LENGTH, faq: SITE_FAQ_ANSWER_MAX_LENGTH },
};

const isCardType = (type: SiteBlockType): type is SiteCardType => type in ITEM_TEXT;

const findBlock = (draft: SiteDraft, id: string): SiteBlock | undefined =>
  siteBlocksOf(draft.pages).find((block) => block.id === id);

/** The type of the block a path points into, for picking its binding. */
export function blockTypeForPath(path: string, draft: SiteDraft): SiteBlockType | null {
  const address = parseFieldPath(path);
  if (!address || (address.kind !== 'block' && address.kind !== 'item')) return null;
  return findBlock(draft, address.blockId)?.type ?? null;
}

/** The binding of a text field; `type` is the type of the block the path points into. */
export function textBinding(path: string, type: SiteBlockType | null): TextBinding | null {
  const address = parseFieldPath(path);
  if (!address) return null;
  if (address.kind === 'site') {
    const key = address.key;
    if (!isSiteText(key)) return null;
    return {
      read: (d) => d[key],
      write: (actions, _d, value) => actions.setField(key, value),
      maxLength: SITE_TEXT[key],
    };
  }
  if (address.kind === 'block' && type !== null && address.leaf !== null) {
    const leaf = address.leaf;
    const max = BLOCK_TEXT[type]?.[leaf];
    if (max === undefined) return null;
    return {
      read: (d) => {
        const block = findBlock(d, address.blockId);
        const value = block ? (block as Record<string, unknown>)[leaf] : '';
        return typeof value === 'string' ? value : '';
      },
      // Boundary cast: `leaf` is one of the type's text fields listed in BLOCK_TEXT.
      write: (actions, _d, value) =>
        actions.setBlockField(address.blockId, type, { [leaf]: value } as never),
      maxLength: max,
    };
  }
  if (address.kind === 'item' && type !== null && isCardType(type)) {
    const leaf = address.leaf;
    const max = ITEM_TEXT[type]?.[leaf];
    if (max === undefined) return null;
    return {
      read: (d) => {
        const block = findBlock(d, address.blockId);
        const item =
          block && 'items' in block
            ? block.items.find((entry) => entry.id === address.itemId)
            : undefined;
        const value = item ? (item as Record<string, unknown>)[leaf] : '';
        return typeof value === 'string' ? value : '';
      },
      // Boundary cast: `leaf` is one of the card type's text fields listed in ITEM_TEXT.
      write: (actions, _d, value) =>
        actions.updateItem(address.blockId, address.itemId, { [leaf]: value } as never),
      maxLength: max,
    };
  }
  return null;
}

/** The binding of a rich-text field; `type` is the type of the block the path points into. */
export function richTextBinding(path: string, type: SiteBlockType | null): RichTextBinding | null {
  const address = parseFieldPath(path);
  if (type === null || !address) return null;
  if (
    address.kind === 'block' &&
    (address.leaf === 'claim' || address.leaf === 'claim2') &&
    type === 'hero'
  ) {
    const fragmentOf = address.leaf === 'claim' ? getHeroClaimFragment : getHeroClaim2Fragment;
    return {
      fragment: (ydoc, d) =>
        findBlock(d, address.blockId)?.type === 'hero' ? fragmentOf(ydoc, address.blockId) : null,
      maxLength: SITE_CLAIM_MAX,
      schema: 'claim',
    };
  }
  if (address.kind === 'block' && address.leaf === 'content') {
    const max = RICH_TEXT.block[type];
    if (max === undefined) return null;
    return {
      fragment: (ydoc, d) =>
        findBlock(d, address.blockId)?.type === type
          ? getBlockFragment(ydoc, address.blockId)
          : null,
      maxLength: max,
      schema: 'richText',
    };
  }
  if (address.kind === 'item' && address.leaf === 'content' && isCardType(type)) {
    const max = RICH_TEXT.item[type];
    if (max === undefined) return null;
    return {
      fragment: (ydoc, d) => {
        const block = findBlock(d, address.blockId);
        return block?.type === type &&
          'items' in block &&
          block.items.some((item) => item.id === address.itemId)
          ? getItemFragment(ydoc, address.itemId)
          : null;
      },
      maxLength: max,
      schema: 'richText',
    };
  }
  return null;
}
