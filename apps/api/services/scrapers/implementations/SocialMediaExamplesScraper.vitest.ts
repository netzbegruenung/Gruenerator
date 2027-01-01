import { describe, expect, it } from 'vitest';

import { GRUENEN_SOCIAL_ACCOUNTS } from '../../../config/gruenenSocialAccounts.js';
import { LV_SOCIAL_ACCOUNTS } from '../../../config/landesverbaendeSocialAccounts.js';

import { getScrapeTargets, normalizePublishedAt } from './SocialMediaExamplesScraper.js';

describe('normalizePublishedAt', () => {
  it('keeps ISO strings as UTC ISO', () => {
    expect(normalizePublishedAt('2025-12-08T10:15:00.000Z')).toBe('2025-12-08T10:15:00.000Z');
    expect(normalizePublishedAt('2025-12-08T11:15:00+01:00')).toBe('2025-12-08T10:15:00.000Z');
  });

  it('converts unix seconds and milliseconds, as number or string', () => {
    expect(normalizePublishedAt(1765188900)).toBe('2025-12-08T10:15:00.000Z');
    expect(normalizePublishedAt('1765188900')).toBe('2025-12-08T10:15:00.000Z');
    expect(normalizePublishedAt(1765188900000)).toBe('2025-12-08T10:15:00.000Z');
  });

  it('drops invalid, empty and implausible values', () => {
    for (const bad of [
      null,
      undefined,
      '',
      'gestern',
      0,
      -5,
      NaN,
      {},
      '1999-01-01',
      '2999-01-01',
    ]) {
      expect(normalizePublishedAt(bad)).toBeNull();
    }
  });
});

describe('social account rosters', () => {
  it('every roster row has an https verifiedSource', () => {
    for (const row of [...GRUENEN_SOCIAL_ACCOUNTS, ...LV_SOCIAL_ACCOUNTS]) {
      expect(row.verifiedSource, row.handle).toMatch(/^https:\/\//);
    }
  });

  it('platform + handle is unique across both rosters', () => {
    const keys = [...GRUENEN_SOCIAL_ACCOUNTS, ...LV_SOCIAL_ACCOUNTS].map(
      (r) => `${r.platform}:${r.handle.toLowerCase()}`
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('scrape targets cover both rosters and tag LV rows as landesverband', () => {
    const targets = getScrapeTargets();
    expect(targets).toHaveLength(GRUENEN_SOCIAL_ACCOUNTS.length + LV_SOCIAL_ACCOUNTS.length);
    expect(
      targets.filter((t) => t.landesverband === 'BE').every((t) => t.kind === 'landesverband')
    ).toBe(true);
  });
});
