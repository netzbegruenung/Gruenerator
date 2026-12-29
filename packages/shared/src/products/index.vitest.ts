import { describe, expect, it } from 'vitest';

import { getProduct, isAllowed } from './index.js';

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
