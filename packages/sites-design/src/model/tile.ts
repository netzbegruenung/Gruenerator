import {
  defaultSiteBlocks,
  isPhotoHeroLayout,
  readSiteVariant,
  type SiteGroundBlock,
  type SiteSummary,
  type SupportedLocale,
} from '@gruenerator/contracts';

import { variantPreview, type PreviewBand } from './swatches.js';

// Sites without stored sections (none from the editor) draw the standard layout.
let previewIds = 0;
const DEFAULT_BLOCKS = defaultSiteBlocks(() => `preview-${previewIds++}`);

export interface SiteTileBand extends PreviewBand {
  /** The photo this band stands on, as the page draws it; null for a plain ground. */
  photo: string | null;
  /** The hero band carries the text and the portrait. */
  hero: boolean;
}

export interface SiteTilePreview {
  header: PreviewBand;
  /** Every band below the header, the footer last. */
  bands: SiteTileBand[];
  /** Big text of the hero: the claim on a photo hero, otherwise the site's name. */
  heroText: string;
  /** Small line under it; null draws placeholder lines instead. */
  tagline: string | null;
  /** Beside the hero text: the photo, initials without one, nothing on a photo hero. */
  portrait: { kind: 'photo'; url: string } | { kind: 'initials'; text: string } | null;
}

/** Up to two initials for the portrait circle of a site without a photo. */
export function initialsOf(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters
    .map((word) => Array.from(word ?? '')[0] ?? '')
    .join('')
    .toUpperCase();
}

function bandPhoto(block: SiteGroundBlock | undefined, portrait: string): string | null {
  if (block?.type === 'hero') return portrait || null;
  if (block?.type === 'contact') return block.backgroundImageUrl || null;
  if (block?.type === 'heroImage') return block.imageUrl || null;
  return null;
}

/**
 * What the overview tile shows of a site, for web and app alike: the home page's shown blocks in
 * their real order and colours as last published, and what the hero says. Renderers only paint.
 */
export function siteTilePreview(
  site: Pick<SiteSummary, 'site_title' | 'profile_image' | 'theme' | 'preview'>,
  locale: SupportedLocale
): SiteTilePreview {
  const portrait = site.profile_image ?? '';
  const blocks: readonly SiteGroundBlock[] = site.preview?.blocks ?? DEFAULT_BLOCKS;
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const heroBlock = blocks.find((block) => block.type === 'hero' && !block.hidden);
  const [header, ...rest] = variantPreview(
    blocks,
    portrait !== '',
    readSiteVariant(site.theme),
    locale
  );
  const bands = rest.map((band) => ({
    ...band,
    photo: band.ground === 'photo' ? bandPhoto(byId.get(band.key), portrait) : null,
    hero: band.key === heroBlock?.id,
  }));

  const heroBand = bands.find((band) => band.hero);
  const onPhoto = heroBand?.ground === 'photo';
  const claim = site.preview?.claim ?? '';
  const tagline = site.preview?.tagline ?? '';
  const showsClaim = onPhoto && claim !== '';
  const showsPortrait = !onPhoto && !isPhotoHeroLayout(heroBlock?.layout);

  return {
    // variantPreview always paints the header first.
    header: header as PreviewBand,
    bands,
    heroText: showsClaim ? claim : site.site_title,
    tagline: !showsClaim && tagline !== '' ? tagline : null,
    portrait: !showsPortrait
      ? null
      : portrait
        ? { kind: 'photo', url: portrait }
        : { kind: 'initials', text: initialsOf(site.site_title) },
  };
}
