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
    expect(formatVariantLabels(null, 'de-DE')).toEqual({
      dunkel: 'Dunkel',
      hell: 'Hell',
      leuchtend: 'Leuchtend',
    });
    expect(formatVariantLabels({ kind: 'links', design: 'klar' }, 'de-DE')).toEqual({
      hell: 'Sand',
      leuchtend: 'Eukalyptus',
      dunkel: 'Tanne',
    });
    expect(formatVariantLabels({ kind: 'links', design: 'plakat' }, 'de-DE')).toEqual({
      hell: 'Sand',
      leuchtend: 'Grün',
      dunkel: 'Nacht',
    });
    expect(formatVariantLabels({ kind: 'links', design: 'kacheln' }, 'de-DE')).toBeNull();
    for (const design of ['karte', 'bild', 'plakat'] as const) {
      expect(formatVariantLabels({ kind: 'card', design }, 'de-DE')).toBeNull();
    }
  });
});

it('names the Austrian colours for what they are there', () => {
  expect(formatVariantLabels({ kind: 'links', design: 'klar' }, 'de-AT')).toEqual({
    hell: 'Hell',
    leuchtend: 'Hellgrün',
    dunkel: 'Dunkelgrün',
  });
  expect(formatVariantLabels({ kind: 'links', design: 'plakat' }, 'de-AT')).toEqual({
    hell: 'Hell',
    leuchtend: 'Grün',
    dunkel: 'Dunkelgrün',
  });
  expect(formatVariantLabels({ kind: 'links', design: 'kacheln' }, 'de-AT')).toBeNull();
});

describe('formatVariantSwatch', () => {
  const AT = ":root[data-site-locale='de-AT']";
  const declarations = (selector: string) => {
    const out: Record<string, string> = {};
    for (const part of css.split(`${selector} {`).slice(1))
      for (const m of part.slice(0, part.indexOf('}')).matchAll(/(--site-[\w-]+)\s*:\s*([^;]+);/g))
        out[m[1] ?? ''] = (m[2] ?? '').trim();
    return out;
  };

  /** `color-mix(in srgb, #rrggbb N%, #ffffff)` as the hex the browser paints. */
  function mixed(value: string): string {
    const m = /^color-mix\(in srgb, #([0-9a-f]{6}) (\d+)%, #ffffff\)$/.exec(value);
    if (!m) return value;
    const channels = [0, 2, 4].map((at) => {
      const share = Number(m[2]) / 100;
      return Math.round(parseInt(m[1]!.slice(at, at + 2), 16) * share + 255 * (1 - share));
    });
    return `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  }

  /** The roles of one `[data-format-tone]`, resolved to the colours tokens.css gives them. */
  function tone(name: string, locale: 'de-DE' | 'de-AT') {
    const own = `[data-format-tone='${name}']`;
    const vars = {
      ...declarations(':root'),
      ...(locale === 'de-AT' ? declarations(AT) : {}),
      ...declarations(`\n  ${own}`),
      ...(locale === 'de-AT' ? declarations(`${AT} ${own}`) : {}),
    };
    const role = (key: string): string => {
      let value = vars[`--site-color-${key}`] ?? '';
      for (let m; (m = /^var\((--[\w-]+)\)$/.exec(value));) value = vars[m[1]!] ?? '';
      return mixed(value);
    };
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
    for (const locale of ['de-DE', 'de-AT'] as const) {
      const colours = tone(name, locale);
      expect(colours.colour).toMatch(/^#[0-9a-f]{6}$/);
      expect(formatVariantSwatch({ kind: 'links', design }, variant, locale)).toEqual(colours);
    }
  });
});
