import { describe, expect, it } from 'vitest';

import { addressHost, formatAddress } from './siteAddress';

describe('addressHost', () => {
  it.each([
    ['https://beta.grsites.de/foo', 'beta.grsites.de'],
    ['grsites.example/foo/bar', 'grsites.example'],
    ['grsites.example', 'grsites.example'],
    ['/foo', 'grsites.de'],
    [null, 'grsites.de'],
  ])('%s → %s', (origin, host) => {
    expect(addressHost(origin)).toBe(host);
  });

  it('formats the address of a site', () => {
    expect(formatAddress('https://grsites.de', 'anna')).toBe('grsites.de/anna');
  });
});
