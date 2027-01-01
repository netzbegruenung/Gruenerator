import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { decodeSiteDraft, duplicateSiteBlock, seedSiteDoc } from '../richtext/siteDoc.js';

import { type RichTextDoc } from './richtext.js';
import { siteDraftFromSite } from './siteDraft.js';
import {
  buildSitePreviewSnapshot,
  buildSiteSnapshot,
  type SiteBlock,
  SITE_MEMBER_LINKS,
  type SiteSnapshotSource,
} from './sites.js';

const homeOnly = (blocks: SiteBlock[]) => [{ id: 'start', slug: '', title: '', blocks }];

const rich = (text: string): RichTextDoc => ({
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Abschnitt' }] },
    { type: 'paragraph', content: [{ type: 'text', text }] },
  ],
});
const long = (n: number) => 'x'.repeat(n + 1);

/** One filled block per new type, and a patch that breaks one of its limits. */
const CASES: { block: SiteBlock; broken: Record<string, unknown> }[] = [
  {
    block: {
      id: 'tx',
      type: 'text',
      title: 'Warum ich kandidiere',
      lead: 'Unsere Stadt kann mehr.',
      content: rich('Zwei Absätze über mich.'),
    },
    broken: { lead: long(400) },
  },
  {
    block: {
      id: 'qu',
      type: 'quote',
      text: 'Wer etwas verändern will, muss mitmachen.',
      author: 'Mira Sommer',
      role: 'Kandidatin für den Gemeinderat',
    },
    broken: { text: long(300) },
  },
  {
    block: {
      id: 'ca',
      type: 'callout',
      title: 'Immer auf dem Laufenden',
      text: 'Einmal im Monat, was im Gemeinderat passiert.',
      buttonLabel: 'Zum Newsletter',
      buttonUrl: '#kontakt',
    },
    broken: { buttonUrl: 'javascript:alert(1)' },
  },
  {
    block: {
      id: 'hl',
      type: 'highlights',
      title: 'Wofür ich stehe',
      items: [
        { id: 'h1', title: 'Sicher mit dem Rad', text: 'Durchgehende Radwege zu jeder Schule.' },
        { id: 'h2', title: 'Bezahlbar wohnen', text: 'Mehr Genossenschaften, weniger Leerstand.' },
        { id: 'h3', title: 'Kühle Plätze', text: 'Bäume und Trinkbrunnen in jedem Viertel.' },
      ],
    },
    broken: { title: long(120) },
  },
  {
    block: {
      id: 'ms',
      type: 'milestones',
      title: 'Was ich erreicht habe',
      items: [
        { id: 'm1', title: '2021: Tempo 30 vor allen Schulen', text: 'Sicherer Schulweg.' },
        { id: 'm2', title: '2022: Solardach auf dem Rathaus', text: 'Strom für 40 Haushalte.' },
      ],
    },
    broken: { title: long(120) },
  },
  {
    block: {
      id: 'fq',
      type: 'faq',
      title: 'Fragen und Antworten',
      items: [
        { id: 'f1', title: 'Wann ist die Wahl?', content: rich('Am 8. März.') },
        { id: 'f2', title: 'Wie kann ich helfen?', content: rich('Komm zum Infostand.') },
      ],
    },
    broken: { title: long(120) },
  },
];

const source = (block: SiteBlock): SiteSnapshotSource => ({
  site_title: 'Anna Beispiel',
  tagline: '',
  profile_image: '',
  theme: 'dunkel',
  contact_email: '',
  contact_phone: '',
  social_links: {},
  legal: {
    name: 'Anna Beispiel',
    street: 'Hauptstraße 1',
    postal_code: '10115',
    city: 'Berlin',
    email: 'anna@example.org',
  },
  sections: { pages: homeOnly([{ id: 'hero', type: 'hero' }, block]) },
});

const seeded = (block: SiteBlock) => {
  const ydoc = new Y.Doc();
  seedSiteDoc(ydoc, siteDraftFromSite(source(block)), '2026-12-10T10:00:00.000Z');
  return ydoc;
};

