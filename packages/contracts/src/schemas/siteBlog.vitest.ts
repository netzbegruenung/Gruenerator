import { describe, expect, it } from 'vitest';

import {
  articleDocToMarkdown,
  articleMarkdownToDoc,
  siteMarkdownToRichText,
} from '../richtext/siteMarkdown.js';

import {
  type ArticleDoc,
  articleDocSchema,
  keepPictureDetails,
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
      attrs: { src: 'mediathek:abc123', alt: 'Plakat', caption: '' },
    });
    // Unresolved, it is not yet a picture a site may show.
    expect(articleDocSchema.safeParse(doc).success).toBe(false);
  });

  it('writes and reads the article blocks: quote source, info box, divider, caption', () => {
    const md = [
      '> Mehr Platz für alle.',
      '>',
      '> — Anna Grün, Stadträtin',
      '',
      '> [!info]',
      '> Ausleihe ab 1 Euro.',
      '>',
      '> - montags',
      '> - freitags',
      '',
      '---',
      '',
      `![Ein Wald](${STOCK} "Der Stadtwald im Herbst")`,
    ].join('\n');
    const doc = articleMarkdownToDoc(md);
    expect(doc.content?.map((node) => node.type)).toEqual([
      'blockquote',
      'infoBox',
      'horizontalRule',
      'image',
    ]);
    expect(doc.content?.[0]?.attrs).toEqual({ cite: 'Anna Grün, Stadträtin' });
    expect(doc.content?.[0]?.content).toHaveLength(1);
    expect(doc.content?.[1]?.content?.map((node) => node.type)).toEqual([
      'paragraph',
      'bulletList',
    ]);
    expect(doc.content?.[3]?.attrs?.['caption']).toBe('Der Stadtwald im Herbst');
    expect(articleDocSchema.safeParse(doc).success).toBe(true);
    expect(articleDocToMarkdown(doc)).toBe(md);
  });

  it('keeps a quote whose last line is ordinary text as it is', () => {
    const doc = articleMarkdownToDoc('> Erste Zeile.\n>\n> Zweite Zeile.');
    expect(doc.content?.[0]?.attrs).toEqual({ cite: '' });
    expect(doc.content?.[0]?.content).toHaveLength(2);
  });

  it('keeps credit and width of a picture the Markdown cannot carry', () => {
    const stored: ArticleDoc = {
      type: 'doc',
      content: [
        {
          type: 'image',
          attrs: { src: STOCK, alt: 'Wald', caption: 'alt', credit: 'Foto: Anna', wide: true },
        },
      ],
    };
    const rewritten = articleMarkdownToDoc(
      `Neu davor.\n\n![Ein Wald](${STOCK} "Neu")\n\n![Anderes](/api/image-picker/stock-image/see.jpg)`
    );
    const kept = keepPictureDetails(rewritten, stored);
    expect(kept.content?.[1]?.attrs).toEqual({
      src: STOCK,
      alt: 'Ein Wald',
      caption: 'Neu',
      credit: 'Foto: Anna',
      wide: true,
    });
    expect(kept.content?.[2]?.attrs?.['credit']).toBeUndefined();
  });

  it('refuses an overlong caption', () => {
    const doc: ArticleDoc = {
      type: 'doc',
      content: [{ type: 'image', attrs: { src: STOCK, alt: 'Wald', caption: 'x'.repeat(301) } }],
    };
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

describe('article HTML (RSS)', () => {
  it('writes quote source, info box, divider and caption with credit', async () => {
    const { renderArticleToHTMLString } = await import('../richtext/index.js');
    const html = renderArticleToHTMLString(
      articleMarkdownToDoc(
        `> Mehr Platz.\n>\n> — Anna\n\n> [!info]\n> Kurz.\n\n---\n\n![Wald](${STOCK} "Herbst")`
      ),
      'https://grsites.de'
    );
    expect(html).toContain(
      '<figure><blockquote><p>Mehr Platz.</p></blockquote><figcaption>— Anna</figcaption></figure>'
    );
    expect(html).toContain('<aside data-info-box=""><p>Kurz.</p></aside>');
    expect(html).toContain('<hr/>');
    expect(html).toContain(
      `<figure><img src="https://grsites.de${STOCK}" alt="Wald"/><figcaption>Herbst</figcaption></figure>`
    );
  });
});
