import { describe, expect, it } from 'vitest';

import { splitDomainLabel } from './siteDomainOrders.js';

describe('splitDomainLabel', () => {
  it('takes the label of whatever was typed', () => {
    expect(splitDomainLabel('Anna-Mueller')).toBe('anna-mueller');
    expect(splitDomainLabel('https://www.anna-mueller.de/impressum')).toBe('anna-mueller');
  });

  it('turns umlauts into punycode and keeps typed punycode', () => {
    expect(splitDomainLabel('grüne-bernd')).toBe('xn--grne-bernd-beb');
    expect(splitDomainLabel('xn--grne-bernd-beb')).toBe('xn--grne-bernd-beb');
  });

  it('refuses what no registry takes', () => {
    for (const bad of ['', '-anna', 'anna-', 'an na', 'an_na', 'ab--cd']) {
      expect(splitDomainLabel(bad)).toBeNull();
    }
  });
});
