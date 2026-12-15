import { type SiteBlock } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { blockGrounds, blockOnPhoto, joinedToAbove } from './grounds.js';

const grounds = (blocks: SiteBlock[], locale: 'de-DE' | 'de-AT' = 'de-DE') => [
  ...blockGrounds(blocks, 'dunkel', locale, false).values(),
];

describe('blockGrounds with a chosen background', () => {
  it('takes the chosen background over the variant, per country', () => {
    const blocks = [
      { id: 'h', type: 'hero' },
      { id: 'a', type: 'about', background: 'hell' },
    ] as SiteBlock[];
    // Variant dunkel puts about on paper; "hell" is cream in Germany, the tint in Austria.
    expect(grounds(blocks)).toEqual(['deep', 'surface']);
    expect(grounds(blocks, 'de-AT')).toEqual(['deep', 'tint']);
  });

  it('keeps a chosen background as chosen, also next to the same choice', () => {
    const blocks = [
      { id: 'h', type: 'hero', background: 'dunkel' },
      { id: 'a', type: 'about', background: 'dunkel' },
    ] as SiteBlock[];
    expect(grounds(blocks)).toEqual(['deep', 'deep']);
  });

  it('moves the automatic block above aside instead of the chosen one', () => {
    const blocks = [
      { id: 'h', type: 'hero' },
      { id: 'a', type: 'about', background: 'dunkel' },
    ] as SiteBlock[];
    expect(grounds(blocks)).toEqual(['deeper', 'deep']);
  });

  it('moves an automatic block aside from a chosen background below it', () => {
    // dunkel: themes sits on surface; about below is chosen as cream (surface) too.
    const blocks = [
      { id: 'h', type: 'hero' },
      { id: 't', type: 'themes', items: [] },
      { id: 'a', type: 'about', background: 'hell' },
    ] as SiteBlock[];
    expect(grounds(blocks)).toEqual(['deep', 'paper', 'surface']);
  });

  it('keeps the block above apart when both sides cannot be', () => {
    // about is paper; above is paper, below chosen cream: Germany has no third light ground.
    const blocks = [
      { id: 'h', type: 'hero', background: 'weiss' },
      { id: 'a', type: 'about' },
      { id: 't', type: 'themes', items: [], background: 'hell' },
    ] as SiteBlock[];
    expect(grounds(blocks)).toEqual(['paper', 'surface', 'surface']);
  });

  it('ignores hidden blocks as the neighbour below', () => {
    const blocks = [
      { id: 'h', type: 'hero' },
      { id: 't', type: 'themes', items: [] },
      { id: 'x', type: 'about', hidden: true, background: 'hell' },
    ] as SiteBlock[];
    expect(grounds(blocks)).toEqual(['deep', 'surface', 'surface']);
  });

  it('takes a contact with only a chosen colour on that ground, an automatic one on the variant', () => {
    const blocks = [
      { id: 'h', type: 'hero' },
      { id: 'c', type: 'contact', title: '', backgroundImageUrl: '', background: 'weiss' },
      { id: 'a', type: 'about' },
    ] as SiteBlock[];
    expect(grounds(blocks)).toEqual(['deep', 'paper', 'surface']);
    const auto = [
      { id: 'h', type: 'hero' },
      { id: 'c', type: 'contact', title: '', backgroundImageUrl: '' },
    ] as SiteBlock[];
    expect(grounds(auto)).toEqual(['deep', 'deeper']);
  });

  it('lets a photo win over the chosen background', () => {
    const contact = {
      id: 'c',
      type: 'contact',
      title: '',
      backgroundImageUrl: 'https://example.org/a.jpg',
      background: 'weiss',
    } as SiteBlock;
    expect(blockOnPhoto(contact, false)).toBe(true);
    expect(grounds([{ id: 'h', type: 'hero' } as SiteBlock, contact])).toEqual(['deep', 'photo']);
    // A banner without its image takes the chosen background instead of the deep green.
    const banner = { id: 'b', type: 'heroImage', imageUrl: '', background: 'hell' } as SiteBlock;
    expect(blockOnPhoto(banner, false)).toBe(false);
    expect(grounds([{ id: 'h', type: 'hero' } as SiteBlock, banner])).toEqual(['deep', 'surface']);
  });

  it('treats the full-bleed hero as a photo only with a portrait', () => {
    const hero = { id: 'h', type: 'hero', layout: 'vollbild', background: 'hell' } as SiteBlock;
    expect(blockOnPhoto(hero, true)).toBe(true);
    expect(blockOnPhoto(hero, false)).toBe(false);
    expect(grounds([hero])).toEqual(['surface']);
  });

  it('treats the card hero like the full-bleed one', () => {
    const hero = { id: 'h', type: 'hero', layout: 'karte' } as SiteBlock;
    expect(blockOnPhoto(hero, true)).toBe(true);
    expect(blockOnPhoto(hero, false)).toBe(false);
    expect(grounds([hero])).toEqual(['deep']);
  });
});

describe('text that flows on', () => {
  it('keeps the ground of a text block right above, so the text reads as one', () => {
    const blocks = [
      { id: 'h', type: 'hero' },
      { id: 't1', type: 'text' },
      { id: 't2', type: 'text' },
      { id: 'q', type: 'quote' },
    ] as SiteBlock[];
    expect(grounds(blocks)).toEqual(['deep', 'paper', 'paper', 'surface']);
  });

  it('follows a chosen background of the text above', () => {
    const blocks = [
      { id: 't1', type: 'text', background: 'hell' },
      { id: 't2', type: 'text' },
    ] as SiteBlock[];
    expect(grounds(blocks)).toEqual(['surface', 'surface']);
  });

  it('skips hidden blocks between two texts', () => {
    const blocks = [
      { id: 't1', type: 'text' },
      { id: 'x', type: 'quote', hidden: true },
      { id: 't2', type: 'text' },
    ] as SiteBlock[];
    const map = blockGrounds(blocks, 'dunkel', 'de-DE', false);
    expect([map.get('t1'), map.get('t2')]).toEqual(['paper', 'paper']);
  });
});

describe('joinedToAbove', () => {
  const joined = (blocks: SiteBlock[]) => [
    ...joinedToAbove(blocks, blockGrounds(blocks, 'dunkel', 'de-DE', false)),
  ];

  it('joins a block to the shown block above when both stand on the same ground', () => {
    const blocks = [
      { id: 'h', type: 'hero' },
      { id: 't1', type: 'text' },
      { id: 'x', type: 'faq', hidden: true },
      { id: 't2', type: 'text' },
      { id: 'q', type: 'quote' },
    ] as SiteBlock[];
    expect(joined(blocks)).toEqual(['t2']);
  });

  it('joins blocks the person put on the same background', () => {
    const blocks = [
      { id: 'a', type: 'about', background: 'dunkel' },
      { id: 'f', type: 'faq', background: 'dunkel' },
    ] as SiteBlock[];
    expect(joined(blocks)).toEqual(['f']);
  });

  it('never joins photos or hidden blocks', () => {
    const blocks = [
      { id: 'b1', type: 'heroImage', imageUrl: 'https://x/1.jpg' },
      { id: 'b2', type: 'heroImage', imageUrl: 'https://x/2.jpg' },
      { id: 't1', type: 'text' },
      { id: 't2', type: 'text', hidden: true },
    ] as SiteBlock[];
    expect(joined(blocks)).toEqual([]);
  });
});
