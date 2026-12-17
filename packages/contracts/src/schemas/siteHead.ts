import { claimText, type SiteClaim } from './siteClaim.js';
import { DEFAULT_SITE_HERO_LAYOUT, isPhotoHeroLayout, type SiteHeroLayout } from './sites.js';

/**
 * The page head (`hero`): one per site, on top of the home page. Its look is the block's `layout`;
 * name, tagline and portrait are site fields. Every reader asks these questions here, so the page,
 * the overview tile, the document head and the editor cannot drift apart.
 */
interface HeadLike {
  type: string;
  layout?: SiteHeroLayout | undefined;
}

/** The head among a page's blocks. Only the home page has one. */
export function heroOf<B extends { type: string }>(
  blocks: readonly B[]
): (B & { type: 'hero' }) | undefined {
  return blocks.find((block): block is B & { type: 'hero' } => block.type === 'hero');
}

/** The head's look; absent means portrait. */
export function heroLook(block: { layout?: SiteHeroLayout | undefined }): SiteHeroLayout {
  return block.layout ?? DEFAULT_SITE_HERO_LAYOUT;
}

/** The portrait fills the head (full photo or card): the site header lies over it. */
export function heroOnPhoto(block: HeadLike | undefined, hasPortrait: boolean): boolean {
  return block?.type === 'hero' && isPhotoHeroLayout(block.layout) && hasPortrait;
}

/** The claim replaces greeting and tagline: a head on the photo with a claim to show. */
export function heroShowsClaim(
  block: (HeadLike & { claim?: SiteClaim | undefined }) | undefined,
  hasPortrait: boolean
): boolean {
  return heroOnPhoto(block, hasPortrait) && claimText(block?.claim) !== '';
}
