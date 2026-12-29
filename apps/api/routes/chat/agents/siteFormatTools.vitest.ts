/**
 * Link pages and business cards through both doors, the chat tools and the MCP tools: read,
 * change, read again. Hocuspocus is stood in for by a Y.Doc in memory that runs the real
 * `applySiteOps`, so limits and refusals are the ones production gives.
 */
import { randomUUID } from 'node:crypto';

import {
  newFormatSite,
  siteDraftFromSite,
  type SiteFormat,
  type SiteOp,
} from '@gruenerator/contracts';
import { applySiteOps, decodeSiteDraft, seedSiteDoc } from '@gruenerator/contracts/site-ydoc';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import type { McpServer } from '@modelcontextprotocol/server';

const state = vi.hoisted(() => ({
  docs: new Map<string, unknown>(),
  sites: [] as Array<Record<string, unknown>>,
  create: vi.fn(),
}));

vi.mock('../../../services/sites/createFormatSite.js', () => ({
  createFormatSite: state.create,
}));

vi.mock('../../../services/sites/siteService.js', () => ({
  listSitesFor: async () => state.sites,
  checkSitePublish: async () => ({ ok: true }),
  publishSiteFor: vi.fn(),
  createSiteFor: vi.fn(),
  publicSiteUrl: (subdomain: string) => `https://grsites.test/${subdomain}`,
}));
vi.mock('../../../services/sites/siteAccess.js', () => ({
  requireSiteRole: async () => ({ role: 'admin', groupId: null, creatorId: 'u1' }),
}));
vi.mock('../../../services/sites/siteDraftDoc.js', () => ({
  ensureSiteDraft: async () => ({ seeded: false }),
  readSiteDraft: async (id: string) => decodeSiteDraft(state.docs.get(id) as Y.Doc),
}));
vi.mock('../../../services/sites/siteMapper.js', () => ({ toSite: (row: unknown) => row }));
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: async (_sql: string, params: unknown[]) =>
      state.sites.filter((site) => site['id'] === params[0]),
  }),
}));
vi.mock('../../../services/collab/hocuspocusInternal.js', () => {
  class HocuspocusInternalError extends Error {
    constructor(
      readonly status: number,
      readonly body: unknown
    ) {
      super('hocuspocus');
    }
  }
  return {
    HocuspocusInternalError,
    hocuspocusInternal: async (_method: string, path: string, body: { ops: SiteOp[] }) => {
      const siteId = path.split('/')[3]!;
      const result = applySiteOps(state.docs.get(siteId) as Y.Doc, body.ops);
      if (result.ok) return { added: result.added, undoable: true };
      if (result.code === 'changed') {
        throw new HocuspocusInternalError(409, {
          code: 'SITE_DRAFT_CHANGED',
          stale: result.stale,
        });
      }
      throw new HocuspocusInternalError(400, result);
    },
  };
});
vi.mock('../../../services/sites/generation/createGeneratedSite.js', () => ({}));
vi.mock('../../../services/sites/generation/runSiteGeneration.js', () => ({}));
vi.mock('../../../services/canvas/canvasRepository.js', () => ({}));

import { registerSiteTools } from '../../mcp-server/siteTools.js';

import { makeSiteFormCreateTool } from './siteFormTool.js';
import { makeSiteEditTool, makeSitesReadTool } from './siteTools.js';

import type { PersonalToolCtx } from './personalDataTools.js';

type Json = Record<string, any>;

function addSite(subdomain: string, title: string, format: SiteFormat | null, role = 'admin') {
  const id = randomUUID();
  const shape = format
    ? newFormatSite(format, { links: [{ title: 'Spenden', link: 'https://a.de' }] }, randomUUID)
    : null;
  const row = {
    id,
    subdomain,
    site_title: title,
    tagline: '',
    theme: shape?.theme ?? 'hell',
    sections: shape?.sections ?? null,
    contact_phone: '',
    contact_email: '',
    social_links: null,
    profile_image: null,
    legal: null,
    is_published: false,
    role,
    group: null,
    preview: format ? { tagline: '', claim: '', blocks: [], format } : null,
  };
  const doc = new Y.Doc();
  seedSiteDoc(doc, siteDraftFromSite(row as never), new Date().toISOString());
  state.docs.set(id, doc);
  state.sites.push(row);
  return id;
}

const ctx = {
  state: { agentConfig: { userId: 'u1' }, messages: [] },
  sourceRegistry: { note: vi.fn() },
} as unknown as PersonalToolCtx;

