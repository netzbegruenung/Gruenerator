import { type SitePage } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { DEFAULT_SITE_DESIGN, withSiteDesign } from './siteDesign';

const home: SitePage = {
  id: 'start',
  slug: '',
  title: '',
  blocks: [
    { id: 'hero', type: 'hero' },
    { id: 'kontakt', type: 'contact', title: 'Kontakt', backgroundImageUrl: '' },
  ],
};
const further: SitePage = { id: 'themen', slug: 'themen', title: 'Themen', blocks: [] };
const ids = () => 'neu';

describe('withSiteDesign', () => {
  it('sets the hero layout and adds no blog by default', () => {
    const [page] = withSiteDesign([home], DEFAULT_SITE_DESIGN, ids);
    expect(page?.blocks).toEqual([
      { id: 'hero', type: 'hero', layout: 'portrait' },
      { id: 'kontakt', type: 'contact', title: 'Kontakt', backgroundImageUrl: '' },
    ]);
  });

  it('puts „Neueste Artikel“ before the contact block, as cards', () => {
    const [page] = withSiteDesign([home], { heroLayout: 'vollbild', blog: 'cards' }, ids);
    expect(page?.blocks.map((b) => b.type)).toEqual(['hero', 'posts', 'contact']);
    expect(page?.blocks[0]).toMatchObject({ layout: 'vollbild' });
    expect(page?.blocks[1]).toEqual({
      id: 'neu',
      type: 'posts',
      title: 'Neueste Artikel',
      count: 3,
    });
  });

  it('adds the list with two columns, at the end without a contact block', () => {
    const noContact = { ...home, blocks: [home.blocks[0]!] };
    const [page] = withSiteDesign([noContact], { heroLayout: 'karte', blog: 'list' }, ids);
    expect(page?.blocks.map((b) => b.type)).toEqual(['hero', 'posts']);
    expect(page?.blocks[1]).toMatchObject({ type: 'posts', columns: 2 });
  });

  it('keeps an existing posts block and leaves further pages alone', () => {
    const withPosts = {
      ...home,
      blocks: [
        ...home.blocks,
        { id: 'alt', type: 'posts' as const, title: 'Blog', count: 6 as const },
      ],
    };
    const pages = withSiteDesign(
      [withPosts, further],
      { heroLayout: 'portrait', blog: 'list' },
      ids
    );
    expect(pages[0]?.blocks.filter((b) => b.type === 'posts')).toEqual([
      { id: 'alt', type: 'posts', title: 'Blog', count: 6 },
    ]);
    expect(pages[1]).toBe(further);
  });
});
