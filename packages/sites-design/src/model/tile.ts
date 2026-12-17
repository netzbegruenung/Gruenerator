import {
  heroBackdrop,
  isPhotoHeroLayout,
  type SiteGroundBlock,
  type SiteSummary,
  type SupportedLocale,
} from '@gruenerator/contracts';

import { SWATCH_PALETTES } from './swatches.js';

export interface SiteTileCover {
  /** The image the page head shows; null when it shows none. */
  photo: string | null;
  /** A calm plain ground: behind the photo while it loads, alone without one. */
  ground: string;
}

/** The image on top of the home page: the head's photo or portrait, else a banner up there. */
function headImage(blocks: readonly SiteGroundBlock[], portrait: string): string | null {
  const top = blocks.find((block) => !block.hidden);
  if (top?.type === 'hero') {
    if (isPhotoHeroLayout(top.layout)) return heroBackdrop(portrait);
    return portrait || null;
  }
  if (top?.type === 'heroImage') return top.imageUrl || null;
  return null;
}

/**
 * What the overview tile shows of a site, for web and app alike: the image of its page head,
 * cropped to the tile, or a quiet ground in the country's palette when the head has none. Not the
 * page itself: a miniature of every band, or the live page scaled down, made the list restless.
 */
export function siteTileCover(
  site: Pick<SiteSummary, 'profile_image' | 'preview'>,
  locale: SupportedLocale
): SiteTileCover {
  const palette = SWATCH_PALETTES[locale];
  return {
    photo: headImage(site.preview?.blocks ?? [], site.profile_image ?? ''),
    ground: locale === 'de-AT' ? palette.tint : palette.surface,
  };
}
