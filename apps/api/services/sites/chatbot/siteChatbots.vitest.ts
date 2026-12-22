import { SITE_CHATBOT_LIMITS, type SiteChatbotSettings } from '@gruenerator/contracts';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  /** What the next awaited Drizzle statement resolves to, in order. */
  results: [] as unknown[],
  calls: [] as { method: string; args: unknown[] }[],
  notebooks: new Map<string, { id: string; user_id: string }>(),
  role: 'admin' as 'admin' | 'forbidden' | 'not_found',
  locale: 'de-DE' as string | null,
}));

function chain(): unknown {
  const proxy: unknown = new Proxy(() => undefined, {
    get(_target, prop) {
      if (prop === 'then') {
        const result = h.results.shift();
        return (resolve: (value: unknown) => void) => resolve(result);
      }
      return (...args: unknown[]) => {
        h.calls.push({ method: String(prop), args });
        return proxy;
      };
    },
  });
  return proxy;
}

vi.mock('../../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => ({ select: chain, insert: chain, update: chain, delete: chain }),
}));
vi.mock('../../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    getNotebookCollection(id: string) {
      return Promise.resolve(h.notebooks.get(id) ?? null);
    }
    getUserNotebookCollectionsLight() {
      return Promise.resolve([]);
    }
  },
}));
vi.mock('./botAccess.js', () => ({ chatbotProblem: async () => null }));
const sources = vi.hoisted(() => ({
  syncChatbotSources: vi.fn(async (_id: string) => {}),
  removeChatbotSources: vi.fn(async (_row: unknown) => {}),
}));
vi.mock('./botSources.js', () => sources);
vi.mock('../../user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: async () => ({ locale: h.locale }) }),
}));
vi.mock('../siteAccess.js', () => ({
  requireSiteRole: async () => (h.role === 'admin' ? { role: 'admin' } : h.role),
}));
vi.mock('../siteService.js', () => ({
  listSitesFor: async () => [],
  publicSiteOrigin: () => 'https://grsites.test',
  publicSiteUrl: (handle: string) => `https://grsites.test/${handle}`,
}));
vi.mock('../customDomainHosts.js', () => ({ customHostnameForHandle: () => null }));

const store = await import('./siteChatbots.js');

const SETTINGS: SiteChatbotSettings = {
  enabled: true,
  name: 'Frag Anna',
  greeting: '',
  suggestions: [],
  voice: 'assistant',
  model: 'gemma_balanced',
  instructions: '',
  notebook_ids: [],
  show_launcher: true,
  contact_url: '',
  use_site_content: false,
  faq: [],
  embed_origins: [],
  appearance: { accent: null, launcher_label: '', launcher_side: 'right', launcher_bubble: false },
};

const ROW = {
  id: 'bot-1',
  owner_user_id: 'u1',
  slug_suffix: 'abc234',
  site_id: null as string | null,
  embed_origins: [] as string[],
  notebook_ids: [] as string[],
  greeting: '',
  instructions: '',
  voice: 'assistant' as const,
  model: 'gemma_balanced' as const,
  enabled: true,
  name: 'Frag Anna',
  show_launcher: true,
  contact_url: '',
  use_site_content: false,
  faq: [],
  appearance: {},
  source_notebook_id: null as string | null,
  source_docs: {},
  suggestions: [] as string[],
  created_at: new Date(0),
  updated_at: new Date(0),
};
type Row = Parameters<typeof store.saveChatbot>[0];

function own(...ids: string[]) {
  for (const id of ids) h.notebooks.set(id, { id, user_id: 'u1' });
}

/** The values the last `.set(...)` / `.values(...)` of the test carried. */
function written(method: 'set' | 'values'): Record<string, unknown> | undefined {
  return h.calls.find((c) => c.method === method)?.args[0] as Record<string, unknown> | undefined;
}

beforeEach(() => {
  h.results = [];
  h.calls = [];
  h.notebooks.clear();
  h.role = 'admin';
  h.locale = 'de-DE';
});

