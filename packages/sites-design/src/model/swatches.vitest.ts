import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { type SiteBlock } from '@gruenerator/contracts';

import {
  formatVariantLabels,
  formatVariantSwatch,
  SWATCH_PALETTES,
  variantPreview,
} from './swatches.js';

const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--site-palette-([\w-]+)\s*:\s*([^;]+);/g))
    out[m[1] ?? ''] = (m[2] ?? '').trim();
  return out;
}

describe('variantPreview', () => {
  it.each([
    ['de-DE', ':root'],
    ['de-AT', ":root[data-site-locale='de-AT']"],
  ] as const)('palette for %s matches tokens.css', (locale, selector) => {
    const css_ = { ...block(':root'), ...(locale === 'de-AT' ? block(selector) : {}) };
    const p = SWATCH_PALETTES[locale];
    expect(p.paper).toBe(css_['paper']);
    expect(p.surface).toBe(css_['surface']);
    expect(p.deep).toBe(css_['deep']);
    expect(p.deeper).toBe(css_['deeper']);
    expect(p.vivid).toBe(css_['vivid']);
    expect(css_['scrim']).toContain(p.scrim);
    expect(p.heading).toBe(css_['heading']);
    expect(p.highlight).toBe(css_['highlight']);
    expect(p.vividInk).toBe(css_['vivid-ink']);
    // The Austrian tint is a color-mix in the CSS; the mirror holds its computed value.
    if (locale === 'de-DE') expect(p.tint).toBe(css_['tint']);
    else expect(css_['tint']).toBe('color-mix(in srgb, #56af31 15%, #ffffff)');
  });

  const blocks = [
    { id: 'h', type: 'hero' },
    { id: 'a', type: 'about' },
    { id: 'x', type: 'themes', hidden: true },
    { id: 'c', type: 'contact', backgroundImageUrl: '' },
  ] as SiteBlock[];

  const colours = (...args: Parameters<typeof variantPreview>) =>
    variantPreview(...args).map((band) => band.colour);

  it('paints header, each shown block and footer as the page does', () => {
    expect(variantPreview(blocks, 'dunkel', 'de-DE').map((band) => band.key)).toEqual([
      'header',
      'h',
      'a',
      'c',
      'footer',
    ]);
    expect(colours(blocks, 'dunkel', 'de-DE')).toEqual([
      '#ffffff',
      '#005538',
      '#ffffff',
      '#005538',
      '#00261a',
    ]);
    expect(colours(blocks, 'leuchtend', 'de-DE')[1]).toBe('#00cc4f');
    expect(colours(blocks, 'hell', 'de-DE')[1]).toBe('#f5f1e9');
    expect(colours(blocks, 'hell', 'de-AT')[2]).toBe('#e6f3e0');
  });

  it('shows the full-bleed hero as its photo, own or stock', () => {
    const full = [{ id: 'h', type: 'hero', layout: 'vollbild' }] as SiteBlock[];
    expect(colours(full, 'hell', 'de-DE')[1]).toBe('#00261a');
  });

  it('carries the heading and button colours of each ground', () => {
    const hero = [{ id: 'h', type: 'hero' }] as SiteBlock[];
    const ink = (variant: 'dunkel' | 'hell' | 'leuchtend', locale: 'de-DE' | 'de-AT') => {
      const band = variantPreview(hero, variant, locale)[1];
      return [band?.heading, band?.action, band?.actionInk];
    };
    expect(ink('dunkel', 'de-DE')).toEqual(['#ffffff', '#beff60', '#005538']);
    expect(ink('hell', 'de-DE')).toEqual(['#005538', '#005538', '#ffffff']);
    expect(ink('leuchtend', 'de-DE')).toEqual(['#00261a', '#005538', '#ffffff']);
    expect(ink('dunkel', 'de-AT')).toEqual(['#ffffff', '#fcec00', '#257639']);
  });
});

describe('formatVariantLabels', () => {
  it('names the colours per form and offers none for Kacheln and cards', () => {
    expect(formatVariantLabels(null)).toEqual({
      dunkel: 'Dunkel',
      hell: 'Hell',
      leuchtend: 'Leuchtend',
    });
    expect(formatVariantLabels({ kind: 'links', design: 'klar' })).toEqual({
      hell: 'Sand',
      leuchtend: 'Eukalyptus',
      dunkel: 'Tanne',
    });
    expect(formatVariantLabels({ kind: 'links', design: 'plakat' })).toEqual({
      hell: 'Sand',
      leuchtend: 'Grün',
      dunkel: 'Nacht',
    });
    expect(formatVariantLabels({ kind: 'links', design: 'kacheln' })).toBeNull();
    for (const design of ['karte', 'bild', 'plakat'] as const) {
      expect(formatVariantLabels({ kind: 'card', design })).toBeNull();
    }
  });
});

describe('formatVariantSwatch', () => {
  /** The roles of one `[data-format-tone]`, resolved to the colours tokens.css gives them. */
  function tone(name: string) {
    const hex = (token: string) =>
      new RegExp(`--site-format-${token}:\\s*(#[0-9a-f]{6})`).exec(css)?.[1];
    const start = css.indexOf(`[data-format-tone='${name}']`);
    const body = css.slice(start, css.indexOf('}', start));
    const role = (key: string) =>
      hex(
        new RegExp(`--site-color-${key}: var\\(--site-format-([\\w-]+)\\)`).exec(body)?.[1] ?? ''
      );
    return { colour: role('ground'), heading: role('heading'), action: role('action') };
  }

  it.each([
    ['klar', 'hell', 'sand'],
    ['klar', 'leuchtend', 'eukalyptus'],
    ['klar', 'dunkel', 'tanne'],
    ['plakat', 'hell', 'sand'],
    ['plakat', 'leuchtend', 'gruen'],
    ['plakat', 'dunkel', 'tanne'],
  ] as const)('%s %s paints the tone %s of tokens.css', (design, variant, name) => {
    expect(formatVariantSwatch({ kind: 'links', design }, variant)).toEqual(tone(name));
  });
});
