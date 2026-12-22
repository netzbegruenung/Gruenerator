import {
  completeSocialLink,
  isRichTextDocEmpty,
  type PublishedSiteSnapshot,
  type SiteBlock,
  type SiteBlockType,
  sitesSocialPlatformSchema,
} from '@gruenerator/contracts';

import { safeHref, telHref } from './links.js';
import { resolveLink, sitePageOf } from './pages.js';

export type SiteRenderMode = 'public' | 'preview';

/** The anchor of the first block of a type; later ones get `-2`, `-3`. */
export const SECTION_ANCHORS: Record<SiteBlockType, string> = {
  hero: 'start',
  about: 'ueber-mich',
  text: 'text',
  quote: 'zitat',
  callout: 'aufruf',
  highlights: 'kernpunkte',
  faq: 'fragen',
  milestones: 'erfolge',
  heroImage: 'botschaft',
  themes: 'themen',
  actions: 'mitmachen',
  socialFeed: 'instagram',
  contact: 'kontakt',
  posts: 'artikel',
  chat: 'frag-mich',
};

/** A key point or milestone the public page shows: one with a title or a sentence. */
export const hasCardText = (item: { title: string; text: string }): boolean =>
  item.title.trim() !== '' || item.text.trim() !== '';

/** A question the public page shows: an answer without its question would be a riddle. */
export const hasQuestion = (item: { title: string }): boolean => item.title.trim() !== '';

/** Stands in for the real paths: only whether a link resolves matters here, not where to. */
const PAGE_LINK_PROBE = { home: '/', page: () => '/' };

export function isBlockEmpty(block: SiteBlock, snapshot: PublishedSiteSnapshot): boolean {
  switch (block.type) {
    case 'hero':
      return false;
    case 'about':
      return block.title.trim() === '' && isRichTextDocEmpty(block.content);
    case 'text':
      return (
        block.title.trim() === '' && block.lead.trim() === '' && isRichTextDocEmpty(block.content)
      );
    case 'quote':
      return block.text.trim() === '';
    case 'callout':
      return (
        block.title.trim() === '' &&
        block.text.trim() === '' &&
        (block.buttonLabel.trim() === '' ||
          resolveLink(block.buttonUrl, snapshot, PAGE_LINK_PROBE) === null)
      );
    case 'heroImage':
      return block.imageUrl === '' && block.title.trim() === '';
    case 'themes':
    case 'actions':
      return block.items.length === 0;
    case 'highlights':
    case 'milestones':
      return !block.items.some(hasCardText);
    case 'faq':
      return !block.items.some(hasQuestion);
    case 'socialFeed':
      return !block.instagramUsername;
    // Whether there are articles is not in the snapshot: `renderSitePage` drops an empty one.
    case 'posts':
      return false;
    // Whether the Chatbot answers is not in the snapshot either: `renderSitePage` drops the block.
    case 'chat':
      return false;
    case 'contact':
      return (
        safeHref(`mailto:${snapshot.contact_email.trim()}`) === null &&
        telHref(snapshot.contact_phone) === null &&
        !sitesSocialPlatformSchema.options.some((platform) => {
          const link = snapshot.social_links[platform];
          return link !== undefined && safeHref(completeSocialLink(platform, link)) !== null;
        })
      );
  }
}

/**
 * The blocks the page shows, in list order. The public page skips empty ones; the preview keeps
 * them as placeholders. A hidden block only reaches the snapshot for the editor canvas, which
 * keeps it (marked) so it can be selected and shown again. `pageId` picks the page (default: the
 * home page).
 */
export function visibleBlocks(
  snapshot: PublishedSiteSnapshot,
  mode: SiteRenderMode,
  editing = false,
  pageId?: string
): SiteBlock[] {
  return sitePageOf(snapshot, pageId).blocks.filter((block) => {
    if (block.type === 'hero') return true;
    if (block.hidden) return editing;
    return mode === 'preview' || !isBlockEmpty(block, snapshot);
  });
}

/** Anchor per block id: the type's anchor for its first block, numbered for the next ones. */
export function blockAnchors(blocks: readonly SiteBlock[]): Map<string, string> {
  const seen = new Map<SiteBlockType, number>();
  const anchors = new Map<string, string>();
  for (const block of blocks) {
    const n = (seen.get(block.type) ?? 0) + 1;
    seen.set(block.type, n);
    const base = SECTION_ANCHORS[block.type];
    anchors.set(block.id, n === 1 ? base : `${base}-${n}`);
  }
  return anchors;
}
