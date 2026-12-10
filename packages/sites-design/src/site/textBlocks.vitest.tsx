import { type PublishedSiteSnapshot, type SiteBlock } from '@gruenerator/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { blockGrounds } from '../model/grounds.js';
import { sitePaths } from '../model/paths.js';
import { type SiteRenderMode } from '../model/visibility.js';
import { emptyTextBlocks, textBlocksSnapshot, withBlocks } from '../testing/fixtures.js';

import { type SiteEditSlots } from './layout.js';
import { SiteBody } from './SiteBody.js';

const links = { ...sitePaths('anna'), report: 'mailto:melden@example.org' };
const html = (s: PublishedSiteSnapshot, mode: SiteRenderMode = 'public', edit?: SiteEditSlots) =>
  renderToStaticMarkup(<SiteBody snapshot={s} links={links} mode={mode} edit={edit} />);
const section = (markup: string, type: string) => {
  const start = markup.indexOf(`data-block-type="${type}"`);
  if (start === -1) return '';
  const end = markup.indexOf('</section>', start);
  return markup.slice(start, end);
};
const slots = () => {
  const fields: string[] = [];
  const edit: SiteEditSlots = {
    text: (field) => {
      fields.push(field);
      return <span data-slot={field} />;
    },
    richText: (field) => {
      fields.push(field);
      return <span data-slot={field} />;
    },
  };
  return { edit, fields };
};

/** Per type: its anchor and the `data-field` leaves the editor must reach. */
const TYPES: [type: SiteBlock['type'], anchor: string, fields: string[]][] = [
  ['text', 'text', ['blocks.tx.title', 'blocks.tx.lead', 'blocks.tx.content']],
  ['quote', 'zitat', ['blocks.qu.text', 'blocks.qu.author', 'blocks.qu.role']],
  ['callout', 'aufruf', ['blocks.ca.title', 'blocks.ca.text', 'blocks.ca.buttonLabel']],
  [
    'highlights',
    'kernpunkte',
    ['blocks.hl.title', 'blocks.hl.items.h1.title', 'blocks.hl.items.h1.text'],
  ],
  [
    'milestones',
    'erfolge',
    ['blocks.ms.title', 'blocks.ms.items.m1.title', 'blocks.ms.items.m1.text'],
  ],
  ['faq', 'fragen', ['blocks.fq.title', 'blocks.fq.items.f1.title', 'blocks.fq.items.f1.content']],
];

describe.each(TYPES)('%s block', (type, anchor, fields) => {
  it('renders on the public page with its anchor and a labelled section', () => {
    const out = section(html(textBlocksSnapshot()), type);
    expect(out).toContain(`id="${anchor}"`);
    expect(out).toContain(`aria-labelledby="${anchor}-titel"`);
    expect(out).toContain(`id="${anchor}-titel"`);
  });

  it('is left out of the public page when empty and kept as a placeholder in the preview', () => {
    const empty = withBlocks(textBlocksSnapshot(), [
      { id: 'hero', type: 'hero' },
      ...emptyTextBlocks().filter((b) => b.type === type),
    ]);
    expect(section(html(empty), type)).toBe('');
    expect(section(html(empty, 'preview'), type)).not.toBe('');
  });

  it('hands every text field to the edit slots', () => {
    const { edit, fields: seen } = slots();
    html(textBlocksSnapshot(), 'preview', edit);
    for (const field of fields) expect(seen).toContain(field);
  });

  it('keeps every id on the page unique in both countries', () => {
    for (const locale of ['de-DE', 'de-AT'] as const) {
      const ids = [...html(textBlocksSnapshot({ locale })).matchAll(/\sid="([^"]+)"/g)].map(
        (m) => m[1]
      );
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe('quote block', () => {
  it('sits on the deep ground in Austria in every variant, on paper in Germany', () => {
    for (const variant of ['dunkel', 'hell', 'leuchtend'] as const) {
      const blocks = textBlocksSnapshot().sections.blocks;
      expect(blockGrounds(blocks, variant, 'de-AT', false).get('qu')).toBe('deep');
      expect(['paper', 'surface']).toContain(
        blockGrounds(blocks, variant, 'de-DE', false).get('qu')
      );
    }
  });

  it('marks up the quote as a figure with its author', () => {
    const out = section(html(textBlocksSnapshot()), 'quote');
    expect(out).toMatch(/<figure[\s\S]*<blockquote[\s\S]*<figcaption/);
    expect(out).toContain('Mira Sommer');
  });
});

describe('callout block', () => {
  const withLink = (buttonUrl: string) =>
    withBlocks(
      textBlocksSnapshot(),
      textBlocksSnapshot().sections.blocks.map((b) =>
        b.type === 'callout' ? ({ ...b, buttonUrl } as SiteBlock) : b
      )
    );

  it('links its button', () => {
    expect(section(html(withLink('#kontakt')), 'callout')).toContain('href="#kontakt"');
  });

  it('renders no button for an empty or unsafe link', () => {
    for (const url of ['', 'javascript:alert(1)']) {
      expect(section(html(withLink(url)), 'callout')).not.toContain('<a');
    }
  });
});

describe('text block', () => {
  it('offsets headings below the block heading', () => {
    const out = section(html(textBlocksSnapshot()), 'text');
    expect(out).toContain('<h3');
    expect(out).not.toMatch(/<h2(?![^>]*site:sr-only)[^>]*>Abschnitt/);
  });
});

describe('faq block', () => {
  it('faq: uses details and summary on the public page', () => {
    const out = section(html(textBlocksSnapshot()), 'faq');
    expect(out.match(/<details/g)).toHaveLength(3);
    expect(out.match(/<summary/g)).toHaveLength(3);
    expect(out).not.toContain('<script');
  });

  it('faq: renders open plain elements while editing', () => {
    const { edit, fields } = slots();
    const out = section(html(textBlocksSnapshot(), 'preview', edit), 'faq');
    expect(out).not.toContain('<details');
    expect(out).not.toContain('<summary');
    for (const id of ['f1', 'f2', 'f3']) {
      expect(fields).toContain(`blocks.fq.items.${id}.content`);
      expect(out).toContain(`data-slot="blocks.fq.items.${id}.content"`);
    }
  });
});

describe('milestones block', () => {
  it('milestones: numbers the list in order', () => {
    const out = section(html(textBlocksSnapshot()), 'milestones');
    const list = out.slice(out.indexOf('<ol'), out.indexOf('</ol>'));
    expect(list).not.toBe('');
    expect(list.match(/<li/g)).toHaveLength(3);
    expect(list.indexOf('Tempo 30')).toBeLessThan(list.indexOf('Solardach'));
    expect(list.indexOf('Solardach')).toBeLessThan(list.indexOf('Neuer Bus'));
  });
});
