import { type SiteChatbotResponse } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  mayUse: vi.fn(),
  role: vi.fn(),
  findSite: vi.fn(),
  listSites: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('../../../services/sites/chatbot/botAccess.js', () => ({ mayUseChatbots: m.mayUse }));
vi.mock('../../../services/sites/siteAccess.js', () => ({ requireSiteRole: m.role }));
vi.mock('../../../services/sites/chatbot/siteChatbots.js', () => ({
  getSiteChatbot: m.get,
  setSiteChatbot: m.set,
  removeSiteChatbot: m.remove,
}));
vi.mock('../../../services/sites/siteService.js', () => ({
  listSitesFor: m.listSites,
  publishSiteFor: vi.fn(),
  publicSiteUrl: (subdomain: string) => `https://grsites.test/${subdomain}`,
}));
vi.mock('../../../services/sites/siteDraftOps.js', () => ({
  findSite: m.findSite,
  applySiteDraftOps: vi.fn(),
  readSiteOutline: vi.fn(),
}));
vi.mock('../../../services/sites/generation/createGeneratedSite.js', () => ({}));

import {
  NOT_ENTITLED,
  makeChatbotReadTool,
  makeChatbotRemoveTool,
  makeChatbotSetTool,
  resolveNotebooks,
} from './siteChatbotTools.js';

import type { PersonalToolCtx } from './personalDataTools.js';

const ctx = {
  state: { agentConfig: { userId: 'u1' }, messages: [] },
  sourceRegistry: { note: vi.fn() },
} as unknown as PersonalToolCtx;

type Run = (args: unknown) => Promise<Record<string, unknown>>;
const runner =
  (make: (c: PersonalToolCtx) => { execute?: unknown }): Run =>
  (args) =>
    (make(ctx).execute as (a: unknown, o: unknown) => Promise<Record<string, unknown>>)(args, {
      toolCallId: 't',
      messages: [],
    });
const read = runner(makeChatbotReadTool);
const set = runner(makeChatbotSetTool);
const remove = runner(makeChatbotRemoveTool);

const site = { id: 's1', subdomain: 'anna', site_title: 'Anna Beispiel', role: 'admin' };
const NB_KITA = '11111111-1111-4111-8111-111111111111';
const NB_RAD = '22222222-2222-4222-8222-222222222222';
const notebooks = [
  { id: NB_KITA, name: 'Kita' },
  { id: NB_RAD, name: 'Radverkehr' },
];

function response(chatbot: Partial<NonNullable<SiteChatbotResponse['chatbot']>> | null) {
  return {
    chatbot: chatbot && {
      id: 'b1',
      slug: 'frag-anna-abc234',
      site: null,
      embed_origins: ['https://anna.de'],
      enabled: true,
      name: 'Frag Anna',
      greeting: '',
      suggestions: [],
      voice: 'assistant',
      model: 'gemma_balanced',
      instructions: '',
      notebook_ids: [NB_KITA],
      show_launcher: true,
      url: 'https://grsites.test/anna/chat',
      problem: null,
      ...chatbot,
    },
    notebooks,
    usage: [],
    limits: { perBotPerDay: 300 },
  } as SiteChatbotResponse;
}

beforeEach(() => {
  vi.clearAllMocks();
  m.mayUse.mockResolvedValue(true);
  m.role.mockResolvedValue({ role: 'admin', groupId: null, creatorId: 'u1' });
  m.findSite.mockResolvedValue({ site });
  m.listSites.mockResolvedValue([site]);
  m.get.mockResolvedValue(response(null));
  m.set.mockImplementation(async (_s: string, _u: string, settings: object) => ({
    ok: true,
    response: response(settings),
  }));
});

describe('who may use the chatbot tools', () => {
  it('refuses people the settings would refuse, before touching any site', async () => {
    m.mayUse.mockResolvedValue(false);
    for (const run of [read, set, remove]) {
      expect(await run({ site: 'anna' })).toEqual({ error: NOT_ENTITLED });
    }
    expect(m.findSite).not.toHaveBeenCalled();
    expect(m.set).not.toHaveBeenCalled();
    expect(m.remove).not.toHaveBeenCalled();
  });

  it('refuses editors: only admins of the website set up its chatbot', async () => {
    m.role.mockResolvedValue('forbidden');
    expect((await set({ site: 'anna', notebooks: ['Kita'] })).error).toMatch(/Admins/);
    expect((await remove({ site: 'anna' })).error).toMatch(/Admins/);
    expect(m.set).not.toHaveBeenCalled();
    expect(m.remove).not.toHaveBeenCalled();
  });
});