describe('saveChatbot: notebooks', () => {
  it('drops silently an id that was stored but is no longer the saver’s own', async () => {
    own('mine');
    // update().returning(), recentChatbotUsage()
    h.results = [[{ ...ROW, notebook_ids: ['mine'] }], [], []];
    const result = await store.saveChatbot(
      { ...ROW, notebook_ids: ['mine', 'gone', 'theirs'] } as Row,
      'u1',
      {
        ...SETTINGS,
        notebook_ids: ['mine', 'gone', 'theirs'],
      }
    );
    expect(result.ok).toBe(true);
    expect(written('set')?.notebook_ids).toEqual(['mine']);
  });

  it('refuses a NEWLY added id that is not the saver’s own', async () => {
    h.notebooks.set('foreign', { id: 'foreign', user_id: 'someone-else' });
    for (const id of ['foreign', 'missing']) {
      const result = await store.saveChatbot(ROW as Row, 'u1', { ...SETTINGS, notebook_ids: [id] });
      expect(result).toMatchObject({
        ok: false,
        error: expect.stringContaining('eigenen Notebooks'),
      });
    }
    expect(written('set')).toBeUndefined();
  });

  it('accepts a system notebook of the saver’s audience and refuses the other country’s', async () => {
    h.results = [[{ ...ROW, notebook_ids: ['gruene-de-system'] }], [], []];
    const ok = await store.saveChatbot(ROW as Row, 'u1', {
      ...SETTINGS,
      notebook_ids: ['gruene-de-system'],
    });
    expect(ok.ok).toBe(true);
    expect(written('set')?.notebook_ids).toEqual(['gruene-de-system']);

    const refused = await store.saveChatbot(ROW as Row, 'u1', {
      ...SETTINGS,
      notebook_ids: ['gruene-at-system'],
    });
    expect(refused).toMatchObject({ ok: false, error: expect.stringContaining('System-Notebook') });
  });

  it('a site admin who saves takes over: the previous owner’s notebooks fall away', async () => {
    own('mine');
    h.notebooks.set('old-owner', { id: 'old-owner', user_id: 'u0' });
    // ownerBotCount, update().returning(), recentChatbotUsage(), siteOf()
    h.results = [[{ n: 0 }], [{ ...ROW, owner_user_id: 'u2', site_id: 's1' }], [], [], []];
    const result = await store.saveChatbot(
      { ...ROW, owner_user_id: 'u0', site_id: 's1', notebook_ids: ['old-owner'] } as Row,
      'u2',
      { ...SETTINGS, notebook_ids: ['old-owner'] }
    );
    expect(result.ok).toBe(true);
    expect(written('set')).toMatchObject({ owner_user_id: 'u2', notebook_ids: [] });
  });
});

describe('createChatbot', () => {
  it('stops at the per-owner limit, site chatbots counting too', async () => {
    h.results = [[{ n: SITE_CHATBOT_LIMITS.perOwnerBots }]];
    const result = await store.createChatbot('u1', SETTINGS);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('10 Chatbots') });
    expect(written('values')).toBeUndefined();
  });

  it('normalizes the embed origins and drops duplicates', async () => {
    // ownerBotCount, insert().returning(), recentChatbotUsage()
    h.results = [[{ n: 0 }], [ROW], [], []];
    const result = await store.createChatbot('u1', {
      ...SETTINGS,
      embed_origins: ['Beispiel.DE', 'https://beispiel.de/', 'http://localhost:5173'],
      contact_url: 'anna@beispiel.de',
    });
    expect(result.ok).toBe(true);
    expect(written('values')).toMatchObject({
      site_id: null,
      owner_user_id: 'u1',
      embed_origins: ['https://beispiel.de', 'http://localhost:5173'],
      contact_url: 'mailto:anna@beispiel.de',
    });
    expect(written('values')?.slug_suffix).toMatch(/^[a-zA-Z0-9]{6}$/);
    expect(sources.syncChatbotSources).toHaveBeenCalledWith(ROW.id);
  });

  it.each(['http://beispiel.de', 'https://beispiel.de/pfad', 'javascript:alert(1)', 'nodot'])(
    'rejects %s with a German error naming it',
    async (origin) => {
      h.results = [[{ n: 0 }]];
      const result = await store.createChatbot('u1', { ...SETTINGS, embed_origins: [origin] });
      expect(result).toMatchObject({ ok: false, error: expect.stringContaining(origin) });
      expect(written('values')).toBeUndefined();
    }
  );
});

describe('accessChatbot', () => {
  it('a standalone Chatbot belongs to its creator alone', async () => {
    h.results = [[ROW], [ROW]];
    expect(await store.accessChatbot('bot-1', 'u1')).toMatchObject({ ok: true });
    expect(await store.accessChatbot('bot-1', 'u2')).toEqual({ ok: false, reason: 'not_found' });
  });

  it('the Chatbot of a Website goes by the role on the Website, not by its owner', async () => {
    const siteBot = { ...ROW, owner_user_id: 'u0', site_id: 's1' };
    h.results = [[siteBot], [{ id: 's1', handle: 'anna', title: 'Anna' }]];
    expect(await store.accessChatbot('bot-1', 'u2')).toMatchObject({
      ok: true,
      site: { handle: 'anna' },
    });
    h.role = 'forbidden';
    h.results = [[siteBot]];
    expect(await store.accessChatbot('bot-1', 'u2')).toEqual({ ok: false, reason: 'forbidden' });
  });

  it('an unknown id is not found', async () => {
    h.results = [[]];
    expect(await store.accessChatbot('nope', 'u1')).toEqual({ ok: false, reason: 'not_found' });
  });
});

describe('removeChatbot', () => {
  it('keeps today’s counters, so deleting and recreating resets no daily limit', async () => {
    // chatbotById(), delete().returning(), usage delete
    h.results = [[ROW], [{ id: 'bot-1' }], undefined];
    expect(await store.removeChatbot('bot-1')).toBe(true);
    expect(sources.removeChatbotSources).toHaveBeenCalledWith(ROW);
    const usageDelete = h.calls.filter((c) => c.method === 'where').at(-1)!;
    const { sql: text, params } = new PgDialect().sqlToQuery(usageDelete.args[0] as never);
    expect(text).toContain('"chatbot_id" = $1');
    expect(text).toMatch(/"day" < \(now\(\) AT TIME ZONE 'Europe\/Berlin'\)::date/);
    expect(params).toContain('bot-1');
  });
});