interface Door {
  read(site?: string): Promise<Json>;
  /** The answer on success, the error text on a refusal. */
  edit(site: string, aenderungen: unknown[]): Promise<{ answer?: Json; error?: string }>;
}

const call = (tool: { execute?: unknown }, args: unknown) =>
  (tool.execute as (a: unknown, o: unknown) => Promise<Json>)(args, {
    toolCallId: 't',
    messages: [],
  });

const chatDoor: Door = {
  read: (site) => call(makeSitesReadTool(ctx), site ? { site } : {}),
  edit: async (site, aenderungen) => {
    const answer = await call(makeSiteEditTool(ctx), { site, aenderungen });
    return answer['error']
      ? { error: [answer['error'], ...(answer['issues'] ?? []).map((i: Json) => i.message)].join() }
      : { answer };
  },
};

function mcpDoor(): Door {
  type Handler = (args: Json) => Promise<{ content: Array<{ text: string }>; isError?: boolean }>;
  const tools = new Map<string, Handler>();
  registerSiteTools(
    {
      registerTool: (name: string, _config: unknown, handler: Handler) => tools.set(name, handler),
    } as unknown as McpServer,
    { userId: 'u1', userLocale: 'de-DE', write: true }
  );
  const text = (result: { content: Array<{ text: string }> }) =>
    result.content.map((part) => part.text).join('\n');
  return {
    read: async (site) => JSON.parse(text(await tools.get('sites_lesen')!(site ? { site } : {}))),
    edit: async (site, aenderungen) => {
      const result = await tools.get('site_bearbeiten')!({ site, aenderungen });
      // A successful change answers with its note alone.
      return result.isError ? { error: text(result) } : { answer: { note: text(result) } };
    },
  };
}

const actionsOf = (read: Json) =>
  (read['pages'][0].blocks as Json[]).find((block) => block['type'] === 'actions')!;

beforeEach(() => {
  state.docs.clear();
  state.sites.length = 0;
});

describe('reading', () => {
  // The stored row only follows on publish: the design of a changed draft would be the old one.
  it('lists the form and the public address of each page, but no design', async () => {
    addSite('anna', 'Anna', null);
    addSite('anna-links', 'Anna', { kind: 'links', design: 'klar' });
    addSite('anna-karte', 'Anna', { kind: 'card', design: 'bild' });
    state.sites[1]!['is_published'] = true;

    const { sites } = await chatDoor.read();

    expect(sites.map((s: Json) => [s['form'], s['design'], s['oeffentlich']])).toEqual([
      ['website', undefined, undefined],
      ['links', undefined, 'https://grsites.test/anna-links'],
      ['card', undefined, undefined],
    ]);
  });

  it('names form and address when a title fits several pages', async () => {
    addSite('anna-beispiel', 'Anna Beispiel', null);
    addSite('anna-links', 'Anna Beispiel', { kind: 'links', design: 'klar' });

    const read = await chatDoor.read('Anna Beispiel');

    expect(read['error']).toContain(
      'Anna Beispiel (Website, anna-beispiel), Anna Beispiel (Linkseite, anna-links)'
    );
  });

  it('asks which page with form and address when none is named', async () => {
    addSite('anna', 'Anna', null);
    addSite('anna-karte', 'Anna', { kind: 'card', design: 'karte' });

    const result = await chatDoor.edit(undefined as never, [
      { op: 'set_page', rev: 'abcdef12', tagline: 'x' },
    ]);

    expect(result.error).toContain('Anna (Website, anna), Anna (Visitenkarte, anna-karte)');
  });

  it('names the article source only to someone with a role there', async () => {
    const source = addSite('blog', 'Blog Musterstadt', null);
    addSite('anna-links', 'Anna', { kind: 'links', design: 'klar', postsFrom: source });

    expect((await chatDoor.read('anna-links'))['artikel_quelle']).toEqual({
      titel: 'Blog Musterstadt',
      adresse: 'blog',
    });

    state.sites.shift();
    expect(await chatDoor.read('anna-links')).not.toHaveProperty('artikel_quelle');
  });
});

