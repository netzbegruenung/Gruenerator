import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { emptyRichTextDoc } from '../schemas/richtext.js';
import { siteDraftFromSite } from '../schemas/siteDraft.js';
import { siteOpsSchema } from '../schemas/siteOps.js';
import {
  buildSiteSnapshot,
  defaultSiteBlocks,
  sitePageLink,
  sitePageListSchema,
  uniqueSitePageSlug,
  type SiteBlock,
  type SitePage,
  type SiteSnapshotSource,
} from '../schemas/sites.js';
import { SITE_YDOC_KEYS } from '../siteYdoc.js';

import {
  addSiteBlock,
  addSitePage,
  applySiteOps,
  decodeSiteDraft,
  getBlockFragment,
  moveSiteBlock,
  removeSitePage,
  seedSiteDoc,
  siteDraftRevs,
  updateSitePage,
} from './siteDoc.js';

let counter = 0;
const seqId = () => `id${(counter += 1)}`;

const home = (blocks: SiteBlock[] = defaultSiteBlocks(seqId)): SitePage => ({
  id: 'start',
  slug: '',
  title: '',
  blocks,
});
const sub = (id: string, slug: string, blocks: SiteBlock[] = [], title = 'Über mich') => ({
  id,
  slug,
  title,
  blocks,
});
const text = (id: string): SiteBlock => ({
  id,
  type: 'text',
  title: 'T',
  lead: '',
  content: emptyRichTextDoc(),
});

const messages = (pages: SitePage[]) => {
  const parsed = sitePageListSchema.safeParse(pages);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
};

function source(pages: SitePage[]): SiteSnapshotSource {
  return {
    site_title: 'Anna',
    tagline: '',
    profile_image: null,
    theme: null,
    contact_email: null,
    contact_phone: null,
    social_links: {},
    sections: { pages },
    legal: { name: 'A', street: 'S 1', postal_code: '1', city: 'O', email: 'a@b.de' },
  };
}

function seeded(pages: SitePage[]): Y.Doc {
  const ydoc = new Y.Doc();
  seedSiteDoc(ydoc, siteDraftFromSite(source(pages)), '2026-12-11T00:00:00.000Z');
  return ydoc;
}

describe('page rules', () => {
  it('accepts a one-pager and a site with further pages', () => {
    counter = 0;
    expect(messages([home()])).toEqual([]);
    expect(messages([home(), sub('p1', 'ueber-mich', [text('t1')])])).toEqual([]);
  });

  it('keeps the hero on the home page only', () => {
    counter = 0;
    const blocks = defaultSiteBlocks(seqId);
    expect(messages([home(blocks.slice(1))])).toContain('Profil muss oben stehen');
    expect(messages([home(), sub('p1', 'a', [{ id: 'h2', type: 'hero' }])])).toContain(
      'Das Profil steht nur auf der Startseite'
    );
  });

  it('wants a free path on further pages and none on the home page', () => {
    counter = 0;
    expect(messages([{ ...home(), slug: 'start' }])).toContain(
      'Die Startseite hat keinen eigenen Pfad'
    );
    expect(messages([home(), sub('p1', 'impressum')])).toContain(
      'Diesen Pfad belegen schon Impressum, Datenschutz oder das Blog'
    );
    expect(messages([home(), sub('p1', 'blog')])).toContain(
      'Diesen Pfad belegen schon Impressum, Datenschutz oder das Blog'
    );
    expect(messages([home(), sub('p1', 'a'), sub('p2', 'a')])).toContain(
      'Diesen Pfad hat schon eine andere Seite'
    );
    expect(messages([home(), sub('p1', 'Über mich')])).toContain(
      'Pfad darf nur Kleinbuchstaben, Ziffern und Bindestriche enthalten'
    );
  });

  it('wants ids unique across pages', () => {
    counter = 0;
    expect(
      messages([home(), sub('p1', 'a', [text('t1')]), sub('p2', 'b', [text('t1')])])
    ).toContain('Kennung doppelt vergeben');
  });

  it('finds a free path from a title', () => {
    expect(uniqueSitePageSlug('Über mich', [])).toBe('ueber-mich');
    expect(uniqueSitePageSlug('Über mich', ['ueber-mich'])).toBe('ueber-mich-2');
    expect(uniqueSitePageSlug('Impressum', [])).toBe('impressum-2');
    expect(uniqueSitePageSlug('🌻', [])).toBe('seite');
  });
});

