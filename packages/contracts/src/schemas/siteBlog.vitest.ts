import { getSchema } from '@tiptap/core';
import { describe, expect, it } from 'vitest';

import { articleRichTextExtensions, renderArticleToHTMLString } from '../richtext/index.js';
import {
  articleDocToMarkdown,
  dropTitleHeading,
  siteMarkdownToRichText,
} from '../richtext/siteMarkdown.js';

import {
  type ArticleDoc,
  type ArticleNode,
  articleDocSchema,
  articleDocShapeSchema,
  RESERVED_POST_SLUGS,
  sitePostPublishProblems,
  sitePostSlugProblem,
} from './siteBlog.js';
import { RESERVED_PAGE_SLUGS } from './sites.js';

const STOCK = '/api/image-picker/stock-image/wald.jpg';

const para = (value: string): ArticleNode => ({
  type: 'paragraph',
  content: [{ type: 'text', text: value }],
});

/** One of each block the article adds to the Website's set. */
const blocks: ArticleDoc = {
  type: 'doc',
  content: [
    { type: 'blockquote', attrs: { cite: 'Anna' }, content: [para('Mehr Platz.')] },
    { type: 'infoBox', content: [para('Kurz.')] },
    { type: 'horizontalRule' },
    { type: 'image', attrs: { src: STOCK, alt: 'Wald', caption: 'Herbst' } },
  ],
};

