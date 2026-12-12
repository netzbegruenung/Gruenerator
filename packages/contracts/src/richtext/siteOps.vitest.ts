import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { siteDraftFromSite, type SiteDraft } from '../schemas/siteDraft.js';
import { siteOpsSchema, type SiteOp } from '../schemas/siteOps.js';
import { defaultSiteBlock, defaultSiteBlocks, type SiteBlock } from '../schemas/sites.js';

import {
  applySiteOps,
  decodeSiteDraft,
  seedSiteDoc,
  setSiteBlockField,
  siteDraftRevs,
} from './siteDoc.js';
import { siteMarkdownToRichText, siteRichTextToMarkdown } from './siteMarkdown.js';

const homeOnly = (blocks: SiteBlock[]) => [{ id: 'start', slug: '', title: '', blocks }];

let counter = 0;
const seqId = () => `id${(counter += 1)}`;

function seeded(): Y.Doc {
  counter = 0;
  const draft = siteDraftFromSite(
    {
      site_title: 'Anna Beispiel',
      tagline: 'Für Musterstadt',
      profile_image: null,
      theme: null,
      contact_email: null,
      contact_phone: null,
      social_links: {},
      sections: { pages: homeOnly(defaultSiteBlocks(seqId)) },
      legal: null,
    },
    seqId
  );
  const ydoc = new Y.Doc();
  seedSiteDoc(ydoc, draft, '2026-12-10T00:00:00.000Z');
  return ydoc;
}

const blockOf = <T extends SiteBlock['type']>(draft: SiteDraft, type: T) =>
  draft.pages[0]!.blocks.find(
    (block): block is Extract<SiteBlock, { type: T }> => block.type === type
  )!;

function ops(list: unknown[]): SiteOp[] {
  return siteOpsSchema.parse(list);
}

