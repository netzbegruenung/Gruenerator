import { defaultSiteBlock, type SiteHeroLayout, type SitePage } from './sites.js';

export const BLOG_DESIGNS = [
  { value: 'none', label: 'Ohne Blog' },
  { value: 'cards', label: 'Blog als Karten' },
  { value: 'list', label: 'Blog als Liste' },
] as const;
export type BlogDesign = (typeof BLOG_DESIGNS)[number]['value'];

/** What the person chose for the look of a new site: the top and whether it has a blog. */
export interface SiteDesign {
  heroLayout: SiteHeroLayout;
  blog: BlogDesign;
}

export const DEFAULT_SITE_DESIGN: SiteDesign = { heroLayout: 'portrait', blog: 'none' };

/**
 * Shared by the create flow in the editor and the chat tool `site_anlegen`, so a site looks the
 * same whichever way it was made.
 *
 * The home page with the chosen design: the hero in its layout and, with a blog, „Neueste
 * Artikel“ before the contact block (at the end without one). A page that already has the block
 * keeps it. Further pages are left as they are.
 */
export function withSiteDesign(
  pages: readonly SitePage[],
  design: SiteDesign,
  newId: () => string = () => crypto.randomUUID()
): SitePage[] {
  const [home, ...further] = pages;
  if (!home) return [...pages];
  const blocks = home.blocks.map((block) =>
    block.type === 'hero' ? { ...block, layout: design.heroLayout } : block
  );
  if (design.blog !== 'none' && !blocks.some((block) => block.type === 'posts')) {
    const posts = {
      ...defaultSiteBlock('posts', newId),
      ...(design.blog === 'list' ? { columns: 2 as const } : {}),
    };
    const contact = blocks.findIndex((block) => block.type === 'contact');
    blocks.splice(contact === -1 ? blocks.length : contact, 0, posts);
  }
  return [{ ...home, blocks }, ...further];
}