describe('chatbot_lesen', () => {
  it('says there is none yet and lists the notebooks it could use', async () => {
    const out = await read({});
    expect(out).toMatchObject({ eingerichtet: false, verfuegbare_notebooks: notebooks });
  });

  it('names the notebooks and why an enabled chatbot does not answer', async () => {
    m.get.mockResolvedValue(response({ problem: 'not_published' }));
    const out = await read({ site: 'anna' });
    expect(out).toMatchObject({
      eingerichtet: true,
      antwortet: false,
      problem: 'not_published',
      notebooks: [{ id: NB_KITA, name: 'Kita' }],
      chat_seite: 'https://grsites.test/anna/chat',
    });
    expect(out.grund).toMatch(/veröffentlicht/);
  });
});

describe('chatbot_einrichten', () => {
  it('creates one from the defaults, taking notebooks by name', async () => {
    const out = await set({ notebooks: ['kita', NB_RAD] });
    expect(m.set).toHaveBeenCalledWith('s1', 'u1', {
      enabled: true,
      name: 'Frag Anna Beispiel',
      greeting: '',
      suggestions: [],
      voice: 'assistant',
      model: 'gemma_balanced',
      instructions: '',
      notebook_ids: [NB_KITA, NB_RAD],
      show_launcher: true,
      embed_origins: [],
    });
    expect(out).toMatchObject({ ok: true, antwortet: true });
    expect(out.note).toMatch(/antwortet unter https:\/\/grsites\.test\/anna\/chat/);
  });

  it('changes only the fields it names', async () => {
    m.get.mockResolvedValue(response({ greeting: 'Hallo!', voice: 'first_person' }));
    await set({ modell: 'bienenelfe' });
    expect(m.set.mock.calls[0]![2]).toMatchObject({
      embed_origins: ['https://anna.de'],
      greeting: 'Hallo!',
      voice: 'first_person',
      model: 'bienenelfe',
      notebook_ids: [NB_KITA],
    });
  });

  it('saves nothing for a notebook that is not the person’s own', async () => {
    const out = await set({ notebooks: ['Fremdes Notebook'] });
    expect(out.error).toMatch(/Kein eigenes Notebook „Fremdes Notebook“/);
    expect(out.error).toContain('Radverkehr');
    expect(m.set).not.toHaveBeenCalled();
  });

  it('names the field in its own words when a value is out of range', async () => {
    const out = await set({ name: 'x'.repeat(61), vorschlaege: ['a', 'b', 'c', 'd', 'e'] });
    expect(out.error).toBe('invalid');
    expect((out.issues as { path: string }[]).map((i) => i.path).sort()).toEqual([
      'name',
      'vorschlaege',
    ]);
    expect(m.set).not.toHaveBeenCalled();
  });

  it('says when it is saved but does not answer yet', async () => {
    m.set.mockResolvedValue({ ok: true, response: response({ problem: 'no_ai_consent' }) });
    const out = await set({ notebooks: ['Kita'] });
    expect(out.note).toMatch(/antwortet aber noch nicht: .*Einwilligung/);
  });

  it('says a switched-off chatbot answers nobody', async () => {
    m.get.mockResolvedValue(response({}));
    m.set.mockResolvedValue({ ok: true, response: response({ enabled: false }) });
    const out = await set({ eingeschaltet: false });
    expect(out.note).toMatch(/ausgeschaltet/);
  });
});

describe('chatbot_entfernen', () => {
  it('removes it, or says there is none', async () => {
    m.remove.mockResolvedValue(true);
    expect(await remove({})).toMatchObject({ ok: true });
    m.remove.mockResolvedValue(false);
    expect((await remove({})).error).toMatch(/keinen Chatbot/);
  });
});

describe('resolveNotebooks', () => {
  it('asks for the id when two notebooks share a name', () => {
    const twins = [...notebooks, { id: 'x', name: 'Kita' }];
    const out = resolveNotebooks(['Kita'], twins);
    expect(out).toMatchObject({ ok: false });
    expect(!out.ok && out.message).toMatch(/Mehrere Notebooks/);
  });

  it('drops a notebook named twice', () => {
    expect(resolveNotebooks(['Kita', NB_KITA], notebooks)).toEqual({ ok: true, ids: [NB_KITA] });
  });
});
