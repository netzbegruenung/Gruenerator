import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import {
  formatBlockTypes,
  patchSiteFormat,
  siteFormLabel,
  type SiteFormat,
} from '../schemas/siteFormat.js';
import { defaultPostsFrom, newFormatSite } from '../schemas/siteFormatContent.js';
import {
  siteDraftFromSite,
  siteDraftToRowColumns,
  siteDraftToSnapshotSource,
  snapshotDiffers,
} from '../schemas/siteDraft.js';
import { siteOpInputSchema, siteOpsSchema } from '../schemas/siteOps.js';
import {
  buildSitePreviewSnapshot,
  buildSiteSnapshot,
  siteSectionsSchema,
  type SiteListItem,
  type SiteSnapshotSource,
} from '../schemas/sites.js';

import {
  applySiteOps,
  decodeSiteDraft,
  encodeSiteSeed,
  setSiteField,
  siteDraftRevs,
  siteUndoUpdate,
} from './siteDoc.js';

const SOURCE = '11111111-1111-4111-8111-111111111111';
const legal = {
  name: 'Anna Beispiel',
  street: 'Hauptstraße 1',
  postal_code: '10115',
  city: 'Berlin',
  email: 'anna@example.org',
};

function ids() {
  let n = 0;
  return () => `id-${(n += 1)}`;
}

const FORMATS: SiteFormat[] = [
  { kind: 'links', design: 'klar', live: false, postsFrom: SOURCE },
  { kind: 'links', design: 'plakat', postsFrom: SOURCE },
  { kind: 'links', design: 'kacheln' },
  { kind: 'card', design: 'karte', intro: 'Hallo', address: 'Marktplatz 4, Musterstadt' },
  { kind: 'card', design: 'bild', intro: 'i'.repeat(160) },
  { kind: 'card', design: 'plakat', intro: 'i'.repeat(80) },
];

function row(format?: SiteFormat): SiteSnapshotSource {
  const site = newFormatSite(format ?? FORMATS[0]!, {}, ids());
  const { format: _format, ...website } = site.sections;
  return {
    site_title: 'Anna Beispiel',
    tagline: 'Kandidatin',
    profile_image: '',
    theme: site.theme,
    contact_email: 'anna@example.org',
    contact_phone: '030 123',
    social_links: {},
    legal,
    sections: format ? site.sections : website,
  };
}

function throughDoc(source: SiteSnapshotSource) {
  const ydoc = new Y.Doc();
  Y.applyUpdate(ydoc, encodeSiteSeed(siteDraftFromSite(source), '2026-12-28T00:00:00Z'));
  return decodeSiteDraft(ydoc);
}

