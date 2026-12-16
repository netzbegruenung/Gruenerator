import { describe, expect, it } from 'vitest';

import {
  articleDocToMarkdown,
  articleMarkdownToDoc,
  siteMarkdownToRichText,
} from '../richtext/siteMarkdown.js';

import {
  articleDocSchema,
  RESERVED_POST_SLUGS,
  sitePostPublishProblems,
  sitePostSlugProblem,
} from './siteBlog.js';
import { RESERVED_PAGE_SLUGS } from './sites.js';

const STOCK = '/api/image-picker/stock-image/wald.jpg';

describe('article markdown', () => {
  it('reads a quote and a picture on its own line and writes them back', () => {
    const md = `Ein Absatz.\n\n> Ein Zitat.\n\n![Ein Wald](${STOCK})\n\n## Weiter`;
    const doc = articleMarkdownToDoc(md);
    expect(doc.content?.map((node) => node.type)).toEqual([
      'paragraph',
      'blockquote',
      'image',
      'heading',
    ]);
    expect(articleDocSchema.safeParse(doc).success).toBe(true);
    expect(articleDocToMarkdown(doc)).toBe(md);
  });

  it('keeps a picture reference as written for the API to resolve', () => {
    const doc = articleMarkdownToDoc('![Plakat](mediathek:abc123)');
    expect(doc.content?.[0]).toEqual({
      type: 'image',
      attrs: { src: 'mediathek:abc123', alt: 'Plakat' },
    });
    // Unresolved, it is not yet a picture a site may show.
    expect(articleDocSchema.safeParse(doc).success).toBe(false);
  });

  it('leaves the Website flavour without quote and picture nodes', () => {
    const doc = siteMarkdownToRichText('> Zitat');
    expect(doc.content?.map((node) => node.type)).toEqual(['paragraph']);
  });
});

describe('article rules', () => {
  it('refuses outside pictures', () => {
    const doc = {
      type: 'doc' as const,
      content: [{ type: 'image' as const, attrs: { src: 'https://example.org/a.jpg', alt: '' } }],
    };
    expect(articleDocSchema.safeParse(doc).success).toBe(false);
  });

  it('checks addresses and reserves the archive words', () => {
    expect(sitePostSlugProblem('mein-artikel')).toBeNull();
    expect(sitePostSlugProblem('Mein Artikel')).not.toBeNull();
    for (const slug of RESERVED_POST_SLUGS) expect(sitePostSlugProblem(slug)).not.toBeNull();
    expect(RESERVED_PAGE_SLUGS).toContain('blog');
  });

  it('names what keeps a draft from going online', () => {
    expect(
      sitePostPublishProblems({ title: ' ', slug: '', body: { type: 'doc', content: [] } }).map(
        (issue) => issue.field
      )
    ).toEqual(['title', 'slug', 'body']);
  });
});
