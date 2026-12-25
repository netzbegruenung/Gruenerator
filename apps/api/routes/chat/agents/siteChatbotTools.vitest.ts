import { DEFAULT_SITE_CHATBOT_APPEARANCE, type SiteChatbotResponse } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  mayUse: vi.fn(),
  role: vi.fn(),
  findSite: vi.fn(),
  listSites: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
  access: vi.fn(),
  create: vi.fn(),
  getBot: vi.fn(),
  list: vi.fn(),
  removeBot: vi.fn(),
  save: vi.fn(),
  ownNotebooks: vi.fn(),
}));

vi.mock('../../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    getUserNotebookCollectionsLight = m.ownNotebooks;
  },
}));

vi.mock('../../../services/user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: async () => ({ locale: 'de-DE' }) }),
}));
vi.mock('../../../services/sites/chatbot/botAccess.js', () => ({ mayUseChatbots: m.mayUse }));
vi.mock('../../../services/sites/siteAccess.js', () => ({ requireSiteRole: m.role }));
vi.mock('../../../services/sites/chatbot/siteChatbots.js', () => ({
  getSiteChatbot: m.get,
  setSiteChatbot: m.set,
  removeSiteChatbot: m.remove,
  accessChatbot: m.access,
  createChatbot: m.create,
  getChatbot: m.getBot,
  listChatbots: m.list,
  removeChatbot: m.removeBot,
  saveChatbot: m.save,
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
      contact_url: '',
      use_site_content: false,
      faq: [],
      url: 'https://grsites.test/anna/chat',
      problem: null,
      ...chatbot,
    },
    notebooks,
    system_notebooks: [{ id: 'gruene-de-system', name: 'Grüne Deutschland', description: '' }],
    usage: [],
    limits: { perBotPerDay: 300 },
  } as SiteChatbotResponse;
}

const summary = (id: string, name: string, slug: string, site: object | null = null) => ({
  id,
  slug,
  name,
  url: `https://grsites.test/bot/${slug}`,
  enabled: true,
  problem: null,
  site,
  questions_today: 3,
});
const kita = summary('b1', 'Kita-Bot', 'kita-bot-abc234');
const kita2 = summary('b2', 'Kita-Bot', 'kita-bot-def567');
const other = summary('b3', 'Rad', 'rad-ghj892', {
  id: 's1',
  handle: 'anna',
  title: 'Anna Beispiel',
});