describe('sections.format from the row to the snapshot and back', () => {
  it.each(FORMATS)('keeps $kind/$design', (format) => {
    const draft = throughDoc(row(format));
    expect(draft.format).toEqual(format);
    const columns = siteDraftToRowColumns(draft);
    expect(siteSectionsSchema.parse(columns.sections).format).toEqual(format);
    const built = buildSiteSnapshot(siteDraftToSnapshotSource(draft, legal), 'de-DE');
    expect(built.ok && built.snapshot.sections.format).toEqual(format);
  });

  it('leaves no trace on a website', () => {
    const draft = throughDoc(row());
    expect(draft).not.toHaveProperty('format');
    expect(siteDraftToRowColumns(draft).sections).not.toHaveProperty('format');
    const built = buildSiteSnapshot(row(), 'de-DE');
    expect(built.ok && built.snapshot.sections).not.toHaveProperty('format');
  });

  it('drops an unknown design in the preview instead of failing', () => {
    const source = row(FORMATS[0]);
    const broken = {
      ...source,
      sections: { ...source.sections, format: { kind: 'links', design: 'neu' } },
    } as unknown as SiteSnapshotSource;
    expect(buildSitePreviewSnapshot(broken, 'de-DE').sections.format).toBeUndefined();
  });

  it('refuses a short text over the limit of its design only when publishing', () => {
    const plakat: SiteFormat = { kind: 'card', design: 'plakat', intro: 'i'.repeat(81) };
    const built = buildSiteSnapshot(row(plakat), 'de-DE');
    expect(built).toEqual({
      ok: false,
      issues: [{ path: 'sections.format.intro', message: 'Beim Plakat höchstens 80 Zeichen' }],
    });
    expect(buildSitePreviewSnapshot(row(plakat), 'de-DE').sections.format).toEqual(plakat);
    const karte: SiteFormat = { kind: 'card', design: 'karte', intro: 'i'.repeat(161) };
    expect(buildSiteSnapshot(row(karte), 'de-DE')).toMatchObject({
      issues: [{ path: 'sections.format.intro', message: 'Höchstens 160 Zeichen' }],
    });
  });

  it('stays a card while someone types far past the limit', () => {
    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, encodeSiteSeed(siteDraftFromSite(row(FORMATS[3])), 'x'));
    setSiteField(ydoc, 'format', { kind: 'card', design: 'karte', intro: 'i'.repeat(5000) });
    const format = decodeSiteDraft(ydoc).format;
    expect(format).toMatchObject({ kind: 'card', design: 'karte' });
    expect(
      siteSectionsSchema.safeParse(siteDraftToRowColumns(decodeSiteDraft(ydoc)).sections).success
    ).toBe(true);
  });

  it('reads a changed design as an unpublished change', () => {
    const built = buildSiteSnapshot(row(FORMATS[3]), 'de-DE');
    if (!built.ok) throw new Error('snapshot expected');
    expect(snapshotDiffers(row(FORMATS[3]), built.snapshot)).toBe(false);
    const other = patchSiteFormat(FORMATS[3], { design: 'bild' });
    expect(other.ok && snapshotDiffers(row(other.format), built.snapshot)).toBe(true);
  });
});

describe('patchSiteFormat', () => {
  const change = (format: SiteFormat, ...designs: SiteFormat['design'][]) =>
    designs.reduce<SiteFormat>((current, design) => {
      const next = patchSiteFormat(current, { design });
      if (!next.ok) throw new Error(next.message);
      return next.format;
    }, format);

  it('loses nothing when the design changes and changes back', () => {
    expect(change(FORMATS[3]!, 'plakat', 'karte')).toEqual(FORMATS[3]);
    expect(change(FORMATS[0]!, 'kacheln', 'klar')).toEqual(FORMATS[0]);
  });

  it('changes only the named fields and removes an emptied one', () => {
    expect(patchSiteFormat(FORMATS[3], { intro: '' })).toEqual({
      ok: true,
      format: { kind: 'card', design: 'karte', address: 'Marktplatz 4, Musterstadt' },
    });
    expect(patchSiteFormat(FORMATS[0], { live: true, postsFrom: '' })).toEqual({
      ok: true,
      format: { kind: 'links', design: 'klar' },
    });
  });

  it.each([
    [undefined, { design: 'klar' }, /Website/],
    [FORMATS[3], { design: 'klar' }, /Visitenkarte/],
    [FORMATS[0], { intro: 'x' }, /intro/],
    [FORMATS[3], { live: false }, /live/],
  ] as const)('refuses what the form does not have (%#)', (format, patch, message) => {
    const result = patchSiteFormat(format, patch);
    expect(result.ok ? '' : result.message).toMatch(message);
  });
});

