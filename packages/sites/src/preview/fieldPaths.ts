import { siteBlocksOf, type SiteCardType, type SiteDraft } from '@gruenerator/contracts';

import { SITE_BLOCK_UI } from '../editor/blockUi';

/**
 * The `data-field` paths the page renders, as the editor reads them. Page fields are bare
 * (`site_title`, `social_links.<net>`), block fields are `blocks.<blockId>.<leaf>` and fields of a
 * card are `blocks.<blockId>.items.<itemId>.<leaf>`. Cards go by id, not index, so an address
 * stays right while someone else reorders.
 */
export type FieldAddress =
  | { kind: 'site'; key: string }
  | { kind: 'legal'; key: string }
  | { kind: 'page'; pageId: string; leaf: string | null }
  | { kind: 'block'; blockId: string; leaf: string | null }
  | { kind: 'item'; blockId: string; itemId: string; leaf: string };

const SITE_KEYS = new Set([
  'site_title',
  'tagline',
  'profile_image',
  'contact_email',
  'contact_phone',
  'social_links',
]);
const ID = '[A-Za-z0-9_-]{1,40}';
const BLOCK_PATH = new RegExp(`^blocks\\.(${ID})(?:\\.(\\w+))?$`);
const ITEM_PATH = new RegExp(`^blocks\\.(${ID})\\.items\\.(${ID})\\.(\\w+)$`);

const PAGE_PATH = new RegExp(`^pages\\.(${ID})(?:\\.(\\w+))?$`);

export function parseFieldPath(path: string): FieldAddress | null {
  const page = PAGE_PATH.exec(path);
  if (page) return { kind: 'page', pageId: page[1]!, leaf: page[2] ?? null };
  const item = ITEM_PATH.exec(path);
  if (item) return { kind: 'item', blockId: item[1]!, itemId: item[2]!, leaf: item[3]! };
  const block = BLOCK_PATH.exec(path);
  if (block && block[2] !== 'items') {
    return { kind: 'block', blockId: block[1]!, leaf: block[2] ?? null };
  }
  const [head, second] = path.split('.');
  if (head === 'legal' && second !== undefined) return { kind: 'legal', key: second };
  if (head !== undefined && SITE_KEYS.has(head)) return { kind: 'site', key: head };
  return null;
}

/** The block whose form holds `path`: page fields belong to the hero, contact data to contact. */
export function blockIdForPath(path: string, draft: SiteDraft): string | null {
  const address = parseFieldPath(path);
  if (!address || address.kind === 'legal' || address.kind === 'page') return null;
  if (address.kind === 'site') {
    const type =
      address.key === 'contact_email' || address.key === 'contact_phone' ? 'contact' : 'hero';
    return siteBlocksOf(draft.pages).find((block) => block.type === type)?.id ?? null;
  }
  return siteBlocksOf(draft.pages).some((block) => block.id === address.blockId)
    ? address.blockId
    : null;
}

const LEAF_LABELS: Record<string, string> = {
  site_title: 'Name',
  tagline: 'Tagline',
  profile_image: 'Profilbild',
  social_links: 'Soziale Netzwerke',
  contact_email: 'E-Mail',
  contact_phone: 'Telefon',
  title: 'Titel',
  content: 'Inhalt',
  subtitle: 'Untertitel',
  imageUrl: 'Bild',
  backgroundImageUrl: 'Hintergrundbild',
  text: 'Text',
  lead: 'Einleitung',
  claim: 'Spruch',
  claim2: 'Zeile 2',
  kicker: 'Dachzeile',
  greeting: 'Begrüßung',
  author: 'Name',
  role: 'Funktion',
  buttonLabel: 'Knopf',
  linkLabel: 'Link zu allen Artikeln',
  buttonUrl: 'Link des Knopfs',
  link: 'Link',
  instagramUsername: 'Instagram-Benutzername',
};

const LEGAL_LABELS: Record<string, string> = {
  name: 'Name',
  street: 'Straße',
  postal_code: 'Postleitzahl',
  city: 'Ort',
  email: 'E-Mail',
  phone: 'Telefon',
};

const PAGE_LEAF_LABELS: Record<string, string> = {
  slug: 'Pfad',
  title: 'Titel',
  hidden: 'Sichtbarkeit',
};

const ITEM_NOUN: Record<SiteCardType, string> = {
  themes: 'Thema',
  actions: 'Kachel',
  highlights: 'Kernpunkt',
  faq: 'Frage',
  milestones: 'Erfolg',
};

/** Where a leaf means something else in one card type than on the rest of the page. */
const ITEM_LEAF_LABELS: Partial<Record<SiteCardType, Record<string, string>>> = {
  actions: { text: 'Button-Text' },
};

/** The link list of a link page, in the words of its editor. */
const LINK_LEAF_LABELS: Record<string, string> = { text: 'Text', link: 'Adresse' };

/** A readable name for a publish issue: „Aktionen 2, Kachel 2: Link“. */
export function fieldLabel(path: string, draft: SiteDraft): string {
  const address = parseFieldPath(path);
  if (!address) return path;
  switch (address.kind) {
    case 'page': {
      const page = draft.pages.find((entry) => entry.id === address.pageId);
      const title = page?.title.trim();
      const head = title ? `Unterseite „${title}“` : 'Unterseite';
      const leaf = address.leaf === null ? null : (PAGE_LEAF_LABELS[address.leaf] ?? null);
      return leaf ? `${head}: ${leaf}` : head;
    }
    case 'legal':
      return `Impressum: ${LEGAL_LABELS[address.key] ?? address.key}`;
    case 'site': {
      const net = path.split('.')[1];
      if (address.key === 'social_links' && net !== undefined) return `Netzwerk: ${net}`;
      if (draft.format && address.key === 'tagline') return 'Funktion';
      return LEAF_LABELS[address.key] ?? path;
    }
    case 'block':
    case 'item': {
      const blocks = siteBlocksOf(draft.pages);
      const block = blocks.find((b) => b.id === address.blockId);
      if (!block) return path;
      if (draft.format && address.kind === 'item' && block.type === 'actions') {
        const index = block.items.findIndex((item) => item.id === address.itemId);
        const leaf = address.leaf === null ? null : LINK_LEAF_LABELS[address.leaf];
        return `Link ${index + 1}${leaf ? `: ${leaf}` : ''}`;
      }
      const sameType = blocks.filter((b) => b.type === block.type);
      const label = SITE_BLOCK_UI[block.type].label;
      let head = sameType.length > 1 ? `${label} ${sameType.indexOf(block) + 1}` : label;
      if (address.kind === 'item' && 'items' in block) {
        const index = block.items.findIndex((item) => item.id === address.itemId);
        if (index !== -1) head = `${head}, ${ITEM_NOUN[block.type]} ${index + 1}`;
      }
      const leaf =
        address.leaf === null
          ? null
          : ((address.kind === 'item' && 'items' in block
              ? ITEM_LEAF_LABELS[block.type]?.[address.leaf]
              : undefined) ??
            LEAF_LABELS[address.leaf] ??
            null);
      return leaf ? `${head}: ${leaf}` : head;
    }
  }
}
