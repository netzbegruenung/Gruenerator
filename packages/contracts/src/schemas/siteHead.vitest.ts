import { describe, expect, it } from 'vitest';

import { type SiteClaim } from './siteClaim.js';
import {
  HERO_FALLBACK_BACKDROP,
  heroBackdrop,
  heroLook,
  heroOf,
  heroOnPhoto,
  heroShowsClaim,
} from './siteHead.js';

const claim: SiteClaim = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mutig voran' }] }],
};

describe('page head', () => {
  it('finds the head among the blocks', () => {
    const blocks = [
      { id: 'a', type: 'about' },
      { id: 'h', type: 'hero' },
    ];
    expect(heroOf(blocks)?.id).toBe('h');
    expect(heroOf([{ id: 'a', type: 'about' }])).toBeUndefined();
  });

  it('reads a head without layout as portrait', () => {
    expect(heroLook({})).toBe('portrait');
    expect(heroLook({ layout: 'karte' })).toBe('karte');
  });

  it('lies on the photo in a photo look, with or without an own portrait', () => {
    expect(heroOnPhoto({ type: 'hero', layout: 'vollbild' })).toBe(true);
    expect(heroOnPhoto({ type: 'hero', layout: 'karte' })).toBe(true);
    expect(heroOnPhoto({ type: 'hero' })).toBe(false);
    expect(heroOnPhoto({ type: 'about', layout: 'vollbild' })).toBe(false);
    expect(heroOnPhoto(undefined)).toBe(false);
  });

  it('falls back to the stock photo without a portrait', () => {
    expect(heroBackdrop('/own.jpg')).toBe('/own.jpg');
    expect(heroBackdrop('')).toBe(HERO_FALLBACK_BACKDROP);
  });

  it('shows the claim only on the photo and with text', () => {
    expect(heroShowsClaim({ type: 'hero', layout: 'karte', claim })).toBe(true);
    expect(heroShowsClaim({ type: 'hero', layout: 'portrait', claim })).toBe(false);
    expect(heroShowsClaim({ type: 'hero', layout: 'karte' })).toBe(false);
  });
});
