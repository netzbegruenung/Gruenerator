import { HERO_FALLBACK_BACKDROP, type SiteGroundBlock } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { SWATCH_PALETTES } from './swatches.js';
import { siteTileCover } from './tile.js';

const site = (profile_image: string | null, ...blocks: SiteGroundBlock[]) => ({
  profile_image,
  preview: blocks.length > 0 ? { tagline: '', claim: '', blocks } : null,
});

describe('siteTileCover', () => {
  it('shows the photo a full-photo head lies on, the stock photo without a portrait', () => {
    const hero: SiteGroundBlock = { id: 'h', type: 'hero', layout: 'vollbild' };
    expect(siteTileCover(site('/anna.jpg', hero), 'de-DE').photo).toBe('/anna.jpg');
    expect(siteTileCover(site(null, hero), 'de-DE').photo).toBe(HERO_FALLBACK_BACKDROP);
  });

  it('shows the portrait of a portrait head, and nothing without one', () => {
    const hero: SiteGroundBlock = { id: 'h', type: 'hero', layout: 'portrait' };
    expect(siteTileCover(site('/anna.jpg', hero), 'de-DE').photo).toBe('/anna.jpg');
    expect(siteTileCover(site(null, hero), 'de-DE').photo).toBeNull();
  });

  it('takes a banner on top, but no image further down the page', () => {
    const banner: SiteGroundBlock = { id: 'b', type: 'heroImage', imageUrl: '/banner.jpg' };
    const contact: SiteGroundBlock = { id: 'c', type: 'contact', backgroundImageUrl: '/k.jpg' };
    expect(siteTileCover(site(null, banner, contact), 'de-DE').photo).toBe('/banner.jpg');
    expect(siteTileCover(site(null, contact, banner), 'de-DE').photo).toBeNull();
  });

  it('skips a hidden head', () => {
    const cover = siteTileCover(
      site('/anna.jpg', { id: 'h', type: 'hero', hidden: true }, { id: 'c', type: 'contact' }),
      'de-DE'
    );
    expect(cover.photo).toBeNull();
  });

  it('lays a quiet ground in the country palette', () => {
    expect(siteTileCover(site(null), 'de-DE').ground).toBe(SWATCH_PALETTES['de-DE'].surface);
    expect(siteTileCover(site(null), 'de-AT').ground).toBe(SWATCH_PALETTES['de-AT'].tint);
  });
});
