import { isUnsplashPhotoUrl, type SiteImageFocus } from '@gruenerator/contracts';

export const SITE_IMAGE_WIDTHS = [400, 800, 1200, 2160] as const;
export type SiteImageWidth = (typeof SITE_IMAGE_WIDTHS)[number];
export type SiteImageSlot =
  | 'portrait'
  | 'heroBackdrop'
  | 'banner'
  | 'card'
  | 'cardHalf'
  | 'tile'
  | 'tileHalf'
  | 'backdrop'
  | 'aside'
  | 'cover'
  | 'inline';

const SIZEABLE_PATH =
  /^(\/api\/share\/[A-Za-z0-9_-]{6,128}\/preview|\/api\/image-picker\/stock-image\/[A-Za-z0-9._-]+)$/;

/** A width and format of an own image (our image route) or an Unsplash photo (its image CDN). */
export function sizedSrc(url: string, width: SiteImageWidth, format: 'webp' | 'avif'): string {
  if (isUnsplashPhotoUrl(url)) return `${url}&w=${width}&fm=${format}&q=75&fit=max`;
  const match = SIZEABLE_PATH.exec(url);
  return match ? `${match[1]}?w=${width}&fmt=${format}` : url;
}

const isSizeable = (url: string): boolean => SIZEABLE_PATH.test(url) || isUnsplashPhotoUrl(url);

export interface SiteImageAttrs {
  src: string;
  srcSet: string | null;
  sizes: string;
  width: number;
  height: number;
  loading: 'eager' | 'lazy';
  fetchPriority: 'high' | 'auto';
}

interface SlotSpec {
  widths: readonly SiteImageWidth[];
  src: SiteImageWidth;
  sizes: string;
  width: number;
  height: number;
  loading: 'eager' | 'lazy';
  fetchPriority: 'high' | 'auto';
}

const SLOTS: Record<SiteImageSlot, SlotSpec> = {
  portrait: {
    widths: [400, 800, 1200],
    src: 800,
    sizes: '(min-width: 64rem) 30rem, (min-width: 48rem) 42vw, 100vw',
    width: 800,
    height: 1000,
    loading: 'eager',
    fetchPriority: 'high',
  },
  // The portrait as the full-bleed hero: the largest image above the fold, so it loads first.
  heroBackdrop: {
    widths: [800, 1200, 2160],
    src: 1200,
    sizes: '100vw',
    width: 1200,
    height: 800,
    loading: 'eager',
    fetchPriority: 'high',
  },
  banner: {
    widths: [800, 1200, 2160],
    src: 1200,
    sizes: '100vw',
    width: 1200,
    height: 675,
    loading: 'lazy',
    fetchPriority: 'auto',
  },
  card: {
    widths: [400, 800],
    src: 800,
    sizes: '(min-width: 64rem) 22rem, (min-width: 48rem) 42vw, 85vw',
    width: 800,
    height: 500,
    loading: 'lazy',
    fetchPriority: 'auto',
  },
  tile: {
    widths: [400, 800],
    src: 800,
    sizes: '(min-width: 64rem) 22rem, (min-width: 40rem) 46vw, 100vw',
    width: 800,
    height: 1000,
    loading: 'lazy',
    fetchPriority: 'auto',
  },
  // The same cards and tiles in a grid of two (`columns: 2`): half the page wide from 64rem up.
  cardHalf: {
    widths: [400, 800],
    src: 800,
    sizes: '(min-width: 64rem) 32rem, (min-width: 48rem) 42vw, 85vw',
    width: 800,
    height: 500,
    loading: 'lazy',
    fetchPriority: 'auto',
  },
  tileHalf: {
    widths: [400, 800],
    src: 800,
    sizes: '(min-width: 64rem) 32rem, (min-width: 40rem) 46vw, 100vw',
    width: 800,
    height: 1000,
    loading: 'lazy',
    fetchPriority: 'auto',
  },
  // A text block's picture beside the text: two fifths of the page from tablet width up.
  aside: {
    widths: [400, 800, 1200],
    src: 800,
    sizes: '(min-width: 64rem) 26rem, (min-width: 48rem) 40vw, 100vw',
    width: 800,
    height: 600,
    loading: 'lazy',
    fetchPriority: 'auto',
  },
  // A blog article's title picture: wider than the text column, above the fold.
  cover: {
    widths: [800, 1200, 2160],
    src: 1200,
    sizes: '(min-width: 72rem) 65rem, 100vw',
    width: 1200,
    height: 525,
    loading: 'eager',
    fetchPriority: 'high',
  },
  // A picture inside an article's text: the width of the text column.
  inline: {
    widths: [400, 800, 1200],
    src: 800,
    sizes: '(min-width: 52rem) 47.5rem, 100vw',
    width: 800,
    height: 533,
    loading: 'lazy',
    fetchPriority: 'auto',
  },
  backdrop: {
    widths: [800, 1200, 2160],
    src: 1200,
    sizes: '100vw',
    width: 1200,
    height: 800,
    loading: 'lazy',
    fetchPriority: 'auto',
  },
};

export function siteImageAttrs(url: string, slot: SiteImageSlot): SiteImageAttrs | null {
  if (url === '') return null;
  const spec = SLOTS[slot];
  const sized = isSizeable(url);
  return {
    src: sizedSrc(url, spec.src, 'webp'),
    srcSet: sized ? spec.widths.map((w) => `${sizedSrc(url, w, 'webp')} ${w}w`).join(', ') : null,
    sizes: spec.sizes,
    width: spec.width,
    height: spec.height,
    loading: spec.loading,
    fetchPriority: spec.fetchPriority,
  };
}

export function focusClass(focus: SiteImageFocus | null | undefined): string {
  if (!focus || (focus.x === 50 && focus.y === 50)) return '';
  return `site-focus-${focus.x}-${focus.y}`;
}
