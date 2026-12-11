import { describe, expect, it } from 'vitest';

import { isAllowedMarkdownImageSrc } from './markdownImageOrigin.js';

const ORIGINS = ['https://gruenerator.eu'];
const allowed = (src: string | null | undefined) => isAllowedMarkdownImageSrc(src, ORIGINS);

describe('isAllowedMarkdownImageSrc', () => {
  it('allows relative references', () => {
    expect(allowed('/api/share/x/preview')).toBe(true);
    expect(allowed('img/a.png')).toBe(true);
  });

  it('allows an absolute URL on an allowed origin', () => {
    expect(allowed('https://gruenerator.eu/api/share/x/preview')).toBe(true);
  });

  it('blocks foreign origins, including look-alikes', () => {
    expect(allowed('https://attacker.tld/?d=secret')).toBe(false);
    expect(allowed('http://gruenerator.eu/a.png')).toBe(false);
    expect(allowed('https://gruenerator.eu.attacker.tld/a.png')).toBe(false);
    expect(allowed('https://gruenerator.eu@attacker.tld/a.png')).toBe(false);
  });

  it('judges protocol-relative URLs by their host', () => {
    expect(allowed('//attacker.tld/a.png')).toBe(false);
    expect(allowed('//gruenerator.eu/a.png')).toBe(true);
  });

  // The URL parser reads a scheme equal to its base's scheme, with one slash or
  // none, as relative to that base. A browser on an https page resolves the same
  // strings to the foreign http host, so they must never count as relative.
  it('blocks scheme-bearing URLs without an authority', () => {
    expect(allowed('http:/attacker.tld/leak.png')).toBe(false);
    expect(allowed('http:attacker.tld/leak.png')).toBe(false);
    expect(allowed('https:/attacker.tld/leak.png')).toBe(false);
    expect(allowed('https:attacker.tld/leak.png')).toBe(false);
    expect(allowed('HTTP:/attacker.tld/leak.png')).toBe(false);
  });

  it('blocks backslash and control-character tricks', () => {
    expect(allowed('/\\attacker.tld/a.png')).toBe(false);
    expect(allowed('/\t/attacker.tld/a.png')).toBe(false);
    expect(allowed('\\\\attacker.tld/a.png')).toBe(false);
  });

  it('blocks non-http schemes', () => {
    expect(allowed('javascript:alert(1)')).toBe(false);
    expect(allowed('ftp://gruenerator.eu/a.png')).toBe(false);
    expect(allowed('blob:https://attacker.tld/x')).toBe(false);
  });

  it('allows raster data images only', () => {
    expect(allowed('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(allowed('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(allowed('data:text/html;base64,PGI+')).toBe(false);
  });

  it('blocks empty and missing values', () => {
    expect(allowed('')).toBe(false);
    expect(allowed('  ')).toBe(false);
    expect(allowed(null)).toBe(false);
    expect(allowed(undefined)).toBe(false);
  });
});