describe('publishing pages', () => {
  it('leaves a hidden page out and wants a title on every further page', () => {
    counter = 0;
    const built = buildSiteSnapshot(
      source([home(), { ...sub('p1', 'a', [text('t1')]), hidden: true }]),
      'de-DE'
    );
    expect(built.ok && built.snapshot.sections.pages.map((page) => page.id)).toEqual(['start']);
    const untitled = buildSiteSnapshot(source([home(), sub('p1', 'a', [], ' ')]), 'de-DE');
    expect(untitled.ok ? [] : untitled.issues).toContainEqual({
      path: 'pages.p1.title',
      message: 'Seitentitel fehlt',
    });
  });

  it('refuses a button linking to a hidden or missing page, by block address', () => {
    counter = 0;
    const blocks = defaultSiteBlocks(seqId).map((block) =>
      block.type === 'actions'
        ? {
            ...block,
            items: [{ id: 'k1', text: 'Mehr', link: sitePageLink('p1'), imageUrl: '' }],
          }
        : block
    );
    const actionsId = blocks.find((block) => block.type === 'actions')!.id;
    const ok = buildSiteSnapshot(source([home(blocks), sub('p1', 'a')]), 'de-DE');
    expect(ok.ok).toBe(true);
    const hidden = buildSiteSnapshot(
      source([home(blocks), { ...sub('p1', 'a'), hidden: true }]),
      'de-DE'
    );
    expect(hidden.ok ? [] : hidden.issues.map((issue) => issue.path)).toEqual([
      `blocks.${actionsId}.items.k1.link`,
    ]);
  });
});

