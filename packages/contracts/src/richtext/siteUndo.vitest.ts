import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { siteDraftFromSite } from '../schemas/siteDraft.js';
import { siteOpsSchema } from '../schemas/siteOps.js';
import { defaultSiteBlocks } from '../schemas/sites.js';

import {
  applySiteOps,
  decodeSiteDraft,
  seedSiteDoc,
  setSiteField,
  siteDraftRevs,
  siteUndoUpdate,
} from './siteDoc.js';
import { siteRichTextToMarkdown } from './siteMarkdown.js';

function seeded(): Y.Doc {
  let n = 0;
  const newId = () => `id${(n += 1)}`;
  const draft = siteDraftFromSite(
    {
      site_title: 'Anna',
      tagline: 'Alt',
      profile_image: null,
      theme: null,
      contact_email: null,
      contact_phone: null,
      social_links: {},
      sections: { pages: [{ id: 'start', slug: '', title: '', blocks: defaultSiteBlocks(newId) }] },
      legal: null,
    },
    newId
  );
  const doc = new Y.Doc();
  seedSiteDoc(doc, draft, '2026-12-10T00:00:00.000Z');
  return doc;
}

/** Applies ops the way the ops route does and returns what an undo needs. */
function change(doc: Y.Doc, list: unknown[]) {
  const before = Y.encodeStateAsUpdate(doc);
  const mark = Y.encodeStateVector(doc);
  const result = applySiteOps(doc, siteOpsSchema.parse(list));
  expect(result.ok).toBe(true);
  return { before, change: Y.encodeStateAsUpdate(doc, mark) };
}

describe('siteUndoUpdate', () => {
  it('takes back field changes, a new block and a rewritten text', () => {
    const doc = seeded();
    const draft = decodeSiteDraft(doc);
    const revs = siteDraftRevs(draft);
    const about = draft.pages[0]!.blocks.find((block) => block.type === 'about')!;
    const step = change(doc, [
      { op: 'set_page', rev: revs['page'], tagline: 'Neu', variant: 'hell' },
      { op: 'set_block', block: about.id, rev: revs[about.id], text: 'Ganz **neu**' },
      { op: 'add_block', type: 'quote', text: 'Zitat' },
    ]);
    Y.applyUpdate(doc, siteUndoUpdate(step.before, step.change));
    const after = decodeSiteDraft(doc);
    expect(after.tagline).toBe('Alt');
    expect(after.variant).toBe(draft.variant);
    expect(after.pages[0]!.blocks.map((block) => block.type)).toEqual(
      draft.pages[0]!.blocks.map((block) => block.type)
    );
    const aboutAfter = after.pages[0]!.blocks.find((block) => block.id === about.id)!;
    expect(siteRichTextToMarkdown('content' in aboutAfter ? aboutAfter.content : null)).toBe(
      siteRichTextToMarkdown('content' in about ? about.content : null)
    );
  });

  it('brings back a removed block and keeps an edit someone made since', () => {
    const doc = seeded();
    const draft = decodeSiteDraft(doc);
    const revs = siteDraftRevs(draft);
    const quoteless = draft.pages[0]!.blocks.find((block) => block.type === 'heroImage')!;
    const step = change(doc, [
      { op: 'remove_block', block: quoteless.id, rev: revs[quoteless.id] },
    ]);

    // Someone else edits in the editor meanwhile, on another replica.
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    setSiteField(other, 'site_title', 'Anna Beispiel');
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other, Y.encodeStateVector(doc)));

    Y.applyUpdate(doc, siteUndoUpdate(step.before, step.change));
    const after = decodeSiteDraft(doc);
    expect(after.site_title).toBe('Anna Beispiel');
    expect(after.pages[0]!.blocks.map((block) => block.id)).toEqual(
      draft.pages[0]!.blocks.map((block) => block.id)
    );
  });

  it('takes back a page reset with the blocks added after it', () => {
    const doc = seeded();
    const draft = decodeSiteDraft(doc);
    const step = change(doc, [
      { op: 'reset_page', page: 'start', rev: siteDraftRevs(draft)['start'] },
      { op: 'add_block', type: 'text', title: 'Neu' },
    ]);
    Y.applyUpdate(doc, siteUndoUpdate(step.before, step.change));
    expect(decodeSiteDraft(doc).pages[0]!.blocks.map((block) => block.id)).toEqual(
      draft.pages[0]!.blocks.map((block) => block.id)
    );
  });
});