describe('article markdown', () => {
  it('writes quote source, info box, divider and picture', () => {
    expect(articleDocSchema.safeParse(blocks).success).toBe(true);
    expect(articleDocToMarkdown(blocks)).toBe(
      `> Mehr Platz.\n>\n> — Anna\n\n> [!info]\n> Kurz.\n\n---\n\n![Wald](${STOCK} "Herbst")`
    );
  });

  it('refuses an overlong caption', () => {
    const doc: ArticleDoc = {
      type: 'doc',
      content: [{ type: 'image', attrs: { src: STOCK, alt: 'Wald', caption: 'x'.repeat(301) } }],
    };
    expect(articleDocSchema.safeParse(doc).success).toBe(false);
  });

  it('reads Markdown for the Website without article blocks, a table row by row', () => {
    const md = '> Zitat\n\n---\n\n| **Jahr** | Kilometer |\n| --- | --- |\n| 2027 | 12 |';
    const doc = siteMarkdownToRichText(md);
    expect(doc.content?.every((node) => node.type === 'paragraph')).toBe(true);
    expect(articleDocToMarkdown(doc as unknown as ArticleDoc)).toBe(
      'Zitat\n\n**Jahr** · Kilometer\n\n2027 · 12'
    );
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

  const text = (value: string) => ({ type: 'doc' as const, content: [para(value)] });
  const cell = { type: 'tableCell' as const, content: [{ type: 'paragraph' as const }] };
  const table = {
    type: 'table' as const,
    content: [{ type: 'tableRow' as const, content: Array.from({ length: 5_001 }, () => cell) }],
  };
  const image = { type: 'image' as const, attrs: { src: STOCK, alt: 'a'.repeat(201) } };

  it.each<[string, Partial<Parameters<typeof sitePostPublishProblems>[0]>, [string, string][]]>([
    ['nothing', {}, []],
    ['the longest title and text', { title: 't'.repeat(140), body: text('a'.repeat(40_000)) }, []],
    [
      'an empty draft',
      { title: ' ', body: { type: 'doc', content: [] } },
      [
        ['title', 'Der Titel fehlt'],
        ['body', 'Der Text fehlt'],
      ],
    ],
    [
      'the title a new document is born with',
      { title: ' Neues Dokument ' },
      [['title', 'Der Titel fehlt']],
    ],
    [
      'a long title',
      { title: 't'.repeat(141) },
      [['title', 'Der Titel ist länger als 140 Zeichen']],
    ],
    [
      'a long text',
      { body: text('a'.repeat(40_001)) },
      [['body', 'Der Text ist länger als 40.000 Zeichen']],
    ],
    [
      'open suggestions',
      { openSuggestions: true },
      [['body', 'Im Dokument sind noch Änderungsvorschläge offen']],
    ],
    [
      'a reserved address',
      { slug: 'kategorie' },
      [['slug', 'Diese Adresse ist für das Blog reserviert']],
    ],
    [
      'big tables and long picture details',
      { body: { type: 'doc', content: [para('x'), table, image, image] } },
      [
        ['body', 'Die Tabellen sind zu groß (5001 von höchstens 5000 Zellen)'],
        ['body', 'Bildbeschreibung zu lang'],
      ],
    ],
  ])('names what keeps a draft from going online: %s', (_name, post, problems) => {
    expect(
      sitePostPublishProblems({ title: 'Titel', slug: '', body: text('Text'), ...post }).map(
        (issue) => [issue.field, issue.message]
      )
    ).toEqual(problems);
  });
});

describe('article HTML (RSS)', () => {
  it('writes quote source, info box, divider and caption with credit', async () => {
    const { renderArticleToHTMLString } = await import('../richtext/index.js');
    const html = renderArticleToHTMLString(blocks, 'https://grsites.de');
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

describe('tables in articles', () => {
  const cell = (type: ArticleNode['type'], value: string, attrs = {}): ArticleNode => ({
    type,
    attrs: { colspan: 1, rowspan: 1, ...attrs },
    content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
  });
  const table: ArticleDoc = {
    type: 'doc',
    content: [
      {
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [cell('tableHeader', 'Jahr'), cell('tableHeader', 'a|b', { colspan: 2 })],
          },
          {
            type: 'tableRow',
            content: [
              cell('tableCell', '2026', { rowspan: 2 }),
              cell('tableCell', 'x'),
              cell('tableCell', 'y'),
            ],
          },
          { type: 'tableRow', content: [cell('tableCell', 'z'), cell('tableCell', 'w')] },
        ],
      },
    ],
  };

  it('accepts a table and refuses a broken span', () => {
    expect(articleDocSchema.safeParse(table).success).toBe(true);
    const broken = {
      type: 'doc',
      content: [{ type: 'table', content: [cell('tableCell', 'a', { colspan: 0 })] }],
    };
    expect(articleDocSchema.safeParse(broken).success).toBe(false);
  });

  it('writes a pipe table as Markdown', () => {
    expect(articleDocToMarkdown(table)).toBe(
      ['| Jahr | a\\|b |  |', '| --- | --- | --- |', '| 2026 | x | y |', '|  | z | w |'].join('\n')
    );
  });

  it('keeps a table that sits in a list item', () => {
    const inList: ArticleDoc = {
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [{ type: 'listItem', content: [{ type: 'paragraph' }, table.content![0]!] }],
        },
      ],
    };
    expect(articleDocToMarkdown(inList)).toContain('| 2026 | x | y |');
  });

  it('is kept by an editor built from the article set', () => {
    const node = getSchema(articleRichTextExtensions).nodeFromJSON(table);
    expect(() => node.check()).not.toThrow();
    expect(node.toJSON()).toEqual(table);
  });

  it('renders the table for the feed', () => {
    const html = renderArticleToHTMLString(table, 'https://example.org');
    expect(html).toContain('<table');
    expect(html).toMatch(/<th[^>]*colspan="2"/);
    expect(html).toMatch(/<td[^>]*rowspan="2"/);
    expect(html).not.toContain('colspan="1"');
  });
});

describe('reading without length limits', () => {
  const long: ArticleDoc = {
    type: 'doc',
    content: [
      {
        type: 'blockquote',
        attrs: { cite: 'c'.repeat(500) },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a'.repeat(50_000) }] }],
      },
    ],
  };

  it('takes what publishing refuses, and still no outside picture', () => {
    expect(articleDocSchema.safeParse(long).success).toBe(false);
    expect(articleDocShapeSchema.safeParse(long).success).toBe(true);
    const outside = {
      type: 'doc',
      content: [{ type: 'image', attrs: { src: 'https://evil.example/x.png' } }],
    };
    expect(articleDocShapeSchema.safeParse(outside).success).toBe(false);
  });
});

describe('table limits', () => {
  const cell = (attrs = {}): ArticleNode => ({
    type: 'tableCell',
    attrs,
    content: [{ type: 'paragraph' }],
  });
  const tableOf = (rows: ArticleNode[][]): ArticleDoc => ({
    type: 'doc',
    content: [{ type: 'table', content: rows.map((content) => ({ type: 'tableRow', content })) }],
  });

  it.each(['colspan', 'rowspan'])('refuses a huge %s in both schemas', (name) => {
    const huge = tableOf([[cell({ [name]: 1e9 })]]);
    expect(articleDocSchema.safeParse(huge).success).toBe(false);
    expect(articleDocShapeSchema.safeParse(huge).success).toBe(false);
    expect(articleDocSchema.safeParse(tableOf([[cell({ [name]: 100 })]])).success).toBe(true);
  });

  it('limits the number of cells for publishing only', () => {
    const many = (n: number) => tableOf([Array.from({ length: n }, () => cell())]);
    expect(articleDocSchema.safeParse(many(5000)).success).toBe(true);
    expect(articleDocSchema.safeParse(many(5001)).success).toBe(false);
    expect(articleDocShapeSchema.safeParse(many(5001)).success).toBe(true);
  });

  it('writes Markdown that grows with the cells, not with the spans', () => {
    const rows = Array.from({ length: 3000 }, () => [
      cell({ colspan: 100, rowspan: 100 }),
      cell({ colspan: 100 }),
    ]);
    rows[0] = Array.from({ length: 2000 }, () => cell({ colspan: 100 }));
    const started = performance.now();
    const markdown = articleDocToMarkdown(tableOf(rows));
    expect(performance.now() - started).toBeLessThan(500);
    expect(markdown.length).toBeLessThan(400_000);
  });
});
