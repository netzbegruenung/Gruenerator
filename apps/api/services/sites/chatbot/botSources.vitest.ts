import { type PublicSitePost, type PublishedSiteSnapshot } from '@gruenerator/contracts';
import { siteMarkdownToRichText } from '@gruenerator/contracts/site-markdown';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../database/services/DrizzleService.js', () => ({ getDrizzleInstance: () => ({}) }));
vi.mock('../../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {},
}));
vi.mock('../../document-services/index.js', () => ({
  DocumentSearchService: class {},
  getPostgresDocumentService: () => ({}),
}));
vi.mock('../../sync/storeExtractedDocument.js', () => ({ storeExtractedDocument: vi.fn() }));
vi.mock('../../user/ProfileService.js', () => ({ getProfileService: () => ({}) }));
vi.mock('../blog/publicBlog.js', () => ({ publicPosts: vi.fn() }));
vi.mock('../publishedSite.js', () => ({
  parsePublishedSnapshot: vi.fn(),
  publishedSiteQuery: vi.fn(),
}));
vi.mock('../siteService.js', () => ({ publicSiteOrigin: () => 'https://grsites.de' }));

const { faqSourceDoc, planSourceSync, siteSourceDocs, sourceHash } =
  await import('./botSources.js');

const snapshot = {
  site_title: 'Anna Grün',
  tagline: 'Für Musterstadt',
  contact_email: 'anna@example.org',
  contact_phone: '',
  social_links: { instagram: 'https://instagram.com/anna' },
  sections: {
    pages: [
      {
        id: 'start',
        slug: '',
        title: '',
        blocks: [
          {
            id: 'b1',
            type: 'about',
            title: 'Über mich',
            content: siteMarkdownToRichText('Ich bin seit 2019 im Stadtrat.'),
          },
          {
            id: 'b2',
            type: 'text',
            title: 'Versteckt',
            lead: '',
            hidden: true,
            content: siteMarkdownToRichText('Soll niemand lesen.'),
          },
        ],
      },
      {
        id: 'p2',
        slug: 'themen',
        title: 'Themen',
        blocks: [
          {
            id: 'b3',
            type: 'highlights',
            title: 'Kernpunkte',
            items: [{ id: 'i1', title: 'Radwege', text: 'Sichere Radwege für alle.' }],
          },
        ],
      },
      { id: 'p3', slug: 'geheim', title: 'Geheim', hidden: true, blocks: [] },
      { id: 'p4', slug: 'leer', title: 'Leer', blocks: [] },
    ],
  },
} as unknown as PublishedSiteSnapshot;

const post = {
  slug: 'wahlkampf',
  title: 'Wahlkampfauftakt',
  body: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Wir starten am Samstag auf dem Marktplatz.' }],
      },
    ],
  },
  publishedAt: '2026-12-01T10:00:00.000Z',
  authorName: 'Anna',
} as unknown as PublicSitePost;

describe('siteSourceDocs', () => {
  const docs = siteSourceDocs(snapshot, 'anna', 'https://grsites.de', [post]);

  it('reads the visible pages and articles, each with its public address', () => {
    expect(docs.map((d) => [d.key, d.url])).toEqual([
      ['page:start', 'https://grsites.de/anna'],
      ['page:p2', 'https://grsites.de/anna/themen'],
      ['post:wahlkampf', 'https://grsites.de/anna/blog/wahlkampf'],
    ]);
  });

  it('keeps headings, leaves hidden blocks out and adds the contact to the home page', () => {
    const home = docs[0]!.text;
    expect(home).toContain('# Anna Grün – Für Musterstadt');
    expect(home).toContain('## Über mich');
    expect(home).toContain('Stadtrat');
    expect(home).not.toContain('Soll niemand lesen');
    expect(home).toContain('E-Mail: anna@example.org');
    expect(docs[1]!.text).toContain('### Radwege');
    expect(docs[2]!.text).toContain('Veröffentlicht am 2026-12-01 von Anna.');
  });

  it('has no address without a sites origin', () => {
    expect(siteSourceDocs(snapshot, 'anna', null, []).every((d) => d.url === null)).toBe(true);
  });
});

describe('faqSourceDoc', () => {
  it('is one authoritative source, or none', () => {
    expect(faqSourceDoc([])).toBeNull();
    const doc = faqSourceDoc([{ question: 'Wann ist Sprechstunde?', answer: 'Dienstags 17 Uhr.' }]);
    expect(doc).toMatchObject({ key: 'faq', high: true, url: null });
    expect(doc!.text).toContain('## Wann ist Sprechstunde?\n\nDienstags 17 Uhr.');
  });
});

describe('planSourceSync', () => {
  const faq = faqSourceDoc([{ question: 'Frage?', answer: 'Antwort.' }])!;
  const page = siteSourceDocs(snapshot, 'anna', null, [])[0]!;

  it('keeps an unchanged, still linked source and re-reads a changed one', () => {
    const stored = {
      faq: { documentId: 'd1', hash: sourceHash(faq) },
      'page:start': { documentId: 'd2', hash: 'old' },
    };
    expect(planSourceSync([faq, page], stored, new Set(['d1', 'd2']))).toEqual({
      write: [page],
      keep: ['faq'],
      drop: [],
    });
  });

  it('re-reads a source the person took out of the notebook', () => {
    const stored = { faq: { documentId: 'd1', hash: sourceHash(faq) } };
    expect(planSourceSync([faq], stored, new Set()).write).toEqual([faq]);
  });

  it('drops what is no longer wanted', () => {
    const stored = { 'page:gone': { documentId: 'd9', hash: 'x' } };
    expect(planSourceSync([], stored, new Set(['d9']))).toEqual({
      write: [],
      keep: [],
      drop: ['d9'],
    });
  });
});
