import { richTextDocFromPlainText } from './richtext.js';
import { formatBlockTypes, type SiteFormat } from './siteFormat.js';
import {
  defaultSiteBlock,
  type SiteBlock,
  type SiteListItem,
  type SiteSections,
  type SiteVariant,
} from './sites.js';

export interface SiteFormatContent {
  links?: readonly { title: string; link: string }[] | undefined;
  themes?: readonly { title: string; text: string }[] | undefined;
}

/**
 * What a new form starts with, for the overview, the chat and MCP: the hero every home page has,
 * plus the blocks its design draws, filled with nothing but the given content.
 */
export function newFormatSite(
  format: SiteFormat,
  content: SiteFormatContent,
  newId: () => string
): { theme: SiteVariant; sections: SiteSections } {
  const drawn = formatBlockTypes(format) ?? [];
  const blocks: SiteBlock[] = [defaultSiteBlock('hero', newId)];
  if (drawn.includes('actions')) {
    blocks.push({
      ...defaultSiteBlock('actions', newId),
      items: (content.links ?? []).map(({ title, link }) => ({
        id: newId(),
        imageUrl: '',
        text: title,
        link,
      })),
    });
  }
  if (drawn.includes('themes')) {
    blocks.push({
      ...defaultSiteBlock('themes', newId),
      items: (content.themes ?? []).map(({ title, text }) => ({
        id: newId(),
        imageUrl: '',
        title,
        content: richTextDocFromPlainText(text),
      })),
    });
  }
  return {
    theme: format.kind === 'links' && format.design === 'plakat' ? 'leuchtend' : 'hell',
    sections: { format, pages: [{ id: newId(), slug: '', title: '', blocks }] },
  };
}

/** The site whose articles a new link page shows: the only editable one that has any. */
export function defaultPostsFrom(sites: readonly SiteListItem[]): string | undefined {
  const sources = sites.filter((site) => site.has_posts && site.role !== 'viewer');
  return sources.length === 1 ? sources[0]?.id : undefined;
}
