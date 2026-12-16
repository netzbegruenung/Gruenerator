import { type PublishedSiteSnapshot, type SiteBlock } from '@gruenerator/contracts';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { blockGrounds } from '../model/grounds.js';
import { sitePaths } from '../model/paths.js';
import { type SiteRenderMode } from '../model/visibility.js';
import {
  emptyTextBlocks,
  fullSnapshot,
  homeBlocks,
  textBlocksSnapshot,
  withBlocks,
} from '../testing/fixtures.js';

import { type SiteEditSlots } from './layout.js';
import { SiteBody } from './SiteBody.js';

const links = { ...sitePaths('anna'), blog: null, report: 'mailto:melden@example.org' };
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
      const blocks = homeBlocks(textBlocksSnapshot());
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
      homeBlocks(textBlocksSnapshot()).map((b) =>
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

describe('half-filled blocks on the public page', () => {
  const EMPTY_DOC = { type: 'doc' as const, content: [] };
  const page = (block: SiteBlock) =>
    html(withBlocks(textBlocksSnapshot(), [{ id: 'hero', type: 'hero' }, block]));

  it('shows no editor placeholder for a card without a title and leaves out empty cards', () => {
    for (const type of ['highlights', 'milestones'] as const) {
      const out = section(
        page({
          id: 'b',
          type,
          title: 'Liste',
          items: [
            { id: 'c1', title: '', text: 'Nur ein Satz.' },
            { id: 'c2', title: '', text: '' },
          ],
        } as SiteBlock),
        type
      );
      expect(out).toContain('Nur ein Satz.');
      expect(out).not.toContain('Titel 1');
      expect(out).not.toContain('aria-labelledby="b-');
      expect(out.match(/<li/g)).toHaveLength(1);
    }
  });

  it('leaves out a question without wording', () => {
    const out = section(
      page({
        id: 'b',
        type: 'faq',
        title: 'Fragen',
        items: [
          { id: 'q1', title: 'Wann?', content: EMPTY_DOC },
          { id: 'q2', title: '', content: EMPTY_DOC },
        ],
      } as SiteBlock),
      'faq'
    );
    expect(out.match(/<details/g)).toHaveLength(1);
    expect(out).not.toContain('>Frage<');
  });

  it('hides a list whose cards are all empty', () => {
    const block = {
      id: 'b',
      type: 'faq',
      title: 'Fragen',
      items: [{ id: 'q1', title: ' ', content: EMPTY_DOC }],
    } as SiteBlock;
    expect(section(page(block), 'faq')).toBe('');
  });

  it('shows the placeholder, not an empty list, in the preview when every card is empty', () => {
    const blocks: SiteBlock[] = [
      {
        id: 'f',
        type: 'faq',
        title: 'Fragen',
        items: [{ id: 'q1', title: ' ', content: EMPTY_DOC }],
      },
      { id: 'h', type: 'highlights', title: 'Punkte', items: [{ id: 'h1', title: '', text: '' }] },
      { id: 'm', type: 'milestones', title: 'Erfolge', items: [{ id: 'm1', title: '', text: '' }] },
    ];
    const out = html(
      withBlocks(textBlocksSnapshot(), [{ id: 'hero', type: 'hero' }, ...blocks]),
      'preview'
    );
    for (const [type, empty] of [
      ['faq', 'Noch keine Fragen'],
      ['highlights', 'Noch keine Kernpunkte'],
      ['milestones', 'Noch keine Erfolge'],
    ] as const) {
      const part = section(out, type);
      expect(part).toContain(empty);
      expect(part).not.toMatch(/<[uo]l/);
    }
  });

  it('hides a callout that has nothing left but a button without a usable link', () => {
    const block = {
      id: 'b',
      type: 'callout',
      title: '',
      text: '',
      buttonLabel: 'Mitmachen',
      buttonUrl: '',
    } as SiteBlock;
    expect(section(page(block), 'callout')).toBe('');
  });
});

describe('text block while editing', () => {
  it('marks heading and lead as optional, so a text can stand alone', () => {
    const placeholders: string[] = [];
    const edit: SiteEditSlots = {
      text: (field, placeholder) => {
        if (field.endsWith('.title') || field.endsWith('.lead')) placeholders.push(placeholder);
        return <span data-slot={field} />;
      },
      richText: (field) => <span data-slot={field} />,
    };
    const page = textBlocksSnapshot();
    const text = homeBlocks(page).find((block) => block.type === 'text');
    html(withBlocks(page, text ? [text] : []), 'preview', edit);
    expect(placeholders).toEqual(['Überschrift (optional)', 'Einleitung (optional)']);
  });
});

describe('layout variants', () => {
  const page = textBlocksSnapshot();
  const text = homeBlocks(page).find((block) => block.type === 'text')!;
  const render = (block: SiteBlock) => section(html(withBlocks(page, [block])), block.type);

  it('sets a text without a picture as before', () => {
    expect(render(text)).not.toContain('<img');
  });

  it('puts the picture beside the text, after it in the markup, on the chosen side', () => {
    const right = render({ ...text, imageUrl: '/api/share/abcdef12/preview' } as SiteBlock);
    expect(right).toContain('data-field="blocks.' + text.id + '.imageUrl"');
    expect(right.indexOf('<img')).toBeGreaterThan(
      right.indexOf('data-field="blocks.' + text.id + '.content"')
    );
    expect(right).toContain('site:md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]');
    expect(right).not.toContain('site:md:order-1');

    const left = render({
      ...text,
      imageUrl: '/api/share/abcdef12/preview',
      imagePosition: 'links',
    } as SiteBlock);
    expect(left).toContain('site:md:order-1');
    expect(left).toContain('site:md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]');
  });

  it('lays the cards of a grid in two columns when asked', () => {
    const highlights = homeBlocks(page).find((block) => block.type === 'highlights')!;
    expect(render(highlights)).toContain('site:lg:grid-cols-3');
    const two = render({ ...highlights, columns: 2 } as SiteBlock);
    expect(two).not.toContain('site:lg:grid-cols-3');
    expect(two).toContain('site:md:grid-cols-2');
  });

  it('asks for pictures sized to half the page when cards stand in two columns', () => {
    const themes = homeBlocks(fullSnapshot()).find((block) => block.type === 'themes');
    if (themes?.type !== 'themes') throw new Error('fixture has no themes');
    expect(themes.items.some((item) => item.imageUrl)).toBe(true);
    expect(render(themes)).toContain('(min-width: 64rem) 22rem');
    expect(render({ ...themes, columns: 2 } as SiteBlock)).toContain('(min-width: 64rem) 32rem');
  });
});
