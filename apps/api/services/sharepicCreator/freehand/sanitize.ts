/**
 * Model-written HTML is untrusted. It is parsed and written out again from an
 * allowlist: nothing passes that is not named here — no script, handler, link,
 * frame, SVG or URL. CSS is filtered declaration by declaration; colours are
 * moved into the palette and foreign typefaces dropped, so both come from the
 * program. Rendering happens with scripts and network off on top of this.
 */
import { load } from 'cheerio';

import type { AnyNode, Element } from 'domhandler';

const TAGS = new Set(
  'div span p br h1 h2 h3 h4 strong b em i u s small sup sub mark ul ol li blockquote hr section header footer figure figcaption table thead tbody tr td th img style'.split(
    ' '
  )
);
const VOID = new Set(['br', 'hr', 'img']);
const PHOTO_REF = /^foto:[1-3]$/;

const PROPERTY =
  /^(?:--[\w-]+|(?:align|justify|place)(?:-[a-z]+)*|flex(?:-[a-z]+)*|grid(?:-[a-z]+)*|(?:row-|column-)?gap|order|display|position|top|right|bottom|left|inset|z-index|(?:min-|max-)?(?:width|height)|margin(?:-[a-z]+)*|padding(?:-[a-z]+)*|border(?:-[a-z]+)*|outline(?:-[a-z]+)*|box-[a-z-]+|background(?:-[a-z]+)*|color|opacity|font(?:-[a-z]+)*|line-height|letter-spacing|word-spacing|text-(?!rendering)[a-z-]+|white-space|word-break|overflow(?:-[a-z]+)*|hyphens|transform(?:-[a-z]+)*|rotate|translate|scale|list-style(?:-[a-z]+)*|column(?:s|-[a-z-]+)|vertical-align|object-(?:fit|position)|aspect-ratio|clip-path|content|visibility)$/;
