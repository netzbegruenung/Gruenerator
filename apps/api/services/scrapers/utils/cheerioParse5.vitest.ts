/**
 * Guards the pnpm override that forces parse5 8.1.1 (+ tree adapter 8.0.0) under cheerio,
 * which still declares parse5 ^7 (GHSA-wp8c-jm64-5g84). See pnpm-workspace.yaml.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';

import { extractCleanText, htmlToStructuredText } from './htmlCleaner.js';

const require = createRequire(import.meta.url);

const PAGE = `<!doctype html><html><head><title>Klima &amp; Verkehr</title>
<meta name="description" content="Unser Plan f&uuml;r 2030"></head>
<body><h1>Mobilit&auml;t</h1><p>Erster Absatz &ndash; mit&nbsp;Entit&auml;ten &euro;.</p>
<h2>Zahlen</h2><table><tr><th>Jahr<th>Wert<tr><td>2030<td>42 %</table>
<p>Unclosed <b>bold <i>italic</p><ul><li>eins<li>zwei</ul></body></html>`;

describe('cheerio on the forced parse5 version', () => {
  it('resolves parse5 >= 8.1.1 for cheerio', () => {
    // parse5's exports map hides package.json, so locate the entry and read the file beside it.
    const entry = createRequire(require.resolve('cheerio')).resolve('parse5');
    const pkgPath = path.join(
      entry.slice(0, entry.lastIndexOf('node_modules/parse5') + 19),
      'package.json'
    );
    const parse5 = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version: string };
    const [major, minor, patch] = parse5.version.split('.').map(Number);
    expect(major).toBe(8);
    expect(minor > 1 || (minor === 1 && patch >= 1)).toBe(true);
  });

  it('parses a realistic page with entities, tables and malformed markup', () => {
    const $ = cheerio.load(PAGE);
    expect($('title').text()).toBe('Klima & Verkehr');
    expect($('meta[name=description]').attr('content')).toBe('Unser Plan für 2030');
    expect($('h1').text()).toBe('Mobilität');
    expect($('p').first().text()).toContain('mit\u00a0Entitäten €');
    expect(
      $('table td')
        .map((_, e) => $(e).text())
        .get()
    ).toEqual(['2030', '42 %']);
    expect($('li').length).toBe(2);
    expect($('b i').length).toBeGreaterThanOrEqual(1);
  });

  it('survives a lone surrogate in text and in a fragment', () => {
    const $ = cheerio.load('<p>a\uD800b</p><p>\uDC00</p>');
    expect($('p').length).toBe(2);
    expect($('p').first().text()).toMatch(/^a.b$/);
    const frag = cheerio.load('<span>x\uD800</span>', null, false);
    expect(frag('span').length).toBe(1);
  });

  it('round-trips through html() serialisation', () => {
    const $ = cheerio.load('<div><p class="a">Hallo &amp; <em>Welt</em></p></div>');
    expect($('div').html()).toBe('<p class="a">Hallo &amp; <em>Welt</em></p>');
  });

  it('keeps the scraper helpers working', () => {
    const structured = htmlToStructuredText(PAGE);
    expect(structured).toContain('Mobilität');
    expect(structured).toContain('Zahlen');
    expect(extractCleanText(PAGE)).toContain('Erster Absatz');
  });

  it('loads via require() like a CJS consumer', () => {
    const cjs = require('cheerio') as typeof cheerio;
    expect(cjs.load('<p>ok</p>')('p').text()).toBe('ok');
  });
});