describe.each([
  ['chat', () => chatDoor],
  ['MCP', mcpDoor],
])('changing over %s', (_door, open) => {
  it('adds, renames, moves and removes a link', async () => {
    addSite('anna-links', 'Anna', { kind: 'links', design: 'klar' });
    const door = open();

    let block = actionsOf(await door.read('anna-links'));
    await door.edit('anna-links', [
      { op: 'add_item', block: block['id'], title: 'Mitmachen', link: 'https://b.de' },
    ]);
    block = actionsOf(await door.read('anna-links'));
    expect(block['items'].map((i: Json) => i['title'])).toEqual(['Spenden', 'Mitmachen']);

    const added = block['items'][1].id;
    await door.edit('anna-links', [
      { op: 'set_item', block: block['id'], item: added, rev: block['rev'], title: 'Dabei sein' },
      { op: 'move_item', block: block['id'], item: added, to: 0 },
    ]);
    block = actionsOf(await door.read('anna-links'));
    expect(block['items'].map((i: Json) => i['title'])).toEqual(['Dabei sein', 'Spenden']);

    await door.edit('anna-links', [
      { op: 'remove_item', block: block['id'], item: added, rev: block['rev'] },
    ]);
    expect(actionsOf(await door.read('anna-links'))['items']).toHaveLength(1);
  });

  it('changes the phone and the short text of a card', async () => {
    addSite('anna-karte', 'Anna', { kind: 'card', design: 'karte' });
    const door = open();

    const { page } = await door.read('anna-karte');
    await door.edit('anna-karte', [
      { op: 'set_page', rev: page.rev, contact_phone: '+49 30 123' },
      { op: 'set_format', rev: page.rev, intro: 'Für Musterstadt' },
    ]);

    expect((await door.read('anna-karte'))['page']).toMatchObject({
      contact_phone: '+49 30 123',
      format: { kind: 'card', design: 'karte', intro: 'Für Musterstadt' },
    });
  });

  it('switches design and live, and takes the article source by address', async () => {
    const source = addSite('blog', 'Blog Musterstadt', null);
    addSite('anna-links', 'Anna', { kind: 'links', design: 'klar' });
    const door = open();

    let { page } = await door.read('anna-links');
    await door.edit('anna-links', [
      { op: 'set_format', rev: page.rev, design: 'plakat', live: false, posts_from: 'blog' },
    ]);
    ({ page } = await door.read('anna-links'));

    expect(page.format).toEqual({
      kind: 'links',
      design: 'plakat',
      live: false,
      postsFrom: source,
    });
  });

  it('refuses the seventh link and says why', async () => {
    addSite('anna-links', 'Anna', { kind: 'links', design: 'klar' });
    const door = open();
    const block = actionsOf(await door.read('anna-links'));
    const add = (n: number) => ({
      op: 'add_item',
      block: block['id'],
      title: `L${n}`,
      link: 'https://a.de',
    });

    const result = await door.edit('anna-links', [2, 3, 4, 5, 6, 7].map(add));

    expect(result.error).toContain('Höchstens 6 Karten');
    expect(actionsOf(await door.read('anna-links'))['items']).toHaveLength(1);
  });

  it('names the form in what it reports back', async () => {
    addSite('anna-links', 'Anna', { kind: 'links', design: 'klar' });
    const door = open();
    const { page } = await door.read('anna-links');

    const { answer } = await door.edit('anna-links', [
      { op: 'set_page', rev: page.rev, tagline: 'Hallo' },
    ]);

    expect(answer!['note']).toContain('Linkseite');
    expect(answer!['note']).not.toContain('Website');
  });
});

describe('MCP', () => {
  it('has no undo handle', async () => {
    addSite('anna-links', 'Anna', { kind: 'links', design: 'klar' });
    const door = mcpDoor();
    const { page } = await door.read('anna-links');
    const { answer } = await door.edit('anna-links', [
      { op: 'set_format', rev: page.rev, design: 'kacheln' },
    ]);
    expect(answer!['note']).not.toContain('undo');
  });

  it('has the undo handle in the chat for set_format', async () => {
    const id = addSite('anna-links', 'Anna', { kind: 'links', design: 'klar' });
    const { page } = await chatDoor.read('anna-links');
    const { answer } = await chatDoor.edit('anna-links', [
      { op: 'set_format', rev: page.rev, design: 'kacheln' },
    ]);
    expect(answer!['undo']).toMatchObject({ siteId: id });
  });
});