beforeEach(() => {
  vi.clearAllMocks();
  m.mayUse.mockResolvedValue(true);
  m.role.mockResolvedValue({ role: 'admin', groupId: null, creatorId: 'u1' });
  m.findSite.mockResolvedValue({ site });
  m.listSites.mockResolvedValue([site]);
  m.get.mockResolvedValue(response(null));
  m.ownNotebooks.mockResolvedValue(notebooks.map((n) => ({ ...n, moderation: 'ok' as const })));
  m.list.mockResolvedValue({
    chatbots: [kita, kita2, other],
    limit: 5,
    publicOrigin: 'https://grsites.test',
  });
  m.access.mockImplementation(async (id: string) => ({
    ok: true,
    row: { id, name: 'Frag Anna' },
    site: null,
  }));
  m.getBot.mockResolvedValue(response({}));
  m.save.mockImplementation(async (_r: unknown, _u: string, settings: object) => ({
    ok: true,
    response: response({ site: null, ...settings }),
  }));
  m.create.mockImplementation(async (_u: string, settings: object) => ({
    ok: true,
    response: response({ site: null, url: 'https://grsites.test/bot/neu-abc234', ...settings }),
  }));
  m.removeBot.mockResolvedValue(true);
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
    const out = await read({ site: 'anna' });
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
    const out = await set({ site: 'anna', notebooks: ['kita', NB_RAD] });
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
      contact_url: '',
      use_site_content: true,
      faq: [],
      embed_origins: [],
      appearance: DEFAULT_SITE_CHATBOT_APPEARANCE,
    });
    expect(out).toMatchObject({ ok: true, antwortet: true });
    expect(out.note).toMatch(/antwortet unter https:\/\/grsites\.test\/anna\/chat/);
  });

  it('takes fixed answers and the Website switch in its own words', async () => {
    await set({
      site: 'anna',
      notebooks: ['kita'],
      website_als_quelle: false,
      feste_antworten: [{ frage: 'Sprechstunde?', antwort: 'Dienstags 17 Uhr.' }],
    });
    expect(m.set.mock.calls[0]![2]).toMatchObject({
      use_site_content: false,
      faq: [{ question: 'Sprechstunde?', answer: 'Dienstags 17 Uhr.' }],
    });
  });

  it('changes only the fields it names', async () => {
    const look = {
      ...DEFAULT_SITE_CHATBOT_APPEARANCE,
      accent: 'klee' as const,
      launcher_bubble: true,
    };
    m.get.mockResolvedValue(
      response({ greeting: 'Hallo!', voice: 'first_person', appearance: look })
    );
    await set({ site: 'anna', modell: 'bienenelfe' });
    expect(m.set.mock.calls[0]![2]).toMatchObject({
      appearance: look,
      embed_origins: ['https://anna.de'],
      greeting: 'Hallo!',
      voice: 'first_person',
      model: 'bienenelfe',
      notebook_ids: [NB_KITA],
    });
  });

  it('saves nothing for a notebook that is not the person’s own', async () => {
    const out = await set({ site: 'anna', notebooks: ['Fremdes Notebook'] });
    expect(out.error).toMatch(/Kein Notebook „Fremdes Notebook“ zur Auswahl/);
    expect(out.error).toContain('Radverkehr');
    expect(m.set).not.toHaveBeenCalled();
  });

  it('takes a system notebook by name or id, next to an own one', async () => {
    m.set.mockResolvedValue({ ok: true, response: response({}) });
    await set({ site: 'anna', notebooks: ['Kita', 'gruene-de-system'] });
    expect(m.set.mock.calls[0]![2]).toMatchObject({ notebook_ids: [NB_KITA, 'gruene-de-system'] });
    m.set.mockClear();
    await set({ site: 'anna', notebooks: ['Grüne Deutschland'] });
    expect(m.set.mock.calls[0]![2]).toMatchObject({ notebook_ids: ['gruene-de-system'] });
  });

  it('names the field in its own words when a value is out of range', async () => {
    const out = await set({
      site: 'anna',
      name: 'x'.repeat(61),
      vorschlaege: ['a', 'b', 'c', 'd', 'e'],
    });
    expect(out.error).toBe('invalid');
    expect((out.issues as { path: string }[]).map((i) => i.path).sort()).toEqual([
      'name',
      'vorschlaege',
    ]);
    expect(m.set).not.toHaveBeenCalled();
  });

  it('says when it is saved but does not answer yet', async () => {
    m.set.mockResolvedValue({ ok: true, response: response({ problem: 'no_ai_consent' }) });
    const out = await set({ site: 'anna', notebooks: ['Kita'] });
    expect(out.note).toMatch(/antwortet aber noch nicht: .*Einwilligung/);
  });

  it('says a switched-off chatbot answers nobody', async () => {
    m.get.mockResolvedValue(response({}));
    m.set.mockResolvedValue({ ok: true, response: response({ enabled: false }) });
    const out = await set({ site: 'anna', eingeschaltet: false });
    expect(out.note).toMatch(/ausgeschaltet/);
  });
});

