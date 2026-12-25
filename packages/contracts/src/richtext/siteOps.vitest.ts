import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { claimRuns, claimText } from '../schemas/siteClaim.js';
import { generatedSiteOps } from '../schemas/siteGenerated.js';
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

  it('sets the own headings of themes and actions', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const themes = blockOf(draft, 'themes');
    const actions = blockOf(draft, 'actions');
    const revs = siteDraftRevs(draft);
    const result = applySiteOps(
      ydoc,
      ops([
        { op: 'set_block', block: themes.id, rev: revs[themes.id], title: 'Wofür ich stehe' },
        { op: 'set_block', block: actions.id, rev: revs[actions.id], title: 'Sei dabei' },
      ])
    );
    expect(result.ok).toBe(true);
    const after = decodeSiteDraft(ydoc);
    expect(blockOf(after, 'themes').title).toBe('Wofür ich stehe');
    expect(blockOf(after, 'actions').title).toBe('Sei dabei');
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

describe('applySiteOps: design, claim and pages', () => {
  it('sets the hero claim with a highlighted word, and a highlight alone re-marks it', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const hero = blockOf(draft, 'hero');
    const revs = siteDraftRevs(draft);
    expect(
      applySiteOps(
        ydoc,
        ops([
          {
            op: 'set_block',
            block: hero.id,
            rev: revs[hero.id],
            layout: 'vollbild',
            claim: 'Für ein Berlin, das zusammenhält',
            claim_highlight: 'zusammenhält',
          },
        ])
      ).ok
    ).toBe(true);
    let after = blockOf(decodeSiteDraft(ydoc), 'hero');
    expect(after.layout).toBe('vollbild');
    expect(claimRuns(after.claim)).toEqual([
      { text: 'Für ein Berlin, das ', highlight: false },
      { text: 'zusammenhält', highlight: true },
    ]);
    const rev = siteDraftRevs(decodeSiteDraft(ydoc))[hero.id];
    applySiteOps(ydoc, ops([{ op: 'set_block', block: hero.id, rev, claim_highlight: 'Berlin' }]));
    after = blockOf(decodeSiteDraft(ydoc), 'hero');
    expect(claimRuns(after.claim).find((run) => run.highlight)?.text).toBe('Berlin');
    const rev2 = siteDraftRevs(decodeSiteDraft(ydoc))[hero.id];
    applySiteOps(ydoc, ops([{ op: 'set_block', block: hero.id, rev: rev2, claim: '' }]));
    expect(blockOf(decodeSiteDraft(ydoc), 'hero').claim).toBeUndefined();
  });

  it('refuses a claim on another block type', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const about = blockOf(draft, 'about');
    const result = applySiteOps(
      ydoc,
      ops([{ op: 'set_block', block: about.id, rev: siteDraftRevs(draft)[about.id], claim: 'x' }])
    );
    expect(result.ok).toBe(false);
  });

  it('sets heading bar, image focus and clears the focus with null', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const image = blockOf(draft, 'heroImage');
    const themes = blockOf(draft, 'themes');
    const revs = siteDraftRevs(draft);
    expect(
      applySiteOps(
        ydoc,
        ops([
          {
            op: 'set_block',
            block: image.id,
            rev: revs[image.id],
            heading_bar: true,
            image_focus: { x: 25, y: 75 },
          },
          {
            op: 'add_item',
            block: themes.id,
            title: 'Klima',
            image_focus: { x: 0, y: 0 },
          },
        ])
      ).ok
    ).toBe(true);
    let after = decodeSiteDraft(ydoc);
    expect(blockOf(after, 'heroImage').headingBar).toBe(true);
    expect(blockOf(after, 'heroImage').imageFocus).toEqual({ x: 25, y: 75 });
    expect(blockOf(after, 'themes').items[0]!.imageFocus).toEqual({ x: 0, y: 0 });
    const rev = siteDraftRevs(after)[image.id];
    applySiteOps(ydoc, ops([{ op: 'set_block', block: image.id, rev, image_focus: null }]));
    after = decodeSiteDraft(ydoc);
    expect(blockOf(after, 'heroImage').imageFocus).toBeUndefined();
  });

  it('merges social links and the profile focus into the page fields', () => {
    const ydoc = seeded();
    const rev = siteDraftRevs(decodeSiteDraft(ydoc))['page'];
    applySiteOps(
      ydoc,
      ops([
        {
          op: 'set_page',
          rev,
          profile_image_focus: { x: 50, y: 25 },
          social_links: {
            instagram: 'https://instagram.com/anna',
            mastodon: 'https://gruene.social/@anna',
          },
        },
      ])
    );
    let draft = decodeSiteDraft(ydoc);
    expect(draft.profileImageFocus).toEqual({ x: 50, y: 25 });
    expect(draft.social_links).toEqual({
      instagram: 'https://instagram.com/anna',
      mastodon: 'https://gruene.social/@anna',
    });
    applySiteOps(
      ydoc,
      ops([{ op: 'set_page', rev: siteDraftRevs(draft)['page'], social_links: { instagram: '' } }])
    );
    draft = decodeSiteDraft(ydoc);
    expect(draft.social_links).toEqual({ mastodon: 'https://gruene.social/@anna' });
  });

  it('refuses a social link that is not https', () => {
    expect(
      siteOpsSchema.safeParse([
        { op: 'set_page', rev: '00000000', social_links: { instagram: 'http://x.de' } },
      ]).success
    ).toBe(false);
  });

  it('duplicates a block with its cards right after it and reports the copy', () => {
    const ydoc = seeded();
    const themes = blockOf(decodeSiteDraft(ydoc), 'themes');
    const result = applySiteOps(ydoc, ops([{ op: 'duplicate_block', block: themes.id }]));
    expect(result.ok).toBe(true);
    const blocks = decodeSiteDraft(ydoc).pages[0]!.blocks;
    const at = blocks.findIndex((block) => block.id === themes.id);
    const copy = blocks[at + 1]!;
    expect(result).toEqual({ ok: true, added: [{ op: 0, id: copy.id }] });
    expect(copy.type).toBe('themes');
    expect(copy.id).not.toBe(themes.id);
  });

  it('refuses to duplicate a block that comes once', () => {
    const ydoc = seeded();
    const contact = blockOf(decodeSiteDraft(ydoc), 'contact');
    expect(applySiteOps(ydoc, ops([{ op: 'duplicate_block', block: contact.id }])).ok).toBe(false);
  });

  it('resets a page to its profile and builds it anew in the same list', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const result = applySiteOps(
      ydoc,
      ops([
        { op: 'reset_page', page: 'start', rev: siteDraftRevs(draft)['start'] },
        { op: 'add_block', type: 'text', title: 'Neu', text: 'Hallo' },
        { op: 'add_block', type: 'contact', title: 'Schreib mir' },
      ])
    );
    expect(result.ok).toBe(true);
    const types = decodeSiteDraft(ydoc).pages[0]!.blocks.map((block) => block.type);
    expect(types).toEqual(['hero', 'text', 'contact']);
  });
});

