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

/**
 * The photo of a full-photo head without an own portrait: a sunflower field at sunset from the
 * stock library (Unsplash licence, served by our image route like every stock pick). It counts as
 * the portrait wherever the page asks whether the head lies on a photo.
 */
export const HERO_FALLBACK_BACKDROP =
  '/api/image-picker/stock-image/mike-marrah-vKNjdRBqep0-unsplash.jpg';

/** The photo a full-photo head shows: the portrait, else the stock photo. */
export function heroBackdrop(profileImage: string): string {
  return profileImage !== '' ? profileImage : HERO_FALLBACK_BACKDROP;
}

/**
 * The photo fills the head (Vollbild or Karte), the own portrait or the stock photo: the site
 * header lies over it.
 */
export function heroOnPhoto(block: HeadLike | undefined): boolean {
  return block?.type === 'hero' && isPhotoHeroLayout(block.layout);
}

/**
 * The claim replaces greeting and tagline: a head on the photo with a claim to show, in either
 * line.
 */
export function heroShowsClaim(
  block: (HeadLike & { claim?: SiteClaim | undefined; claim2?: SiteClaim | undefined }) | undefined
): boolean {
  return heroOnPhoto(block) && (claimText(block?.claim) !== '' || claimText(block?.claim2) !== '');
}
