import { type SiteListItem } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { siteAddressLabel, siteEditorPath, siteLiveUrl, toSiteCard } from './siteCards';

const site = (over: Partial<SiteListItem> = {}): SiteListItem => ({
  id: 's1',
  subdomain: 'anna',
  site_title: 'Anna für Musterstadt',
  is_published: true,
  last_published: null,
  moderation: 'ok',
  updated_at: '2026-12-01T10:00:00.000Z',
  profile_image: 'https://example.org/anna.jpg',
  theme: null,
  preview: null,
  role: 'admin',
  group: null,
  is_creator: true,
  ...over,
});

describe('toSiteCard', () => {
  it('shows a site as a card with its address and last edit', () => {
    expect(toSiteCard(site(), 'https://grsites.de')).toEqual({
      id: 's1',
      title: 'Anna für Musterstadt',
      date: '2026-12-01T10:00:00.000Z',
      type: 'site',
      href: '/sites/anna',
      kindLabel: 'grsites.de/anna',
    });
  });

  it('names the project of a project site before the address', () => {
    const card = toSiteCard(site({ group: { id: 'g', name: 'KV Nord' } }), null);
    expect(card.kindLabel).toBe('KV Nord · anna');
  });
});

describe('siteAddressLabel', () => {
  it('drops the scheme and a trailing slash', () => {
    expect(siteAddressLabel('https://grsites.de/', 'anna')).toBe('grsites.de/anna');
    expect(siteAddressLabel(null, 'anna')).toBe('anna');
  });
});

describe('siteEditorPath', () => {
  it('encodes the address', () => {
    expect(siteEditorPath('anna maria')).toBe('/sites/anna%20maria');
  });
});

describe('siteLiveUrl', () => {
  it('is the public address of a published site only', () => {
    expect(siteLiveUrl(site(), 'https://grsites.de')).toBe('https://grsites.de/anna');
    expect(siteLiveUrl(site({ is_published: false }), 'https://grsites.de')).toBeNull();
    expect(siteLiveUrl(site({ moderation: 'hidden' }), 'https://grsites.de')).toBeNull();
    expect(siteLiveUrl(site(), null)).toBeNull();
  });
});
