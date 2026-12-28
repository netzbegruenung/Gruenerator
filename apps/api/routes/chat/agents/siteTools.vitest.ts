import { beforeEach, describe, expect, it, vi } from 'vitest';

const { listMock, findMock, applyMock, publishMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  findMock: vi.fn(),
  applyMock: vi.fn(),
  publishMock: vi.fn(),
}));

vi.mock('../../../services/sites/siteService.js', () => ({
  listSitesFor: listMock,
  publishSiteFor: publishMock,
  publicSiteUrl: (subdomain: string) => `https://grsites.test/${subdomain}`,
}));
vi.mock('../../../services/sites/siteDraftOps.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/sites/siteDraftOps.js')>()),
  findSite: findMock,
  applySiteDraftOps: applyMock,
  readSiteOutline: vi.fn(),
}));
const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));
vi.mock('../../../services/sites/generation/createGeneratedSite.js', () => ({
  createGeneratedSite: createMock,
}));

import { makeSiteCreateTool } from './siteCreateTool.js';
import {
  makeSiteEditTool,
  makeSiteSketchTool,
  makeSitePublishTool,
  makeSitesReadTool,
  publishHint,
} from './siteTools.js';

import type { PersonalToolCtx } from './personalDataTools.js';

const ctx = {
  state: { agentConfig: { userId: 'u1' }, messages: [] },
  sourceRegistry: { note: vi.fn() },
} as unknown as PersonalToolCtx;

const run = (tool: ReturnType<typeof makeSitesReadTool>, args: unknown) =>
  (tool.execute as (a: unknown, o: unknown) => Promise<Record<string, unknown>>)(args, {
    toolCallId: 't',
    messages: [],
  });

const site = {
  id: 's1',
  subdomain: 'anna',
  site_title: 'Anna',
  is_published: false,
  role: 'admin',
  group: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  findMock.mockResolvedValue({ site });
});

describe('sites_lesen', () => {
  it('lists the sites with the editor link', async () => {
    listMock.mockResolvedValue([site]);
    const result = await run(makeSitesReadTool(ctx), {});
    expect(result['sites']).toEqual([
      {
        titel: 'Anna',
        adresse: 'anna',
        form: 'website',
        rolle: 'admin',
        status: 'Entwurf',
        editor_link: '/sites/anna',
      },
    ]);
  });

  it('marks the sites that have published articles', async () => {
    listMock.mockResolvedValue([{ ...site, has_posts: true }]);
    const result = await run(makeSitesReadTool(ctx), {});
    expect(result['sites']).toMatchObject([{ adresse: 'anna', artikel: 'veröffentlicht' }]);
  });
});

