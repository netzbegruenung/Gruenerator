import { describe, expect, it } from 'vitest';

import { buildLocalPart } from './addresses.js';

describe('buildLocalPart', () => {
  it('joins the transliterated name and the lower-cased suffix', () => {
    expect(buildLocalPart('Anna Müller', 'K7m2Qx')).toBe('anna-mueller-k7m2qx');
  });

  it('never yields a reserved word on its own', () => {
    expect(buildLocalPart('Support', 'K7m2Qx')).toBe('support-k7m2qx');
  });

  it('cuts a long name without leaving a double hyphen', () => {
    expect(buildLocalPart(`${'a'.repeat(29)} Berg`, 'K7m2Qx')).toBe(`${'a'.repeat(29)}-k7m2qx`);
  });

  it('falls back when the name has no usable character', () => {
    expect(buildLocalPart('🌻', 'K7m2Qx')).toBe('post-k7m2qx');
  });
});