describe('applySiteOps', () => {
  it('sets an about text from markdown and the title, at the block rev of the read', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const about = blockOf(draft, 'about');
    const revs = siteDraftRevs(draft);
    const result = applySiteOps(
      ydoc,
      ops([
        {
          op: 'set_block',
          block: about.id,
          rev: revs[about.id],
          title: 'Über mich',
          text: '## Wofür ich stehe\n\nMehr **Bus** und *Rad*.\n\n- Eins\n- Zwei',
        },
      ])
    );
    expect(result).toEqual({ ok: true, added: [] });
    const after = blockOf(decodeSiteDraft(ydoc), 'about');
    expect(after.title).toBe('Über mich');
    expect(siteRichTextToMarkdown(after.content)).toBe(
      '## Wofür ich stehe\n\nMehr **Bus** und *Rad*.\n\n- Eins\n- Zwei'
    );
  });

  it('refuses the whole list when a block changed since the read, and writes nothing', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const about = blockOf(draft, 'about');
    const revs = siteDraftRevs(draft);
    // A person edits the same block in the editor meanwhile.
    setSiteBlockField(ydoc, about.id, 'about', { title: 'Von Hand' });
    const result = applySiteOps(
      ydoc,
      ops([
        { op: 'set_page', rev: revs['page'], tagline: 'Neu' },
        { op: 'set_block', block: about.id, rev: revs[about.id], title: 'Vom Modell' },
      ])
    );
    expect(result).toEqual({ ok: false, code: 'changed', stale: [about.id] });
    const after = decodeSiteDraft(ydoc);
    expect(blockOf(after, 'about').title).toBe('Von Hand');
    expect(after.tagline).toBe('Für Musterstadt');
  });

  it('writes nothing when one operation of the list does not fit', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const revs = siteDraftRevs(draft);
    const update = Y.encodeStateAsUpdate(ydoc);
    const result = applySiteOps(
      ydoc,
      ops([
        { op: 'set_page', rev: revs['page'], tagline: 'Neu' },
        { op: 'set_block', block: 'gibtsnicht', rev: '00000000', title: 'x' },
      ])
    );
    expect(result).toMatchObject({ ok: false, code: 'invalid' });
    expect(Y.encodeStateAsUpdate(ydoc)).toEqual(update);
  });

  it('refuses a field the block type does not have', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const contact = blockOf(draft, 'contact');
    const result = applySiteOps(
      ydoc,
      ops([
        { op: 'set_block', block: contact.id, rev: siteDraftRevs(draft)[contact.id], text: 'x' },
      ])
    );
    expect(result).toMatchObject({
      ok: false,
      code: 'invalid',
      issues: [{ path: 'ops.0', message: expect.stringContaining('„text“') }],
    });
  });

  it('adds a themes block with cards after a given block and reports its id', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const about = blockOf(draft, 'about');
    const result = applySiteOps(
      ydoc,
      ops([
        {
          op: 'add_block',
          type: 'themes',
          after: about.id,
          items: [
            { title: 'Klima', text: 'Solar auf jedes Dach.' },
            { title: 'Verkehr', text: 'Takt verdoppeln.' },
          ],
        },
      ]),
      { newId: seqId }
    );
    expect(result.ok).toBe(true);
    const added = result.ok ? result.added[0]! : null;
    const after = decodeSiteDraft(ydoc);
    const index = after.pages[0]!.blocks.findIndex((block) => block.id === added?.id);
    expect(after.pages[0]!.blocks[index - 1]?.id).toBe(about.id);
    const themes = after.pages[0]!.blocks[index] as Extract<SiteBlock, { type: 'themes' }>;
    expect(themes.items.map((item) => item.title)).toEqual(['Klima', 'Verkehr']);
    expect(siteRichTextToMarkdown(themes.items[1]!.content)).toBe('Takt verdoppeln.');
  });

  it('refuses a second contact block, the type comes once', () => {
    const ydoc = seeded();
    const result = applySiteOps(ydoc, ops([{ op: 'add_block', type: 'contact' }]));
    expect(result).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('maps an action card title to its button text and checks the link', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const actions = blockOf(draft, 'actions');
    expect(() =>
      ops([{ op: 'add_item', block: actions.id, title: 'Mitmachen', link: 'javascript:alert(1)' }])
    ).toThrow();
    const result = applySiteOps(
      ydoc,
      ops([{ op: 'add_item', block: actions.id, title: 'Mitmachen', link: '#kontakt' }])
    );
    expect(result.ok).toBe(true);
    const item = blockOf(decodeSiteDraft(ydoc), 'actions').items.at(-1);
    expect(item).toMatchObject({ text: 'Mitmachen', link: '#kontakt' });
  });

  it('adds the text blocks with their own fields', () => {
    const ydoc = seeded();
    const result = applySiteOps(
      ydoc,
      ops([
        { op: 'add_block', type: 'text', title: 'Mein Weg', subtitle: 'Kurz', text: '**Fett**' },
        {
          op: 'add_block',
          type: 'quote',
          text: 'Wir schaffen das.',
          title: 'Anna',
          subtitle: 'MdB',
        },
        {
          op: 'add_block',
          type: 'callout',
          title: 'Mach mit',
          text: 'Jetzt',
          button: 'Los',
          link: '#kontakt',
        },
        {
          op: 'add_block',
          type: 'faq',
          items: [{ title: 'Wann?', text: 'Am *Sonntag*.' }],
        },
        { op: 'add_block', type: 'highlights', items: [{ title: 'Klima', text: 'Solar.' }] },
      ]),
      { newId: seqId }
    );
    expect(result.ok).toBe(true);
    const after = decodeSiteDraft(ydoc);
    const text = blockOf(after, 'text');
    expect(text).toMatchObject({ title: 'Mein Weg', lead: 'Kurz' });
    expect(siteRichTextToMarkdown(text.content)).toBe('**Fett**');
    expect(blockOf(after, 'quote')).toMatchObject({ text: 'Wir schaffen das.', author: 'Anna' });
    expect(blockOf(after, 'callout')).toMatchObject({ buttonLabel: 'Los', buttonUrl: '#kontakt' });
    const faq = blockOf(after, 'faq');
    expect(faq.items[0]?.title).toBe('Wann?');
    expect(siteRichTextToMarkdown(faq.items[0]!.content)).toBe('Am *Sonntag*.');
    expect(blockOf(after, 'highlights').items[0]).toMatchObject({ title: 'Klima', text: 'Solar.' });
  });

  it('sets the layout variants: a picture beside a text, columns of a card grid', () => {
    const ydoc = seeded();
    const added = applySiteOps(ydoc, ops([{ op: 'add_block', type: 'text', title: 'Weg' }]), {
      newId: seqId,
    });
    expect(added.ok).toBe(true);
    // A text block without a picture stays as it was: no empty image field appears.
    expect(blockOf(decodeSiteDraft(ydoc), 'text')).not.toHaveProperty('imageUrl');

    const draft = decodeSiteDraft(ydoc);
    const text = blockOf(draft, 'text');
    const themes = blockOf(draft, 'themes');
    const revs = siteDraftRevs(draft);
    const result = applySiteOps(
      ydoc,
      ops([
        {
          op: 'set_block',
          block: text.id,
          rev: revs[text.id],
          image: '/api/share/abcdef12/preview',
          imagePosition: 'links',
        },
        { op: 'set_block', block: themes.id, rev: revs[themes.id], columns: 2 },
      ])
    );
    expect(result.ok).toBe(true);
    const after = decodeSiteDraft(ydoc);
    expect(blockOf(after, 'text')).toMatchObject({
      imageUrl: '/api/share/abcdef12/preview',
      imagePosition: 'links',
    });
    expect(blockOf(after, 'themes').columns).toBe(2);
  });

  it('refuses a variant the block type does not have and a column count out of range', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const contact = blockOf(draft, 'contact');
    const result = applySiteOps(
      ydoc,
      ops([
        { op: 'set_block', block: contact.id, rev: siteDraftRevs(draft)[contact.id], columns: 3 },
      ])
    );
    expect(result).toMatchObject({
      ok: false,
      issues: [{ message: expect.stringContaining('„columns“') }],
    });
    expect(() =>
      ops([{ op: 'set_block', block: contact.id, rev: '00000000', columns: 4 }])
    ).toThrow();
  });

  it('refuses a new length overflow but not an old flaw elsewhere on the page', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const actions = blockOf(draft, 'actions');
    const result = applySiteOps(
      ydoc,
      ops([{ op: 'add_item', block: actions.id, title: 'x'.repeat(100), link: '#kontakt' }])
    );
    // Button text is bounded at 80 by the row schema, after the operation's own 120.
    expect(result).toMatchObject({ ok: false, code: 'invalid' });
  });

  it('accepts only library or stock images', () => {
    expect(() =>
      ops([{ op: 'set_page', rev: '00000000', profile_image: 'https://evil.example/x.png' }])
    ).toThrow();
    expect(
      ops([{ op: 'set_page', rev: '00000000', profile_image: '/api/share/abcdef12/preview' }])
    ).toHaveLength(1);
  });

  it('writes the text blocks: a quote by its fields, an faq card answer as rich text', () => {
    counter = 0;
    const draft = siteDraftFromSite(
      {
        site_title: 'Anna Beispiel',
        tagline: '',
        profile_image: null,
        theme: null,
        contact_email: null,
        contact_phone: null,
        social_links: {},
        sections: {
          pages: homeOnly([
            ...defaultSiteBlocks(seqId),
            defaultSiteBlock('quote', seqId),
            defaultSiteBlock('faq', seqId),
          ]),
        },
        legal: null,
      },
      seqId
    );
    const ydoc = new Y.Doc();
    seedSiteDoc(ydoc, draft, '2026-12-10T00:00:00.000Z');
    const read = decodeSiteDraft(ydoc);
    const quote = blockOf(read, 'quote');
    const faq = blockOf(read, 'faq');
    const result = applySiteOps(
      ydoc,
      ops([
        {
          op: 'set_block',
          block: quote.id,
          rev: siteDraftRevs(read)[quote.id],
          text: 'Mehr Bus.',
          title: 'Anna',
          subtitle: 'Kandidatin',
        },
        { op: 'add_item', block: faq.id, title: 'Wann?', text: 'Am **Sonntag**.' },
      ])
    );
    expect(result.ok).toBe(true);
    const after = decodeSiteDraft(ydoc);
    expect(blockOf(after, 'quote')).toMatchObject({
      text: 'Mehr Bus.',
      author: 'Anna',
      role: 'Kandidatin',
    });
    const card = blockOf(after, 'faq').items[0]!;
    expect(card.title).toBe('Wann?');
    expect(siteRichTextToMarkdown(card.content)).toBe('Am **Sonntag**.');
  });

  it('does nothing on an unseeded doc', () => {
    expect(
      applySiteOps(new Y.Doc(), ops([{ op: 'hide_block', block: 'x', hidden: true }]))
    ).toEqual({
      ok: false,
      code: 'not_seeded',
    });
  });

  it('the editor sees the change: a second doc synced from the first gets it', () => {
    const ydoc = seeded();
    const peer = new Y.Doc();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(ydoc));
    ydoc.on('update', (update: Uint8Array) => Y.applyUpdate(peer, update));
    const draft = decodeSiteDraft(ydoc);
    applySiteOps(
      ydoc,
      ops([{ op: 'set_page', rev: siteDraftRevs(draft)['page'], tagline: 'Neu' }])
    );
    expect(decodeSiteDraft(peer).tagline).toBe('Neu');
  });
});

describe('site markdown', () => {
  it('keeps the closed set and folds the rest into paragraphs', () => {
    const doc = siteMarkdownToRichText('# Eins\n\n#### Vier\n\n[Link](https://x.de) und `code`');
    expect(doc).toEqual({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Eins' }] },
        { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Vier' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Link' },
            { type: 'text', text: ' und ' },
            { type: 'text', text: 'code' },
          ],
        },
      ],
    });
  });

  it('empty input is one empty paragraph', () => {
    expect(siteMarkdownToRichText('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
  });
});