describe('site_form_anlegen', () => {
  const create = (args: Json, project: { id: string } | null = null) =>
    call(
      makeSiteFormCreateTool({
        ...ctx,
        state: { ...ctx.state, project },
      } as unknown as PersonalToolCtx),
      args
    );
  const made = (over: Json = {}) => ({
    ok: true,
    site: { subdomain: 'anna', site_title: 'Anna', sections: {} },
    sources: [],
    source: null,
    ...over,
  });

  beforeEach(() => state.create.mockReset().mockResolvedValue(made()));

  it('passes the details on, with the default design of the form', async () => {
    await create(
      {
        form: 'links',
        adresse: 'Anna',
        name: 'Anna',
        funktion: 'Stadträtin',
        telefon: '+49 1',
        farbe: 'dunkel',
        links: [{ text: 'Spenden', link: 'https://a.de' }],
        themen: [{ titel: 'Klima', text: 'Radwege' }],
      },
      { id: 'g1' }
    );
    expect(state.create).toHaveBeenCalledWith('u1', {
      subdomain: 'anna',
      groupId: 'g1',
      format: { kind: 'links', design: 'klar' },
      page: {
        name: 'Anna',
        tagline: 'Stadträtin',
        phone: '+49 1',
        variant: 'dunkel',
        links: [{ title: 'Spenden', link: 'https://a.de' }],
        themes: [{ title: 'Klima', text: 'Radwege' }],
      },
    });
    await create({ form: 'card', adresse: 'anna', name: 'Anna', im_projekt: false }, { id: 'g1' });
    expect(state.create.mock.calls[1]![1]).toMatchObject({
      groupId: null,
      format: { kind: 'card', design: 'karte' },
    });
  });

  it('answers with the editor link and what is still empty', async () => {
    const result = await create({ form: 'card', adresse: 'anna', name: 'Anna', email: 'a@b.de' });

    expect(result).toMatchObject({ ok: true, adresse: 'anna', editor_link: '/sites/anna' });
    expect(result['leer']).toEqual([
      'funktion',
      'foto',
      'telefon',
      'kanaele',
      'kurztext',
      'anschrift',
    ]);
    expect(result['note']).toContain('Visitenkarte „Anna“');
    expect(result['note']).toContain('telefon');
    expect(result['note']).toContain('Impressum');
  });

  it('says why no article source is set when two websites have articles', async () => {
    state.create.mockResolvedValue(
      made({
        sources: [
          { site_title: 'Blog A', subdomain: 'a', preview: null },
          { site_title: 'Blog B', subdomain: 'b', preview: null },
        ],
      })
    );
    const result = await create({ form: 'links', adresse: 'anna', name: 'Anna' });
    expect(result['note']).toContain('Blog A (Website, a)');
    expect(result['note']).toContain('posts_from');
  });

  it('says that a source which is not published shows nothing yet', async () => {
    const source = { site_title: 'Blog A', subdomain: 'a', preview: null, is_published: false };
    state.create.mockResolvedValue(made({ source }));
    const args = { form: 'links', adresse: 'anna', name: 'Anna', artikel_aus: 'a' };
    expect((await create(args))['note']).toContain('noch nicht veröffentlicht');
    state.create.mockResolvedValue(made({ source: { ...source, is_published: true } }));
    expect((await create(args))['note']).not.toContain('noch nicht veröffentlicht');
  });

  it('speaks of no articles for Kacheln, which shows none', async () => {
    const args = { form: 'links', design: 'kacheln', adresse: 'anna', name: 'Anna' };
    expect((await create(args))['note']).not.toContain('Artikel');
  });

  it.each([
    ['card', { links: undefined, artikel_aus: 'blog' }, 'artikel_aus'],
    ['card', { live: false }, 'live'],
    ['links', { kurztext: 'Hallo' }, 'kurztext'],
    ['links', { anschrift: 'Markt 1' }, 'anschrift'],
  ])('refuses on a %s what only the other form has: %o', async (form, extra, field) => {
    const result = await create({ form, adresse: 'anna', name: 'Anna', ...extra });
    expect(result['issues']).toEqual([expect.objectContaining({ path: field })]);
    expect(state.create).not.toHaveBeenCalled();
  });

  it('passes the refusal of the service on, with the field names', async () => {
    state.create.mockResolvedValue({
      ok: false,
      code: 'invalid',
      issues: [{ path: 'foto', message: 'Kein Bild' }],
    });
    const result = await create({ form: 'card', adresse: 'anna', name: 'Anna' });
    expect(result).toMatchObject({ error: 'invalid', issues: [{ path: 'foto' }] });
    state.create.mockResolvedValue({ ok: false, code: 'taken', message: 'Adresse vergeben' });
    expect(await create({ form: 'card', adresse: 'anna', name: 'Anna' })).toEqual({
      error: 'Adresse vergeben',
    });
  });
});