describe('a new format site', () => {
  it('holds the given links and themes in order, and the colour of its design', () => {
    const site = newFormatSite(
      { kind: 'links', design: 'plakat' },
      {
        links: [
          { title: 'Mithelfen', link: 'https://example.org/a' },
          { title: 'Spenden', link: 'https://example.org/b' },
        ],
        themes: [{ title: 'Klima', text: 'Text' }],
      },
      ids()
    );
    expect(site.theme).toBe('leuchtend');
    const blocks = siteSectionsSchema.parse(site.sections).pages[0]!.blocks;
    expect(blocks.map((block) => block.type)).toEqual(['hero', 'actions', 'themes']);
    expect(blocks[1]).toMatchObject({
      items: [
        { text: 'Mithelfen', link: 'https://example.org/a' },
        { text: 'Spenden', link: 'https://example.org/b' },
      ],
    });
    expect(blocks[2]).toMatchObject({ items: [{ title: 'Klima' }] });
  });

  it('starts without empty cards, and cards without blocks', () => {
    const links = newFormatSite({ kind: 'links', design: 'klar' }, {}, ids());
    expect(links.theme).toBe('hell');
    expect(links.sections.pages[0]!.blocks.slice(1)).toMatchObject([{ items: [] }, { items: [] }]);
    const card = newFormatSite({ kind: 'card', design: 'karte' }, {}, ids());
    expect(card.sections.pages[0]!.blocks.map((block) => block.type)).toEqual(['hero']);
  });

  it('offers only the blocks a form draws', () => {
    expect(formatBlockTypes(undefined)).toBeNull();
    expect(formatBlockTypes(FORMATS[0])).toEqual(['actions', 'themes']);
    expect(formatBlockTypes(FORMATS[2])).toEqual([]);
    expect(formatBlockTypes(FORMATS[3])).toEqual([]);
  });

  it('names each form', () => {
    expect([undefined, FORMATS[0], FORMATS[3]].map(siteFormLabel)).toEqual([
      'Website',
      'Linkseite',
      'Visitenkarte',
    ]);
  });

  it('takes articles from the one own site that has some', () => {
    const site = (id: string, patch: Partial<SiteListItem> = {}) =>
      ({ id, role: 'admin', has_posts: true, is_published: true, ...patch }) as SiteListItem;
    expect(defaultPostsFrom([site('a'), site('b', { has_posts: false })])).toBe('a');
    expect(defaultPostsFrom([site('a'), site('b')])).toBeUndefined();
    expect(defaultPostsFrom([site('a', { role: 'viewer' })])).toBeUndefined();
    expect(defaultPostsFrom([site('a', { is_published: false })])).toBeUndefined();
    expect(defaultPostsFrom([])).toBeUndefined();
    const inProject = site('p', { group: { id: 'g1', name: 'Ortsverband' } });
    expect(defaultPostsFrom([site('a')], 'g1')).toBeUndefined();
    expect(defaultPostsFrom([site('a'), inProject], 'g1')).toBe('p');
  });
});

