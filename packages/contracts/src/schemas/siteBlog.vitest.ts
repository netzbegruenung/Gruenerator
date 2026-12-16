import { describe, expect, it } from 'vitest';

import {
  articleDocToMarkdown,
  articleMarkdownToDoc,
  docMarkdownToArticle,
  dropTitleHeading,
  shortenToExcerpt,
  siteMarkdownToRichText,
} from '../richtext/siteMarkdown.js';

import {
  type ArticleDoc,
  articleDocSchema,
  isArticleDocEmpty,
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

describe('dropTitleHeading', () => {
  it('drops only a first heading equal to the title', () => {
    expect(dropTitleHeading('# Neue Fahrradstraße\n\nText', 'Neue  Fahrradstraße')).toBe('Text');
    expect(dropTitleHeading('## Anders\n\nText', 'Titel')).toBe('## Anders\n\nText');
    expect(dropTitleHeading('Text\n\n## Titel', 'Titel')).toBe('Text\n\n## Titel');
    expect(dropTitleHeading('## Titel', '')).toBe('## Titel');
    expect(dropTitleHeading('\n  ## Titel ##  \n\nText', 'Titel')).toBe('Text');
    expect(dropTitleHeading('# Titel', 'Titel')).toBe('');
    const tabs = '#' + '\t\t'.repeat(50_000) + 'x';
    const started = Date.now();
    expect(dropTitleHeading(tabs, 'Titel')).toBe(tabs);
    expect(Date.now() - started).toBeLessThan(200);
  });
});

describe('docMarkdownToArticle', () => {
  it('drops the title heading, keeps site pictures and leaves out the rest', () => {
    const { body, excerpt, droppedImages } = docMarkdownToArticle(
      [
        '# Radweg jetzt',
        '',
        'Wir wollen **mehr** Radwege. Der Rest folgt.',
        '',
        `![Wald](${STOCK})`,
        '',
        '![Platzhalter](/images/tiptap-ui-placeholder-image.jpg)',
        '',
        '![Fremd](https://example.org/a.png)',
      ].join('\n'),
      'Radweg jetzt'
    );
    expect(droppedImages).toBe(2);
    expect(excerpt).toBe('Wir wollen mehr Radwege. Der Rest folgt.');
    expect(articleDocSchema.safeParse(body).success).toBe(true);
    expect(articleDocToMarkdown(body)).toBe(
      `Wir wollen **mehr** Radwege. Der Rest folgt.\n\n![Wald](${STOCK})`
    );
  });

  it('takes the first paragraph with text as the teaser, none for an empty doc', () => {
    expect(docMarkdownToArticle('## Teil 1\n\nErster Absatz.', 'Titel').excerpt).toBe(
      'Erster Absatz.'
    );
    const empty = docMarkdownToArticle('', 'Titel');
    expect(empty.excerpt).toBe('');
    expect(isArticleDocEmpty(empty.body)).toBe(true);
  });
});

describe('tables in markdown', () => {
  it('keep their text, one paragraph per row', () => {
    const md = 'Vorher\n\n| **Jahr** | Kilometer |\n| --- | --- |\n| 2027 | 12 |\n\nNachher';
    expect(articleDocToMarkdown(articleMarkdownToDoc(md))).toBe(
      'Vorher\n\n**Jahr** · Kilometer\n\n2027 · 12\n\nNachher'
    );
  });
});

describe('shortenToExcerpt', () => {
  it('cuts after a sentence, else at a word', () => {
    const sentence = 'Ein Satz. '.repeat(40).trim();
    const cut = shortenToExcerpt(sentence, 50);
    expect(cut.length).toBeLessThanOrEqual(50);
    expect(cut.endsWith('.')).toBe(true);
    const words = shortenToExcerpt('wort '.repeat(80).trim(), 50);
    expect(words.length).toBeLessThanOrEqual(50);
    expect(words.endsWith('wort…')).toBe(true);
    expect(shortenToExcerpt('kurz', 50)).toBe('kurz');
  });
});
