import { describe, expect, it } from 'vitest';

import { hasContactData } from './communityPosts.js';

describe('hasContactData', () => {
  it.each([
    'Schreibt an anna.muster@example.org!',
    'Ruft an: 0171 2345678',
    'Tel. +49 30 123 456 78',
    'Infos unter 030/1234567',
  ])('finds contact data in „%s"', (text) => expect(hasContactData(text)).toBe(true));

  it.each([
    'Am 01.01.2027 um 18:00 Uhr geht es los.',
    'Vom 03.05. bis 07.05.2027 im Stadtpark',
    '2030 sollen es 100.000 Bäume sein, heute sind es 0,5 Prozent.',
    'Folgt uns: @gruene_musterstadt #Klima2030',
  ])('leaves „%s" alone', (text) => expect(hasContactData(text)).toBe(false));
});