describe('generatedSiteOps', () => {
  it('rebuilds the home page from generated content in one list, keeping the hero', () => {
    const ydoc = seeded();
    const draft = decodeSiteDraft(ydoc);
    const revs = siteDraftRevs(draft);
    const hero = blockOf(draft, 'hero');
    const list = generatedSiteOps(
      {
        hero: {
          heading: 'Lena Neu',
          text: 'Für Freiburg',
          claim: 'Mut für Freiburg',
          claimHighlight: 'Mut',
        },
        about: { title: 'Über mich', content: 'Ich bin *nicht* fett.\n\nZweiter Absatz.' },
        hero_image: {
          title: 'Banner',
          subtitle: 'Unter',
          imageUrl: '/api/image-picker/stock-image/a.jpg',
        },
        themes: [
          { title: 'Klima', content: 'Text', imageUrl: '/api/image-picker/stock-image/b.jpg' },
        ],
        actions: [{ text: 'Mitmachen', link: 'https://gruene.de', imageUrl: '' }],
        contact: { title: 'Schreib mir', email: 'keine-mail', backgroundImageUrl: '' },
      },
      {
        page: 'start',
        pageRev: revs['start']!,
        fieldsRev: revs['page']!,
        hero: { id: hero.id, rev: revs[hero.id]! },
      }
    );
    const result = applySiteOps(ydoc, ops(list));
    expect(result.ok).toBe(true);
    const after = decodeSiteDraft(ydoc);
    expect(after.site_title).toBe('Lena Neu');
    expect(after.contact_email).toBe('');
    expect(after.pages[0]!.blocks.map((block) => block.type)).toEqual([
      'hero',
      'about',
      'heroImage',
      'themes',
      'actions',
      'socialFeed',
      'contact',
    ]);
    expect(blockOf(after, 'hero').id).toBe(hero.id);
    expect(claimText(blockOf(after, 'hero').claim)).toBe('Mut für Freiburg');
    const about = blockOf(after, 'about');
    expect(siteRichTextToMarkdown(about.content)).toBe(
      'Ich bin \\*nicht\\* fett.\n\nZweiter Absatz.'
    );
    expect(JSON.stringify(about.content)).not.toContain('italic');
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
            {
              type: 'text',
              text: 'Link',
              marks: [{ type: 'link', attrs: { href: 'https://x.de' } }],
            },
            { type: 'text', text: ' und ' },
            { type: 'text', text: 'code' },
          ],
        },
      ],
    });
  });

  it('carries links and underline in both directions', () => {
    const md =
      'Mehr dazu [beim **Verband**](https://gruene.de) und <u>unterstrichen</u>.\n\n- [Mail](mailto:a@b.de)';
    expect(siteRichTextToMarkdown(siteMarkdownToRichText(md))).toBe(md);
  });

  it('escapes markup characters of plain text, so it reads back unchanged', () => {
    const doc = siteMarkdownToRichText('Preis 5\\*3 und a\\_b');
    expect(JSON.stringify(doc)).not.toContain('italic');
    expect(siteRichTextToMarkdown(doc)).toBe('Preis 5\\*3 und a\\_b');
  });

  it('keeps only the text of a link a public page may not carry', () => {
    const doc = siteMarkdownToRichText('[Klick](javascript:alert(1)) und [Seite](page:abc)');
    expect(siteRichTextToMarkdown(doc)).toBe('Klick und Seite');
  });

  it('empty input is one empty paragraph', () => {
    expect(siteMarkdownToRichText('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
  });
});
