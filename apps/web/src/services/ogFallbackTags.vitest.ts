/**
 * index.html is the link-preview fallback for every route without its own
 * preview, and one file serves every instance and every route. The tags in it
 * stay host-neutral; the nginx in apps/web/Dockerfile fills in the requesting
 * host and path with `sub_filter` (#5629). That coupling is a plain string
 * match on both sides — reformatting a meta tag would silently bring back the
 * relative og:image that WhatsApp and Signal drop. This test applies the
 * Dockerfile's substitutions to index.html and checks the result.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const WEB_ROOT = path.resolve(import.meta.dirname, '../..');
const dockerfile = readFileSync(path.join(WEB_ROOT, 'Dockerfile'), 'utf8');
const indexHtml = readFileSync(path.join(WEB_ROOT, 'index.html'), 'utf8');

const substitutions = [...dockerfile.matchAll(/^\s*sub_filter '([^']+)' '([^']+)';$/gm)].map(
  (m) => ({ from: m[1], to: m[2] })
);

function served(host: string, pagePath = '/'): string {
  let html = indexHtml;
  for (const { from, to } of substitutions)
    html = html.replaceAll(from, to.replaceAll('$host', host).replaceAll('$page_path', pagePath));
  return html;
}

function metaContent(html: string, property: string): string[] {
  return [
    ...html.matchAll(new RegExp(`(?:property|name)="${property}" content="([^"]*)"`, 'g')),
  ].map((m) => m[1]);
}

function canonical(html: string): string[] {
  return [...html.matchAll(/rel="canonical" href="([^"]*)"/g)].map((m) => m[1]);
}

describe('generic OG fallback (index.html + apps/web/Dockerfile)', () => {
  it('turns every preview URL absolute for the requesting host', () => {
    const html = served('beta.gruenerator.eu');
    expect(metaContent(html, 'og:image')).toEqual(['https://beta.gruenerator.eu/og-image.png']);
    expect(metaContent(html, 'twitter:image')).toEqual([
      'https://beta.gruenerator.eu/og-image.png',
    ]);
    expect(metaContent(html, 'og:url')).toEqual(['https://beta.gruenerator.eu/']);
    expect(metaContent(html, 'twitter:url')).toEqual(['https://beta.gruenerator.eu/']);
  });

  it('points canonical, og:url and twitter:url at the requested page', () => {
    const html = served('gruenerator.eu', '/datenschutz');
    expect(canonical(html)).toEqual(['https://gruenerator.eu/datenschutz']);
    expect(metaContent(html, 'og:url')).toEqual(['https://gruenerator.eu/datenschutz']);
    expect(metaContent(html, 'twitter:url')).toEqual(['https://gruenerator.eu/datenschutz']);
  });

  it('keeps index.html itself free of any instance host', () => {
    for (const property of ['og:image', 'twitter:image', 'og:url', 'twitter:url']) {
      for (const value of metaContent(indexHtml, property)) expect(value).toMatch(/^\//);
    }
    expect(canonical(indexHtml)).toEqual(['/']);
    expect(indexHtml).not.toMatch(/https?:\/\/(www\.)?gruenerator\.(de|eu|at)/);
  });

  it('applies every substitution to index.html', () => {
    for (const { from } of substitutions) expect(indexHtml).toContain(from);
  });

  it('rewrites on every occurrence, not just the first', () => {
    expect(dockerfile).toMatch(/^\s*sub_filter_once off;$/m);
  });
});