describe('callout link', () => {
  it('points a party member link at the member page of the site country', () => {
    const block = { ...CASES[2]!.block, buttonUrl: SITE_MEMBER_LINKS['de-DE'] } as SiteBlock;
    const built = buildSiteSnapshot(source(block), 'de-AT');
    expect(built.ok && built.snapshot.sections.pages[0]!.blocks[1]).toMatchObject({
      buttonUrl: SITE_MEMBER_LINKS['de-AT'],
    });
  });
});

describe('bar under a heading', () => {
  it('reaches the publish snapshot when on', () => {
    const block = { ...CASES[0]!.block, headingBar: true } as SiteBlock;
    const built = buildSiteSnapshot(source(block), 'de-DE');
    expect(built.ok && built.snapshot.sections.pages[0]!.blocks[1]).toMatchObject({
      headingBar: true,
    });
  });

  it('keeps a stored value that is not a boolean out of the preview', () => {
    const block = { ...CASES[0]!.block, headingBar: 'ja' } as unknown as SiteBlock;
    const preview = buildSitePreviewSnapshot(source(block), 'de-DE');
    expect(preview.sections.pages[0]!.blocks[1]).toMatchObject({ headingBar: undefined });
  });
});

describe('layout variants', () => {
  const text = (extra: Record<string, unknown>) =>
    ({
      id: 'tx',
      type: 'text',
      title: 'Weg',
      lead: '',
      content: rich('Hallo'),
      ...extra,
    }) as SiteBlock;

  it('reaches the publish snapshot: a picture beside a text and the grid columns', () => {
    const built = buildSiteSnapshot(
      source(text({ imageUrl: '/api/share/abcdef12/preview', imagePosition: 'links' })),
      'de-DE'
    );
    expect(built.ok && built.snapshot.sections.pages[0]!.blocks[1]).toMatchObject({
      imageUrl: '/api/share/abcdef12/preview',
      imagePosition: 'links',
    });
    const themes = { id: 'th', type: 'themes', columns: 2, items: [] } as SiteBlock;
    const grid = buildSiteSnapshot(source(themes), 'de-DE');
    expect(grid.ok && grid.snapshot.sections.pages[0]!.blocks[1]).toMatchObject({ columns: 2 });
  });

  it('keeps a text block without a picture as it was', () => {
    const built = buildSiteSnapshot(source(text({})), 'de-DE');
    expect(built.ok && built.snapshot.sections.pages[0]!.blocks[1]).not.toHaveProperty('imageUrl');
  });

  it('drops a stored value out of range from the preview', () => {
    const preview = buildSitePreviewSnapshot(source(text({ imagePosition: 'oben' })), 'de-DE');
    expect(preview.sections.pages[0]!.blocks[1]).toMatchObject({ imagePosition: undefined });
  });
});

describe.each(CASES.map((c) => [c.block.type, c] as const))(
  '%s block',
  (_type, { block, broken }) => {
    it('passes the publish snapshot when filled', () => {
      const built = buildSiteSnapshot(source(block), 'de-DE');
      expect(built.ok).toBe(true);
      if (built.ok) expect(built.snapshot.sections.pages[0]!.blocks[1]).toEqual(block);
    });

    it('fails publishing, and the preview keeps the block with that field reset', () => {
      const bad = { ...block, ...broken } as SiteBlock;
      expect(buildSiteSnapshot(source(bad), 'de-DE').ok).toBe(false);
      const preview = buildSitePreviewSnapshot(source(bad), 'de-DE');
      expect(preview.sections.pages[0]!.blocks.map((b) => b.type)).toEqual(['hero', block.type]);
    });

    it('seeds, decodes and duplicates unchanged', () => {
      const ydoc = seeded(block);
      expect(decodeSiteDraft(ydoc).pages[0]!.blocks[1]).toEqual(block);
      const copyId = duplicateSiteBlock(ydoc, block.id);
      const copy = decodeSiteDraft(ydoc).pages[0]!.blocks.find((b) => b.id === copyId);
      const strip = (b: SiteBlock | undefined) =>
        b && 'items' in b
          ? { ...b, id: '', items: b.items.map((item) => ({ ...item, id: '' })) }
          : { ...b, id: '' };
      expect(strip(copy)).toEqual(strip(block));
    });
  }
);
