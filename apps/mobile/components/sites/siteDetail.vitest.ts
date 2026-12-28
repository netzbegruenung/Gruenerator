import { SITE_HANDLE_MESSAGES, type SiteListItem } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { addressProblem, publishOutcome, siteDetailSections, siteStatusLabel } from './siteDetail';

const site = (over: Partial<SiteListItem> = {}): SiteListItem => ({
  id: 's1',
  subdomain: 'anna',
  site_title: 'Anna',
  is_published: false,
  last_published: null,
  moderation: 'ok',
  updated_at: '2026-12-13T10:00:00.000Z',
  profile_image: null,
  theme: null,
  preview: null,
  role: 'admin',
  group: null,
  is_creator: true,
  ...over,
});

describe('siteDetailSections', () => {
  it('gives admins of a personal site everything', () => {
    expect(siteDetailSections(site())).toEqual(['publish', 'address', 'share', 'domain', 'delete']);
  });

  it('gives admins of a project site the same sections', () => {
    expect(siteDetailSections(site({ group: { id: 'g', name: 'KV' } }))).toEqual([
      'publish',
      'address',
      'share',
      'domain',
      'delete',
    ]);
  });

  it('gives editors and viewers nothing to manage', () => {
    expect(siteDetailSections(site({ role: 'editor' }))).toEqual([]);
    expect(siteDetailSections(site({ role: 'viewer' }))).toEqual([]);
  });
});

describe('publishOutcome', () => {
  it('reads a 200 as published', () => {
    expect(publishOutcome({ status: 200, body: {} })).toEqual({ kind: 'ok' });
  });

  it('lists what is missing', () => {
    const body = {
      error: 'Die Website ist noch nicht fertig',
      issues: [
        { path: 'legal.name', message: 'Im Impressum fehlt dein Name.' },
        { path: 'blocks.0', message: 'Ein Baustein ist leer.' },
      ],
    };
    expect(publishOutcome({ status: 422, body })).toEqual({
      kind: 'not_ready',
      messages: ['Im Impressum fehlt dein Name.', 'Ein Baustein ist leer.'],
    });
  });

  it('falls back to the error when no issue came along', () => {
    const body = { error: 'Die Website ist noch nicht fertig', issues: [] };
    expect(publishOutcome({ status: 422, body })).toEqual({
      kind: 'not_ready',
      messages: ['Die Website ist noch nicht fertig'],
    });
  });

  it('tells an unavailable editor service apart', () => {
    expect(publishOutcome({ status: 503, body: { error: 'Gerade nicht erreichbar' } })).toEqual({
      kind: 'unavailable',
      message: 'Gerade nicht erreichbar',
    });
  });

  it('reads anything else as failed', () => {
    expect(publishOutcome({ status: 500, body: { error: 'x' } })).toEqual({ kind: 'failed' });
    expect(publishOutcome({ status: 422, body: 'nonsense' })).toEqual({ kind: 'failed' });
  });
});

describe('addressProblem', () => {
  it('says nothing while the address is unchanged', () => {
    expect(addressProblem('anna', 'anna', null)).toBeNull();
  });

  it('checks the format before asking the server', () => {
    expect(addressProblem('a', 'anna', null)).toBe(SITE_HANDLE_MESSAGES.invalid);
  });

  it('names reserved and taken addresses', () => {
    expect(addressProblem('admin', 'anna', { available: false, reason: 'reserved' })).toBe(
      SITE_HANDLE_MESSAGES.reserved
    );
    expect(addressProblem('bernd', 'anna', { available: false })).toBe(SITE_HANDLE_MESSAGES.taken);
  });

  it('accepts a free address', () => {
    expect(addressProblem('anna-neu', 'anna', { available: true })).toBeNull();
  });
});

describe('siteStatusLabel', () => {
  const base = {
    moderation: 'ok' as const,
    is_published: true,
    last_published: '2026-12-10T09:00:00.000Z',
  };

  it('says since when a published site is live', () => {
    expect(siteStatusLabel(base)).toBe('Live seit 10. Dez.');
  });

  it('names open changes only on a published site', () => {
    expect(siteStatusLabel(base, true)).toBe('Live, Änderungen offen');
    expect(siteStatusLabel({ ...base, is_published: false }, true)).toBe('Entwurf');
  });

  it('falls back to the status name for drafts, hidden sites and a missing date', () => {
    expect(siteStatusLabel({ ...base, is_published: false })).toBe('Entwurf');
    expect(siteStatusLabel({ ...base, moderation: 'hidden' })).toBe('Ausgeblendet');
    expect(siteStatusLabel({ ...base, last_published: null })).toBe('Veröffentlicht');
  });
});