/** Anything that loads, generates text or reaches outside the slide. */
const BAD_VALUE =
  /url\s*\(|image\s*\(|image-set|cross-fade|element\s*\(|paint\s*\(|src\s*\(|attr\s*\(|counter|expression|javascript:|<|@/i;
const BAD_SELECTOR = /@|&|<|:root|:has|:host|(?<![\w.#-])(?:html|body)(?![\w-])/i;
const FAMILY = /^(?:var\(--(?:headline|text|akzent)\)|inherit)$/;
const FONT_SHORTHAND = /(?:var\(--(?:headline|text|akzent)\)|inherit)$/;

const NAMED_COLOURS = new Map<string, [number, number, number]>(
  Object.entries({
    black: '000000',
    white: 'ffffff',
    red: 'ff0000',
    green: '008000',
    blue: '0000ff',
    yellow: 'ffff00',
    gold: 'ffd700',
    orange: 'ffa500',
    purple: '800080',
    pink: 'ffc0cb',
    brown: 'a52a2a',
    gray: '808080',
    grey: '808080',
    silver: 'c0c0c0',
    lightgray: 'd3d3d3',
    darkgray: 'a9a9a9',
    darkgreen: '006400',
    lightgreen: '90ee90',
    lime: '00ff00',
    navy: '000080',
    teal: '008080',
    maroon: '800000',
    olive: '808000',
    beige: 'f5f5dc',
    ivory: 'fffff0',
    crimson: 'dc143c',
    tomato: 'ff6347',
    khaki: 'f0e68c',
    wheat: 'f5deb3',
    tan: 'd2b48c',
    snow: 'fffafa',
  }).map(([name, hex]) => [name, rgbOf(hex)])
);

function rgbOf(hex: string): [number, number, number] {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function nearest(rgb: number[], palette: readonly string[], alpha: number): string {
  const distance = (hex: string) =>
    rgbOf(hex.slice(1)).reduce((sum, v, i) => sum + (v - rgb[i]!) ** 2, 0);
  const best = [...palette].sort((a, b) => distance(a) - distance(b))[0]!;
  if (alpha >= 1) return best;
  return `${best}${Math.round(Math.max(0, alpha) * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

/** Every literal colour in a declaration value, replaced by the nearest of the palette. */
function paletteOnly(value: string, palette: readonly string[]): string {
  return value
    .replace(/#([0-9a-f]{3,8})\b/gi, (_, h: string) => {
      const hex = h.length <= 4 ? [...h].map((c) => c + c).join('') : h;
      const alpha = hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1;
      return nearest(rgbOf(hex.slice(0, 6).padEnd(6, '0')), palette, alpha);
    })
    .replace(/\brgba?\(([^()]*)\)/gi, (_, inner: string) => {
      const [r = 0, g = 0, b = 0, a] = inner.split(/[\s,/]+/).filter(Boolean);
      const alpha = a === undefined ? 1 : parseFloat(a) / (a.endsWith('%') ? 100 : 1);
      return nearest([Number(r), Number(g), Number(b)], palette, Number.isNaN(alpha) ? 1 : alpha);
    })
    .replace(/(?<![\w-])[a-z]+(?![\w(-])/gi, (word) => {
      const rgb = NAMED_COLOURS.get(word.toLowerCase());
      return rgb ? nearest(rgb, palette, 1) : word;
    });
}

/**
 * Quotes closed on their own line, brackets paired, no braces. A browser reads
 * anything else differently than `cssParts` does, and a rule could end early
 * there and reach past the slide.
 */
function closed(css: string): boolean {
  const open: string[] = [];
  let quote = '';
  for (const c of css) {
    if (c === '{' || c === '}') return false;
    if (quote) {
      if (/[\n\r\f]/.test(c)) return false;
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') open.push(')');
    else if (c === '[') open.push(']');
    else if ((c === ')' || c === ']') && open.pop() !== c) return false;
  }
  return !quote && !open.length;
}

/** `{`, `}` and `;` outside brackets and quotes. A string ends at its line, as in a browser. */
function cssParts(css: string): { text: string; end: '{' | '}' | ';' | '' }[] {
  const out: { text: string; end: '{' | '}' | ';' | '' }[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!;
    if (quote) {
      if (c === quote || /[\n\r\f]/.test(c)) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth <= 0 && (c === '{' || c === '}' || c === ';')) {
      out.push({ text: css.slice(start, i), end: c });
      start = i + 1;
    }
  }
  if (css.slice(start).trim()) out.push({ text: css.slice(start), end: '' });
  return out;
}

function declaration(raw: string, palette: readonly string[], removed: Set<string>): string | null {
  const colon = raw.indexOf(':');
  if (colon < 0) return null;
  const property = raw.slice(0, colon).trim().toLowerCase();
  // Without `!important` the render service can hide the text to measure behind it.
  const value = raw
    .slice(colon + 1)
    .replace(/!\s*important/gi, '')
    .trim();
  const drop = () => {
    removed.add(`CSS „${raw.trim().slice(0, 60)}“`);
    return null;
  };
  if (!PROPERTY.test(property) || BAD_VALUE.test(value) || !closed(value)) return drop();
  // Generated text would slip past the text check. Markers, emphasis and
  // `text-overflow` draw strings too, also through a variable; only grid areas need one.
  if (property === 'content') {
    if (!/^(?:""|''|none)$/.test(value)) return drop();
  } else if (/["']/.test(value) && !property.startsWith('grid')) return drop();
  if (property === 'font-family' && !FAMILY.test(value)) return drop();
  if (property === 'font' && !FONT_SHORTHAND.test(value)) return drop();
  if (/\b(?:hsla?|hwb|lab|lch|oklab|oklch|color)\s*\(/i.test(value)) return drop();
  return `${property}:${paletteOnly(value, palette)}`;
}

/** A `style` attribute: declarations only. */
export function sanitizeDeclarations(
  css: string,
  palette: readonly string[],
  removed: Set<string>
): string {
  const clean = css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ');
  // An escape can spell any keyword the filters below look for.
  if (clean.includes('\\')) {
    removed.add('CSS mit Backslash');
    return '';
  }
  return cssParts(clean)
    .filter((p) => p.end === ';' || p.end === '')
    .map((p) => declaration(p.text, palette, removed))
    .filter(Boolean)
    .join(';');
}

/** A `<style>` sheet: flat rules only, rewritten; the caller nests it under `#slide`. */
export function sanitizeSheet(
  css: string,
  palette: readonly string[],
  removed: Set<string>
): string {
  const clean = css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ');
  if (clean.includes('\\')) {
    removed.add('CSS mit Backslash');
    return '';
  }
  const rules: string[] = [];
  let selector: string | null = null;
  let body: string[] = [];
  let skipped = 0; // depth inside a rejected or nested block
  for (const part of cssParts(clean)) {
    if (skipped) {
      if (part.end === '{') skipped++;
      else if (part.end === '}') skipped--;
      continue;
    }
    if (selector === null) {
      if (part.end !== '{') {
        if (part.text.trim()) removed.add(`CSS „${part.text.trim().slice(0, 60)}“`);
        continue;
      }
      const name = part.text.trim();
      if (!name || BAD_SELECTOR.test(name) || !closed(name)) {
        removed.add(`CSS-Regel „${name.slice(0, 60)}“`);
        skipped = 1;
      } else selector = name;
      continue;
    }
    if (part.end === '{') {
      removed.add('Verschachtelte CSS-Regel');
      skipped = 1;
      continue;
    }
    if (part.text.trim()) {
      const kept = declaration(part.text, palette, removed);
      if (kept) body.push(kept);
    }
    if (part.end === '}') {
      rules.push(`${selector}{${body.join(';')}}`);
      selector = null;
      body = [];
    }
  }
  return rules.join('\n');
}

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface Sanitized {
  /** Markup of allowlisted elements; `<img src>` is only ever `foto:N`. */
  html: string;
  /** The model's own rules, to be nested under the slide. */
  css: string;
  removed: string[];
}

export function sanitizeSlide(source: string, palette: readonly string[]): Sanitized {
  const removed = new Set<string>();
  const sheets: string[] = [];
  const write = (node: AnyNode, depth: number): string => {
    if (node.type === 'text') return escape(node.data);
    if (node.type !== 'tag' && node.type !== 'style' && node.type !== 'script') return '';
    const element = node as Element;
    const tag = element.name.toLowerCase();
    if (!TAGS.has(tag) || depth > 40) {
      removed.add(`<${tag}>`);
      return '';
    }
    if (tag === 'style') {
      const text = element.children.map((c) => (c.type === 'text' ? c.data : '')).join('');
      sheets.push(sanitizeSheet(text, palette, removed));
      return '';
    }
    const attributes: string[] = [];
    for (const [name, value] of Object.entries(element.attribs)) {
      if (name === 'class' && /^[\w -]*$/.test(value)) attributes.push(`class="${value}"`);
      else if (name === 'style') {
        const style = sanitizeDeclarations(value, palette, removed);
        if (style) attributes.push(`style="${escape(style)}"`);
      } else if (name === 'src' && tag === 'img' && PHOTO_REF.test(value)) {
        attributes.push(`src="${value}" alt=""`);
      } else if ((name === 'colspan' || name === 'rowspan') && /^\d{1,2}$/.test(value)) {
        attributes.push(`${name}="${value}"`);
      } else if (name !== 'alt') removed.add(`Attribut ${name.slice(0, 30)}`);
    }
    if (tag === 'img' && !attributes.some((a) => a.startsWith('src='))) {
      removed.add('<img> ohne foto:N');
      return '';
    }
    const open = `<${[tag, ...attributes].join(' ')}>`;
    if (VOID.has(tag)) return open;
    return `${open}${element.children.map((c) => write(c, depth + 1)).join('')}</${tag}>`;
  };
  const $ = load(source, null, false);
  const html = $.root()
    .contents()
    .toArray()
    .map((node) => write(node as AnyNode, 0))
    .join('');
  return { html: html.trim(), css: sheets.filter(Boolean).join('\n'), removed: [...removed] };
}