describe('chatbot_entfernen', () => {
  it('removes it, or says there is none', async () => {
    m.remove.mockResolvedValue(true);
    expect(await remove({ site: 'anna' })).toMatchObject({ ok: true });
    m.remove.mockResolvedValue(false);
    expect((await remove({ site: 'anna' })).error).toMatch(/nicht \(mehr\)/);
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

describe('standalone chatbots and the chatbot parameter', () => {
  it('lists the person’s chatbots when no target is named', async () => {
    const out = await read({});
    expect((out.chatbots as { kuerzel: string }[]).map((b) => b.kuerzel)).toEqual([
      'kita-bot-abc234',
      'kita-bot-def567',
      'rad-ghj892',
    ]);
    expect(out.chatbots).toContainEqual(
      expect.objectContaining({ name: 'Rad', website: 'Anna Beispiel', heute: 3 })
    );
    expect(out.hinweis).toMatch(/chatbot/);
    expect(m.get).not.toHaveBeenCalled();
  });

  it('reads one by slug, with link and the embedding domains', async () => {
    const out = await read({ chatbot: 'rad-ghj892' });
    expect(m.access).toHaveBeenCalledWith('b3', 'u1');
    expect(out).toMatchObject({
      link: 'https://grsites.test/anna/chat',
      einbetten_auf: ['https://anna.de'],
    });
  });

  it('creates a standalone chatbot and hands out the iframe', async () => {
    const out = await set({
      name: 'Frag die Kita',
      notebooks: ['Kita'],
      einbetten_auf: ['Beispiel.de', 'https://beispiel.de/'],
    });
    expect(m.create).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        name: 'Frag die Kita',
        notebook_ids: [NB_KITA],
        embed_origins: ['https://beispiel.de'],
      })
    );
    expect(m.set).not.toHaveBeenCalled();
    expect(out.iframe).toBe(
      '<iframe src="https://grsites.test/bot/neu-abc234" title="Frag die Kita" style="width:100%;height:600px;border:0" allow="clipboard-write" loading="lazy"></iframe>'
    );
    expect(out.note).toContain('<iframe');
  });

  it('wants a name for a chatbot without website', async () => {
    const out = await set({ notebooks: ['Kita'] });
    expect(out.error).toMatch(/Namen/);
    expect(m.create).not.toHaveBeenCalled();
  });

  it('edits an existing chatbot by its unique name', async () => {
    await set({ chatbot: 'rad', eingeschaltet: false });
    expect(m.save).toHaveBeenCalledOnce();
    expect(m.save.mock.calls[0]![0]).toMatchObject({ id: 'b3' });
    expect(m.save.mock.calls[0]![2]).toMatchObject({ enabled: false });
  });

  it('asks for the slug when a name is ambiguous, and lists names when unknown', async () => {
    const ambiguous = await set({ chatbot: 'kita-bot', eingeschaltet: false });
    expect(ambiguous.error).toMatch(/Mehrere Chatbots.*kita-bot-abc234, kita-bot-def567/);
    const unknown = await set({ chatbot: 'Nope' });
    expect(unknown.error).toMatch(/Kein Chatbot „Nope“.*Rad/);
    expect(m.save).not.toHaveBeenCalled();
  });

  it('refuses a chatbot that is not the person’s', async () => {
    m.access.mockResolvedValue({ ok: false, reason: 'not_found' });
    const out = await set({ chatbot: 'rad', eingeschaltet: false });
    expect(out.error).toMatch(/gehört der Person nicht/);
    expect(m.save).not.toHaveBeenCalled();
  });

  it('refuses invalid embedding domains', async () => {
    const out = await set({ name: 'Neu', einbetten_auf: ['https://x.de/pfad', 'intranet'] });
    expect(out.error).toMatch(/„https:\/\/x\.de\/pfad“, „intranet“/);
    expect(m.create).not.toHaveBeenCalled();
  });

  it('removes a standalone chatbot, and asks which one when none is named', async () => {
    expect(await remove({ chatbot: 'rad' })).toMatchObject({ ok: true });
    expect(m.removeBot).toHaveBeenCalledWith('b3');
    expect((await remove({})).error).toMatch(/Welcher Chatbot/);
  });
});