describe('page codec', () => {
  it('adds a page from a template after the others, with blocks of its own', () => {
    counter = 0;
    const ydoc = seeded([home()]);
    const id = addSitePage(ydoc, 'ueber-mich', { newId: seqId });
    const pages = decodeSiteDraft(ydoc).pages;
    expect(pages.map((page) => page.slug)).toEqual(['', 'ueber-mich']);
    expect(pages[1]).toMatchObject({ id, title: 'Über mich' });
    expect(pages[1]!.blocks.map((block) => block.type)).toEqual(['about', 'milestones', 'quote']);
    expect(addSitePage(ydoc, 'leer', { title: 'Über mich' })).not.toBeNull();
    expect(decodeSiteDraft(ydoc).pages[2]!.slug).toBe('ueber-mich-2');
  });

  it('adds and moves blocks on a further page from index 0', () => {
    counter = 0;
    const ydoc = seeded([home(), sub('p1', 'a', [text('t1')])]);
    const added = addSiteBlock(ydoc, 'p1', 'quote', 0);
    expect(decodeSiteDraft(ydoc).pages[1]!.blocks.map((block) => block.id)).toEqual([added, 't1']);
    expect(moveSiteBlock(ydoc, 't1', 0)).toBe(true);
    expect(decodeSiteDraft(ydoc).pages[1]!.blocks[0]!.id).toBe('t1');
    expect(addSiteBlock(ydoc, 'p1', 'hero', 0)).toBeNull();
  });

  it('removes a further page with its blocks and texts, never the home page', () => {
    counter = 0;
    const ydoc = seeded([home(), sub('p1', 'a', [text('t1')])]);
    getBlockFragment(ydoc, 't1').insert(0, [new Y.XmlElement('paragraph')]);
    expect(removeSitePage(ydoc, 'start')).toBe(false);
    expect(removeSitePage(ydoc, 'p1')).toBe(true);
    expect(decodeSiteDraft(ydoc).pages.map((page) => page.id)).toEqual(['start']);
    expect(ydoc.getMap(SITE_YDOC_KEYS.blocks).has('t1')).toBe(false);
    expect(getBlockFragment(ydoc, 't1').length).toBe(0);
  });

  it('keeps the home page without a path and visible', () => {
    counter = 0;
    const ydoc = seeded([home(), sub('p1', 'a')]);
    expect(updateSitePage(ydoc, 'start', { slug: 'x' })).toBe(false);
    expect(updateSitePage(ydoc, 'start', { title: 'Start' })).toBe(true);
    expect(updateSitePage(ydoc, 'p1', { slug: 'b', hidden: true })).toBe(true);
    expect(decodeSiteDraft(ydoc).pages[1]).toMatchObject({ slug: 'b', hidden: true });
  });

  it('puts a block that lost its page on the home page, and a doubly listed one on the first', () => {
    counter = 0;
    const ydoc = seeded([home(), sub('p1', 'a', [text('t1')]), sub('p2', 'b')]);
    const pages = ydoc.getMap<Y.Map<unknown>>(SITE_YDOC_KEYS.pages);
    (pages.get('p2')!.get('blockOrder') as Y.Array<string>).push(['t1']);
    expect(decodeSiteDraft(ydoc).pages.map((page) => page.blocks.length)).toEqual([7, 1, 0]);
    const order = pages.get('p1')!.get('blockOrder') as Y.Array<string>;
    order.delete(0, 1);
    const p2 = pages.get('p2')!.get('blockOrder') as Y.Array<string>;
    p2.delete(0, 1);
    expect(decodeSiteDraft(ydoc).pages[0]!.blocks.at(-1)!.id).toBe('t1');
  });
});

describe('page ops', () => {
  it('adds a page and a block on it, and moves a block there from position 1', () => {
    counter = 0;
    const ydoc = seeded([home()]);
    const first = applySiteOps(
      ydoc,
      siteOpsSchema.parse([{ op: 'add_page', title: 'Meine Themen', template: 'themen' }]),
      { newId: seqId }
    );
    const pageId = first.ok ? first.added[0]!.id : '';
    const second = applySiteOps(
      ydoc,
      siteOpsSchema.parse([{ op: 'add_block', type: 'quote', page: pageId, text: 'Ja.' }]),
      { newId: seqId }
    );
    const quoteId = second.ok ? second.added[0]!.id : '';
    expect(
      applySiteOps(ydoc, siteOpsSchema.parse([{ op: 'move_block', block: quoteId, to: 1 }])).ok
    ).toBe(true);
    const page = decodeSiteDraft(ydoc).pages[1]!;
    expect(page.slug).toBe('meine-themen');
    expect(page.blocks.map((block) => block.type)).toEqual(['quote', 'themes', 'faq']);
  });

  it('refuses a reserved path by page address and a stale page rev', () => {
    counter = 0;
    const ydoc = seeded([home(), sub('p1', 'a')]);
    const rev = siteDraftRevs(decodeSiteDraft(ydoc))['p1']!;
    const reserved = applySiteOps(
      ydoc,
      siteOpsSchema.parse([{ op: 'set_subpage', page: 'p1', rev, slug: 'datenschutz' }])
    );
    expect(reserved).toMatchObject({
      ok: false,
      code: 'invalid',
      issues: [{ path: 'pages.p1.slug' }],
    });
    expect(
      applySiteOps(ydoc, siteOpsSchema.parse([{ op: 'set_subpage', page: 'p1', rev, title: 'B' }]))
        .ok
    ).toBe(true);
    expect(
      applySiteOps(ydoc, siteOpsSchema.parse([{ op: 'remove_page', page: 'p1', rev }]))
    ).toMatchObject({ ok: false, code: 'changed', stale: ['p1'] });
  });
});
