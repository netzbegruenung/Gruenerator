import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';

import { defaultSitePages, siteDraftFromSite } from '@gruenerator/contracts';
import { decodeSiteDraft, seedSiteDoc, siteDraftRevs } from '@gruenerator/contracts/site-ydoc';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { registerInternalApi } from './internalApi.js';
import { createMemorySiteUndoStore, type SiteUndoStore } from './siteUndoStore.js';

const SITE_ID = '3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f';
const ROOM = `site-${SITE_ID}`;

function seededDoc(): Y.Doc {
  let n = 0;
  const newId = () => `b${(n += 1)}`;
  const draft = siteDraftFromSite(
    {
      site_title: 'Anna',
      tagline: '',
      profile_image: null,
      theme: null,
      contact_email: null,
      contact_phone: null,
      social_links: {},
      sections: { pages: defaultSitePages(newId) },
      legal: null,
    },
    newId
  );
  const doc = new Y.Doc();
  seedSiteDoc(doc, draft, '2026-12-10T00:00:00.000Z');
  return doc;
}

describe('POST /internal/site/:siteId/ops', () => {
  let close: (() => Promise<void>) | null = null;

  afterEach(async () => {
    await close?.();
    close = null;
    vi.unstubAllEnvs();
  });

  async function start(doc: Y.Doc, live = true, siteUndo?: SiteUndoStore): Promise<string> {
    vi.stubEnv('HOCUSPOCUS_INTERNAL_TOKEN', 'secret');
    const app = express();
    const hocuspocus = {
      documents: new Map(),
      openDirectConnection: async () => ({
        transact: async (fn: (d: Y.Doc) => void) => {
          doc.transact(() => fn(doc));
        },
        disconnect: async () => {},
      }),
    };
    registerInternalApi(app, {
      db: async () => (live ? [{ '?column?': 1 }] : []),
      server: { hocuspocus } as unknown as Parameters<typeof registerInternalApi>[1]['server'],
      persistence: {} as Parameters<typeof registerInternalApi>[1]['persistence'],
      ...(siteUndo ? { siteUndo } : {}),
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    close = () => new Promise<void>((resolve) => server.close(() => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    return `http://127.0.0.1:${address.port}/internal/site/${SITE_ID}/ops`;
  }

  const post = (url: string, body: unknown) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-token': 'secret' },
      body: JSON.stringify(body),
    });

  it('applies the list to the live doc and an editor synced to it sees the change', async () => {
    const doc = seededDoc();
    const editor = new Y.Doc();
    Y.applyUpdate(editor, Y.encodeStateAsUpdate(doc));
    doc.on('update', (update: Uint8Array) => Y.applyUpdate(editor, update));
    const rev = siteDraftRevs(decodeSiteDraft(doc))['page'];

    const res = await post(await start(doc), {
      ops: [{ op: 'set_page', rev, tagline: 'Für Musterstadt' }],
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; revs: Record<string, string> };
    expect(body.ok).toBe(true);
    expect(body.revs['page']).not.toBe(rev);
    expect(decodeSiteDraft(editor).tagline).toBe('Für Musterstadt');
  });

  it('takes back an AI step under its undoKey once, keeping a later edit by someone else', async () => {
    const doc = seededDoc();
    const store = createMemorySiteUndoStore();
    const url = await start(doc, true, store);
    const rev = siteDraftRevs(decodeSiteDraft(doc))['page'];
    const first = await post(url, {
      ops: [{ op: 'set_page', rev, tagline: 'KI-Text' }],
      undoKey: 'thread1:turn1',
    });
    expect(await first.json()).toMatchObject({ ok: true, undoable: true });
    await post(url, { ops: [{ op: 'add_page', title: 'Themen' }], undoKey: 'thread1:turn1' });

    // Meanwhile someone renames the site in the editor.
    const fields = doc.getMap('siteFields');
    fields.set('site_title', 'Anna Beispiel');

    const undoUrl = url.replace(/\/ops$/, '/undo');
    const undo = await post(undoUrl, { undoKey: 'thread1:turn1' });
    expect(undo.status).toBe(200);
    const after = decodeSiteDraft(doc);
    expect(after.tagline).toBe('');
    expect(after.pages).toHaveLength(1);
    expect(after.site_title).toBe('Anna Beispiel');

    const again = await post(undoUrl, { undoKey: 'thread1:turn1' });
    expect(again.status).toBe(410);
    expect(await again.json()).toMatchObject({ code: 'SITE_UNDO_GONE' });
  });

  it('adds a further page to the live doc', async () => {
    const doc = seededDoc();
    const res = await post(await start(doc), { ops: [{ op: 'add_page', title: 'Themen' }] });
    expect(res.status).toBe(200);
    expect(decodeSiteDraft(doc).pages.map((page) => page.title)).toEqual(['', 'Themen']);
  });

  it('answers 409 SITE_DRAFT_CHANGED for a stale rev and writes nothing', async () => {
    const doc = seededDoc();
    const before = Y.encodeStateAsUpdate(doc);
    const res = await post(await start(doc), {
      ops: [{ op: 'set_page', rev: '00000000', tagline: 'x' }],
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'SITE_DRAFT_CHANGED', stale: ['page'] });
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  });

  it('answers 400 SITE_OPS_INVALID with paths for an operation that does not apply', async () => {
    const res = await post(await start(seededDoc()), {
      ops: [{ op: 'hide_block', block: 'unknown', hidden: true }],
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      code: 'SITE_OPS_INVALID',
      issues: [{ path: 'ops.0' }],
    });
  });

  it('answers 400 for a body that is no ops list', async () => {
    const res = await post(await start(seededDoc()), { ops: [{ op: 'drop_table' }] });
    expect(res.status).toBe(400);
  });

  it('answers 409 SITE_NOT_SEEDED for a doc the API never seeded', async () => {
    const res = await post(await start(new Y.Doc()), {
      ops: [{ op: 'hide_block', block: 'b2', hidden: true }],
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'SITE_NOT_SEEDED' });
  });

  it('answers 404 for a trashed site and opens no doc', async () => {
    const res = await post(await start(seededDoc(), false), {
      ops: [{ op: 'hide_block', block: 'b2', hidden: true }],
    });
    expect(res.status).toBe(404);
  });

  it('resolves yjs to the same package from this service and from the contracts codec', () => {
    const require = createRequire(import.meta.url);
    const dir = (resolver: NodeJS.Require) =>
      dirname(realpathSync(resolver.resolve('yjs/package.json')));
    const fromCodec = createRequire(
      realpathSync(require.resolve('@gruenerator/contracts/site-ydoc'))
    );
    expect(dir(fromCodec)).toBe(dir(require));
  });
});
