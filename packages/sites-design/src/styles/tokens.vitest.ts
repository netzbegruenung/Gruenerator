import { readFileSync } from 'node:fs';

import { GRUENE_AT, GRUENE_DE, HELLGRUEN_GLOW } from '@gruenerator/contracts/brand';
import { describe, expect, it } from 'vitest';

const tokensCss = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

const LOCALES = ['de-DE', 'de-AT'] as const;
const SOLID = ['paper', 'surface', 'deep', 'deeper', 'vivid', 'tint'] as const;
type Locale = (typeof LOCALES)[number];

function rules(css: string): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (m[1] ?? '').trim().replace(/'/g, '"');
    const decls: Record<string, string> = {};
    for (const d of (m[2] ?? '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g))
      decls[d[1] ?? ''] = (d[2] ?? '').trim();
    out.set(selector, { ...out.get(selector), ...decls });
  }
  return out;
}

const layer = tokensCss.slice(tokensCss.indexOf('@layer base'));
const ruleMap = rules(layer.slice(layer.indexOf('{') + 1));

// color-mix(in srgb, <a> N%, <b>) is a per-channel mix of the gamma-encoded values.
function mixTint(value: string): string {
  const m = /^color-mix\(in srgb, (#[0-9a-f]{6}) (\d+)%, (#[0-9a-f]{6})\)$/i.exec(value);
  if (!m) return value;
  const p = Number(m[2]) / 100;
  const a = channels(m[1] ?? '');
  const b = channels(m[3] ?? '');
  const mixed = a.map((v, i) => Math.round(v * p + (b[i] ?? 0) * (1 - p)));
  return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function palette(locale: Locale): Record<string, string> {
  const base = ruleMap.get(':root') ?? {};
  const merged =
    locale === 'de-AT' ? { ...base, ...ruleMap.get(':root[data-site-locale="de-AT"]') } : base;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(merged))
    out[k.replace('--site-palette-', '')] = k === '--site-palette-tint' ? mixTint(v) : v;
  return out;
}

function resolveGround(locale: Locale, ground: string) {
  const p = palette(locale);
  const roles = ruleMap.get(`[data-ground="${ground}"]`) ?? {};
  const t: Record<string, string> = {};
  for (const [k, v] of Object.entries(roles)) {
    const name = /var\(--site-palette-([\w-]+)\)/.exec(v)?.[1] ?? '';
    t[k.replace('--site-color-', '')] = p[name] ?? '';
  }
  const scrimMix = /color-mix\(in srgb, (#[0-9a-f]{6}) (\d+)%, transparent\)/i.exec(
    p['scrim'] ?? ''
  );
  return {
    ...t,
    scrim: scrimMix?.[1] ?? '',
    scrimAlpha: Number(scrimMix?.[2] ?? 0) / 100,
  } as Record<string, string> & { scrim: string; scrimAlpha: number };
}

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

function over(color: string, alpha: number, base: string): string {
  const c = channels(color);
  const b = channels(base);
  const mixed = c.map((v, i) => Math.round(v * alpha + (b[i] ?? 0) * (1 - alpha)));
  return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// The colours of the approved designs of link pages and business cards
// (docs/superpowers/specs/2026-12-28-sites-formate-design.md).
const FORMAT_COLOURS = {
  sand: '#f5f1e9',
  tanne: '#1a332a',
  dunkelgruen: '#285040',
  gruen: '#316049',
  eukalyptus: '#445f54',
  nebel: '#f0f4f3',
  mint: '#b1e0c9',
  'mint-hell': '#d8f0e6',
  'klee-hell': '#8ac9b0',
  klee: '#52907a',
  weiss: '#ffffff',
} as const;
// Klee carries neither white nor Tanne at 4.5:1: it only fills drawings.
const TONES = Object.keys(FORMAT_COLOURS).filter((name) => name !== 'klee');

const AT = ':root[data-site-locale="de-AT"]';

function resolveTone(locale: Locale, tone: string): Record<string, string> {
  const at = locale === 'de-AT';
  const base = { ...ruleMap.get(':root'), ...(at ? ruleMap.get(AT) : {}) };
  const roles = {
    ...ruleMap.get(`[data-format-tone="${tone}"]`),
    ...(at ? ruleMap.get(`${AT} [data-format-tone="${tone}"]`) : {}),
  };
  return Object.fromEntries(
    Object.entries(roles).map(([key, value]) => [
      key.replace('--site-color-', ''),
      mixTint(base[/var\((--[\w-]+)\)/.exec(value)?.[1] ?? ''] ?? ''),
    ])
  );
}

describe('format tones', () => {
  it('names the colours of the design', () => {
    const base = ruleMap.get(':root') ?? {};
    for (const [name, hex] of Object.entries(FORMAT_COLOURS))
      expect(base[`--site-format-${name}`], name).toBe(hex);
  });
  it('replaces every colour of the design in Austria, with its own palette only', () => {
    const at = ruleMap.get(AT) ?? {};
    const brand = JSON.stringify(GRUENE_AT).toLowerCase();
    for (const name of Object.keys(FORMAT_COLOURS)) {
      const hexes = at[`--site-format-${name}`]?.toLowerCase().match(/#[0-9a-f]{6}/g) ?? [];
      expect(hexes.length, name).toBeGreaterThan(0);
      for (const hex of hexes) expect(brand, name).toContain(hex);
    }
  });
  it.each(TONES)('%s sets every role of a ground', (tone) =>
    expect(Object.keys(ruleMap.get(`[data-format-tone="${tone}"]`) ?? {}).sort()).toEqual(
      Object.keys(ruleMap.get('[data-ground="paper"]') ?? {}).sort()
    )
  );
  it.each(LOCALES.flatMap((l) => TONES.map((t) => [l, t] as const)))(
    '%s %s meets the contrast floors',
    (locale, tone) => {
      const t = resolveTone(locale, tone);
      const on = (role: string, ground = 'ground') => contrast(t[role] ?? '', t[ground] ?? '');
      expect(on('ink')).toBeGreaterThanOrEqual(4.5);
      expect(on('link')).toBeGreaterThanOrEqual(4.5);
      expect(on('heading')).toBeGreaterThanOrEqual(4.5);
      expect(on('action-ink', 'action')).toBeGreaterThanOrEqual(4.5);
      expect(on('signal-ink', 'signal')).toBeGreaterThanOrEqual(3);
      expect(on('accent')).toBeGreaterThanOrEqual(3);
      expect(on('focus')).toBeGreaterThanOrEqual(3);
    }
  );
});

describe('site tokens', () => {
  it('derives the austrian tint from brand Hellgrün and white, and keeps de-DE tint white', () => {
    expect(palette('de-AT')['tint']).toBe('#e6f3e0');
    expect(palette('de-DE')['tint']).toBe('#ffffff');
  });
  it('uses only colours from the brand packs', () => {
    const allowed = new Set(
      (
        JSON.stringify([GRUENE_DE, GRUENE_AT, HELLGRUEN_GLOW, FORMAT_COLOURS]).match(
          /#[0-9a-f]{6}/gi
        ) ?? []
      ).map((h) => h.toLowerCase())
    );
    const used = (tokensCss.match(/#[0-9a-f]{6}\b/gi) ?? []).map((h) => h.toLowerCase());
    expect(used.length).toBeGreaterThan(15);
    expect(used.filter((h) => !allowed.has(h))).toEqual([]);
  });
  it.each(LOCALES.flatMap((l) => SOLID.map((g) => [l, g] as const)))(
    '%s %s meets the contrast floors',
    (locale, ground) => {
      const t = resolveGround(locale, ground);
      expect(contrast(t['ink'] ?? '', t['ground'] ?? '')).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['link'] ?? '', t['ground'] ?? '')).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['action-ink'] ?? '', t['action'] ?? '')).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['heading'] ?? '', t['ground'] ?? '')).toBeGreaterThanOrEqual(3);
      expect(contrast(t['accent'] ?? '', t['ground'] ?? '')).toBeGreaterThanOrEqual(3);
      expect(contrast(t['focus'] ?? '', t['ground'] ?? '')).toBeGreaterThanOrEqual(3);
    }
  );
  it.each(LOCALES)('%s photo scrim keeps white text at 4.5:1 over a white image', (locale) => {
    const t = resolveGround(locale, 'photo');
    const behind = over(t.scrim, t.scrimAlpha, '#ffffff');
    expect(contrast(t['ink'] ?? '', behind)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t['accent'] ?? '', behind)).toBeGreaterThanOrEqual(3);
  });
  it.each(LOCALES)(
    '%s contact and hero-image photos darken neutrally (60%% black, no brand tint) and keep text readable over a white image',
    (locale) => {
      const entry = [...ruleMap.entries()].find(
        ([sel]) =>
          sel.includes('[data-block-type="contact"][data-ground="photo"]') &&
          sel.includes('[data-block-type="heroImage"][data-ground="photo"]')
      );
      expect(entry, 'contact/heroImage photo rule').not.toBeUndefined();
      const alpha = /rgb\(0 0 0 \/ ([\d.]+)%\)/.exec(entry?.[1]['--site-color-ground'] ?? '');
      expect(alpha).not.toBeNull();
      expect(Number(alpha![1])).toBe(60);
      // Worst case: a fully white photo under the darkening.
      const behind = over('#000000', Number(alpha![1]) / 100, '#ffffff');
      const t = resolveGround(locale, 'photo');
      expect(contrast(t['ink'] ?? '', behind)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['link'] ?? '', behind)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['accent'] ?? '', behind)).toBeGreaterThanOrEqual(3);
      expect(contrast(t['focus'] ?? '', behind)).toBeGreaterThanOrEqual(3);
    }
  );
  it.each(LOCALES)('%s Störer ink meets 3:1 (large text only)', (locale) => {
    const t = resolveGround(locale, 'paper');
    expect(contrast(t['signal-ink'] ?? '', t['signal'] ?? '')).toBeGreaterThanOrEqual(3);
  });
});