describe('set_format and the rules of a form', () => {
  const doc = (source: SiteSnapshotSource) => {
    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, encodeSiteSeed(siteDraftFromSite(source), '2026-12-28T00:00:00Z'));
    return ydoc;
  };
  const rev = (ydoc: Y.Doc) => siteDraftRevs(decodeSiteDraft(ydoc))['page']!;
  const run = (ydoc: Y.Doc, ...list: unknown[]) => applySiteOps(ydoc, siteOpsSchema.parse(list));
  const refusal = (result: ReturnType<typeof run>) =>
    result.ok || result.code !== 'invalid' ? result : result.issues.map((issue) => issue.message);

  it('changes only the named fields, and an empty text removes one', () => {
    const ydoc = doc(row(FORMATS[3]));
    expect(run(ydoc, { op: 'set_format', rev: rev(ydoc), design: 'bild', address: '' })).toEqual({
      ok: true,
      added: [],
    });
    expect(decodeSiteDraft(ydoc).format).toEqual({ kind: 'card', design: 'bild', intro: 'Hallo' });
  });

  it('takes set_page and set_format with one rev in the same list', () => {
    const ydoc = doc(row(FORMATS[0]));
    const read = rev(ydoc);
    expect(
      run(
        ydoc,
        { op: 'set_page', rev: read, tagline: 'Neu' },
        { op: 'set_format', rev: read, live: true, posts_from: '' }
      ).ok
    ).toBe(true);
    expect(decodeSiteDraft(ydoc)).toMatchObject({
      tagline: 'Neu',
      format: { kind: 'links', design: 'klar' },
    });
    expect(decodeSiteDraft(ydoc).format).not.toHaveProperty('postsFrom');
  });

  it('refuses a stale rev and writes nothing', () => {
    const ydoc = doc(row(FORMATS[3]));
    const old = rev(ydoc);
    setSiteField(ydoc, 'format', { kind: 'card', design: 'plakat' });
    expect(run(ydoc, { op: 'set_format', rev: old, intro: 'Neu' })).toEqual({
      ok: false,
      code: 'changed',
      stale: ['page'],
    });
    expect(decodeSiteDraft(ydoc).format).toEqual({ kind: 'card', design: 'plakat' });
  });

  it('does not turn a website into a form', () => {
    const ydoc = doc(row());
    expect(refusal(run(ydoc, { op: 'set_format', rev: rev(ydoc), design: 'klar' }))).toEqual([
      'Das ist eine Website. Aus ihr wird keine Linkseite und keine Visitenkarte; leg dafür eine neue Seite an.',
    ]);
  });

  it('keeps a form to one page and to the blocks it draws', () => {
    const ydoc = doc(row(FORMATS[0]));
    const before = JSON.stringify(decodeSiteDraft(ydoc));
    expect(refusal(run(ydoc, { op: 'add_page', title: 'Mehr' }))).toEqual([
      'Eine Linkseite oder eine Visitenkarte hat nur eine Seite',
    ]);
    expect(refusal(run(ydoc, { op: 'add_block', type: 'quote' }))).toEqual([
      expect.stringContaining('quote'),
    ]);
    expect(JSON.stringify(decodeSiteDraft(ydoc))).toBe(before);
    expect(run(ydoc, { op: 'add_block', type: 'actions' }).ok).toBe(true);
  });

  it.each(['#kontakt', 'page:start'])('refuses the link %s on a form only', (link) => {
    const message = 'Hier führt ein Link auf https:// oder mailto:';
    const block = (source: SiteSnapshotSource) => source.sections!.pages[0]!.blocks[1]!.id;
    const form = row(FORMATS[0]);
    const add = { op: 'add_item', title: 'Kontakt', link };
    const inBlock = { op: 'add_block', type: 'actions', items: [{ title: 'Kontakt', link }] };
    expect(refusal(run(doc(form), { ...add, block: block(form) }))).toEqual([message]);
    expect(refusal(run(doc(form), inBlock))).toEqual([message]);
    const website = row();
    expect(run(doc(website), { ...add, block: block(website) }).ok).toBe(true);
  });

  it('refuses such a link when an existing one is changed', () => {
    const ydoc = doc(row(FORMATS[0]));
    const block = decodeSiteDraft(ydoc).pages[0]!.blocks[1]!.id;
    const added = run(ydoc, { op: 'add_item', block, title: 'A', link: 'https://example.org' });
    const item = added.ok ? added.added[0]!.id : '';
    const change = (link: string) =>
      run(ydoc, {
        op: 'set_item',
        block,
        item,
        rev: siteDraftRevs(decodeSiteDraft(ydoc))[block],
        link,
      });
    expect(refusal(change('#kontakt'))).toHaveLength(1);
    expect(change('mailto:anna@example.org').ok).toBe(true);
  });

  it('is taken back like every other step', () => {
    const ydoc = doc(row(FORMATS[3]));
    const before = Y.encodeStateAsUpdate(ydoc);
    const mark = Y.encodeStateVector(ydoc);
    run(ydoc, { op: 'set_format', rev: rev(ydoc), design: 'plakat', intro: 'Kurz' });
    expect(decodeSiteDraft(ydoc).format).toMatchObject({ design: 'plakat', intro: 'Kurz' });
    Y.applyUpdate(ydoc, siteUndoUpdate(before, Y.encodeStateAsUpdate(ydoc, mark)));
    expect(decodeSiteDraft(ydoc).format).toEqual(FORMATS[3]);
  });

  it('takes an article source by id on the wire, by name only as tool input', () => {
    const op = { op: 'set_format', rev: 'abcdef12', posts_from: 'anna-beispiel' };
    expect(siteOpsSchema.safeParse([op]).success).toBe(false);
    expect(siteOpInputSchema.safeParse(op).success).toBe(true);
    expect(siteOpsSchema.safeParse([{ ...op, posts_from: SOURCE }]).success).toBe(true);
  });
});
