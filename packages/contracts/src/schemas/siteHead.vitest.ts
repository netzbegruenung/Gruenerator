import { describe, expect, it } from 'vitest';

import { type SiteClaim } from './siteClaim.js';
import { heroLook, heroOf, heroOnPhoto, heroShowsClaim } from './siteHead.js';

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

  it('lies on the photo only in a photo look with a portrait', () => {
    expect(heroOnPhoto({ type: 'hero', layout: 'vollbild' }, true)).toBe(true);
    expect(heroOnPhoto({ type: 'hero', layout: 'karte' }, true)).toBe(true);
    expect(heroOnPhoto({ type: 'hero', layout: 'vollbild' }, false)).toBe(false);
    expect(heroOnPhoto({ type: 'hero' }, true)).toBe(false);
    expect(heroOnPhoto({ type: 'about', layout: 'vollbild' }, true)).toBe(false);
    expect(heroOnPhoto(undefined, true)).toBe(false);
  });

  it('shows the claim only on the photo and with text', () => {
    expect(heroShowsClaim({ type: 'hero', layout: 'karte', claim }, true)).toBe(true);
    expect(heroShowsClaim({ type: 'hero', layout: 'karte', claim }, false)).toBe(false);
    expect(heroShowsClaim({ type: 'hero', layout: 'portrait', claim }, true)).toBe(false);
    expect(heroShowsClaim({ type: 'hero', layout: 'karte' }, true)).toBe(false);
  });
});
