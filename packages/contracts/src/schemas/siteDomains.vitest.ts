import { describe, expect, it } from 'vitest';

import { normalizeSiteHostname, siteHostnameAlias } from './siteDomains.js';

describe('normalizeSiteHostname', () => {
  it.each([
    ['www.anna-mueller.de', 'www.anna-mueller.de'],
    ['  https://WWW.Anna-Mueller.de/impressum?x=1 ', 'www.anna-mueller.de'],
    ['anna.de:443', 'anna.de'],
    ['anna.de.', 'anna.de'],
    ['www.anna-müller.de', 'www.xn--anna-mller-feb.de'],
    ['kandidatur.anna.at', 'kandidatur.anna.at'],
  ])('%s → %s', (input, hostname) =>
    expect(normalizeSiteHostname(input)).toEqual({ ok: true, hostname })
  );

  it.each([
    '',
    'localhost',
    '192.168.1.1',
    '[::1]',
    'anna',
    'user@anna.de',
    '-anna.de',
    'anna_x.de',
    'a'.repeat(64) + '.de',
    'anna.d',
  ])('rejects %s', (input) => expect(normalizeSiteHostname(input)).toEqual({ ok: false }));
});

describe('siteHostnameAlias', () => {
  it('toggles www.', () => {
    expect(siteHostnameAlias('www.anna.de')).toBe('anna.de');
    expect(siteHostnameAlias('anna.de')).toBe('www.anna.de');
  });
});
