import { describe, expect, it } from 'vitest';

import { createProductText, getProduct, isAllowed } from './index.js';

describe('product registry', () => {
  const LISTS = [
    'loginProviderIds',
    'apiPrefixes',
    'jobs',
    'webPaths',
    'settingsTabs',
    'chatTools',
    'chatIntents',
    'agentIds',
  ] as const;

  it.each(LISTS)('leaves the Grünerator unrestricted: %s', (list) => {
    expect(getProduct('gruenerator')[list]).toBeNull();
  });

  it.each(LISTS)('restricts Greendesk: %s', (list) => {
    expect(getProduct('greendesk')[list]?.length).toBeGreaterThan(0);
  });
});

describe('isAllowed', () => {
  it('treats null as no restriction and a list as exact', () => {
    expect(isAllowed(null, '/sites')).toBe(true);
    expect(isAllowed(['/'], '/')).toBe(true);
    expect(isAllowed(['/'], '/sites')).toBe(false);
    expect(isAllowed([], '/')).toBe(false);
  });
});

describe('product words', () => {
  const text = createProductText(getProduct('greendesk'));

  it('says „Cloud“ and the product name outside the party', () => {
    expect(text('Einen Wolke-Ordner aus der Wolke verbinden')).toBe(
      'Einen Cloud-Ordner aus der Cloud verbinden'
    );
    expect(text('Grüne Wolke')).toBe('Nextcloud');
    expect(text('https://wolke.netzbegruenung.de/s/…')).toBe('https://cloud.example.org/s/…');
    expect(text('Der Grünerator liest im Grünerator die Dateien des Grünerators')).toBe(
      'Greendesk liest in Greendesk die Dateien von Greendesk'
    );
  });

  it('leaves inserted values alone', () => {
    expect(text`Ordner „${'Wolke 2026'}“ in der Wolke`).toBe('Ordner „Wolke 2026“ in der Cloud');
  });

  it('changes nothing for the Grünerator', () => {
    const own = createProductText(getProduct('gruenerator'));
    expect(own('Der Grünerator liest die Grüne Wolke')).toBe(
      'Der Grünerator liest die Grüne Wolke'
    );
    expect(own`a${1}b${null}`).toBe('a1bnull');
  });
});