describe('site_bearbeiten', () => {
  it('tells the model to read again on a stale rev, nothing saved', async () => {
    applyMock.mockResolvedValue({ ok: false, code: 'changed', stale: ['b1'] });
    const result = await run(makeSiteEditTool(ctx), {
      site: 'anna',
      aenderungen: [{ op: 'remove_block', block: 'b1', rev: 'abcdef12' }],
    });
    expect(result).toMatchObject({ error: 'changed', stale: ['b1'] });
    expect(String(result['note'])).toContain('neu');
  });

  it('passes the ops to the one write path of the found site', async () => {
    applyMock.mockResolvedValue({ ok: true, added: [], outline: null });
    const aenderungen = [{ op: 'hide_block', block: 'b1', hidden: true }];
    await run(makeSiteEditTool(ctx), { site: 'anna', aenderungen });
    expect(applyMock).toHaveBeenCalledWith('u1', 's1', aenderungen, {
      undoKey: expect.stringMatching(/^chat:[0-9a-f-]{36}$/),
    });
  });

  it('uses the only website when none is named, and asks among several', async () => {
    applyMock.mockResolvedValue({ ok: true, added: [], outline: null });
    const aenderungen = [{ op: 'hide_block', block: 'b1', hidden: true }];
    listMock.mockResolvedValue([site]);
    await run(makeSiteEditTool(ctx), { aenderungen });
    expect(applyMock).toHaveBeenCalledWith('u1', 's1', aenderungen, expect.anything());

    listMock.mockResolvedValue([
      site,
      { ...site, id: 's2', subdomain: 'bernd', site_title: 'Bernd' },
    ]);
    const result = await run(makeSiteEditTool(ctx), { aenderungen });
    expect(result['error']).toContain('Anna (Website, anna), Bernd (Website, bernd)');
    expect(applyMock).toHaveBeenCalledTimes(1);
  });

  it('writes to the site of the editor sidebar and hands back the undo step', async () => {
    applyMock.mockResolvedValue({
      ok: true,
      added: [{ op: 0, id: 'n1' }],
      undoable: true,
      outline: null,
    });
    const scoped = {
      ...ctx,
      state: {
        ...ctx.state,
        siteScope: {
          siteId: 's9',
          subdomain: 'bert',
          title: 'Bert',
          role: 'editor',
          selection: null,
        },
      },
    } as unknown as PersonalToolCtx;
    const aenderungen = [{ op: 'hide_block', block: 'b1', hidden: true }];
    const result = await run(makeSiteEditTool(scoped), { aenderungen });
    expect(findMock).not.toHaveBeenCalled();
    expect(applyMock.mock.calls[0]?.[1]).toBe('s9');
    expect(result).toMatchObject({
      ok: true,
      changed: ['b1', 'n1'],
      undo: { siteId: 's9', key: expect.any(String) },
    });
  });
});

describe('site_veroeffentlichen', () => {
  it('names the missing imprint as a job for the editor', async () => {
    publishMock.mockResolvedValue({
      ok: false,
      code: 'not_ready',
      issues: [{ path: 'legal', message: 'Impressumsangaben fehlen' }],
    });
    const result = await run(makeSitePublishTool(ctx), { site: 'anna', veroeffentlichen: true });
    expect(result['note']).toBe(publishHint([{ path: 'legal', message: '' }]));
    expect(String(result['note'])).toContain('Impressum');
  });

  it('returns the public address after publishing', async () => {
    publishMock.mockResolvedValue({ ok: true, site: { ...site, is_published: true } });
    const result = await run(makeSitePublishTool(ctx), { site: 'anna', veroeffentlichen: true });
    expect(result).toMatchObject({ ok: true, oeffentlich: 'https://grsites.test/anna' });
  });
});

describe('site_anlegen', () => {
  it('passes the chosen top and blog on as the design', async () => {
    createMock.mockResolvedValue({ ok: true, site: { subdomain: 'anna', site_title: 'Anna' } });
    const result = await run(makeSiteCreateTool(ctx), {
      beschreibung: 'Anna, Kandidatin in Musterstadt, Klima und Radwege',
      adresse: 'Anna',
      kopf: 'karte',
      blog: true,
    });
    expect(createMock.mock.calls[0]?.[1]).toMatchObject({
      subdomain: 'anna',
      design: { heroLayout: 'karte', blog: 'cards' },
    });
    expect(result).toMatchObject({ ok: true, adresse: 'anna' });
  });

  it('defaults to the full-width top without a blog', async () => {
    createMock.mockResolvedValue({ ok: true, site: { subdomain: 'anna', site_title: 'Anna' } });
    await run(makeSiteCreateTool(ctx), {
      beschreibung: 'Anna, Kandidatin in Musterstadt',
      adresse: 'anna',
    });
    expect(createMock.mock.calls[0]?.[1]).toMatchObject({
      design: { heroLayout: 'vollbild', blog: 'none' },
    });
  });
});

describe('site_skizze', () => {
  it('has no side effect', async () => {
    const result = await run(makeSiteSketchTool(), { name: 'Anna', themen: ['Klima'] });
    expect(result).toEqual({ ok: true });
    expect(createMock).not.toHaveBeenCalled();
  });
});
