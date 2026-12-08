import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { applyLinkPreview, previewDescription } from './previewTags.js';

const indexHtml = readFileSync(
  path.resolve(import.meta.dirname, '../../../web/index.html'),
  'utf8'
);

function content(html: string, key: string): string[] {
  return [
    ...html.matchAll(new RegExp(`<meta\\s+(?:property|name)="${key}"\\s+content="([^"]*)"`, 'g')),
  ].map((m) => m[1]);
}

describe('applyLinkPreview on the real index.html', () => {
  const preview = {
    title: 'Wärmepumpe "einfach" <erklärt> & mehr',
    description: 'Was  eine Wärmepumpe\nmacht.',
    imageUrl: 'https://gruenerator.eu/api/explainables/shared/tok/images/0',
  };
  const html = applyLinkPreview(indexHtml, preview);
  const escaped = 'Wärmepumpe &quot;einfach&quot; &lt;erklärt&gt; &amp; mehr';

  it('replaces every title tag', () => {
    expect(html).toContain(`<title>${escaped} – Grünerator</title>`);
    for (const key of ['og:title', 'twitter:title', 'og:image:alt'])
      expect(content(html, key)).toEqual([escaped]);
  });

  it('replaces every description tag with the flattened text', () => {
    for (const key of ['description', 'og:description', 'twitter:description'])
      expect(content(html, key)).toEqual(['Was eine Wärmepumpe macht.']);
  });

  it('swaps the image and drops the default image size', () => {
    for (const key of ['og:image', 'twitter:image'])
      expect(content(html, key)).toEqual([preview.imageUrl]);
    expect(content(html, 'og:image:width')).toEqual([]);
    expect(content(html, 'og:image:height')).toEqual([]);
  });

  it('keeps the default image and its size without an image of its own', () => {
    const plain = applyLinkPreview(indexHtml, { ...preview, imageUrl: null });
    expect(content(plain, 'og:image')).toEqual(content(indexHtml, 'og:image'));
    expect(content(plain, 'og:image:width')).toEqual(['1200']);
  });

  it('leaves the rest of the document untouched', () => {
    expect(html.length).toBeGreaterThan(indexHtml.length - 200);
    expect(html).toContain('<div id="root">');
    expect(content(html, 'og:url')).toEqual(content(indexHtml, 'og:url'));
  });
});

describe('previewDescription', () => {
  it('cuts long text to 200 characters with an ellipsis', () => {
    const out = previewDescription('a'.repeat(500));
    expect(out).toHaveLength(200);
    expect(out.endsWith('…')).toBe(true);
  });
});
