import { type SiteGroundBlock } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { initialsOf, siteTilePreview } from './tile.js';

const site = (over: Partial<Parameters<typeof siteTilePreview>[0]> = {}) => ({
  site_title: 'Anna für Musterstadt',
  profile_image: null,
  theme: null,
  preview: null,
  ...over,
});

const blocks = (...list: SiteGroundBlock[]) => ({ tagline: '', claim: '', blocks: list });

describe('siteTilePreview', () => {
  it('draws the standard layout with initials when nothing is stored', () => {
    const tile = siteTilePreview(site(), 'de-DE');
    expect(tile.header.key).toBe('header');
    expect(tile.bands.at(-1)?.key).toBe('footer');
    expect(tile.bands.filter((b) => b.hero)).toHaveLength(1);
    expect(tile.heroText).toBe('Anna für Musterstadt');
    expect(tile.tagline).toBeNull();
    expect(tile.portrait).toEqual({ kind: 'initials', text: 'AM' });
  });

  it('follows the stored blocks, leaves hidden ones out and shows the tagline', () => {
    const tile = siteTilePreview(
      site({
        profile_image: 'https://example.org/anna.jpg',
        preview: {
          ...blocks(
            { id: 'h', type: 'hero' },
            { id: 'x', type: 'faq', hidden: true },
            { id: 'c', type: 'contact' }
          ),
          tagline: 'Für ein grünes Musterstadt',
        },
      }),
      'de-DE'
    );
    expect(tile.bands.map((b) => b.key)).toEqual(['h', 'c', 'footer']);
    expect(tile.tagline).toBe('Für ein grünes Musterstadt');
    expect(tile.portrait).toEqual({ kind: 'photo', url: 'https://example.org/anna.jpg' });
  });

  it('puts the claim on a full-photo hero and drops the portrait circle', () => {
    const tile = siteTilePreview(
      site({
        profile_image: 'https://example.org/anna.jpg',
        preview: { ...blocks({ id: 'h', type: 'hero', layout: 'vollbild' }), claim: 'Mutig.' },
      }),
      'de-DE'
    );
    const hero = tile.bands.find((b) => b.hero);
    expect(hero?.ground).toBe('photo');
    expect(hero?.photo).toBe('https://example.org/anna.jpg');
    expect(tile.heroText).toBe('Mutig.');
    expect(tile.tagline).toBeNull();
    expect(tile.portrait).toBeNull();
  });
});

describe('initialsOf', () => {
  it('takes the first and last word', () => {
    expect(initialsOf('Anna Maria Muster')).toBe('AM');
    expect(initialsOf('  anna ')).toBe('A');
    expect(initialsOf('')).toBe('');
  });
});
