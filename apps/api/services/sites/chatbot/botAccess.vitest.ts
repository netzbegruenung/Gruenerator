import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  env: { SITE_CHATBOTS_ENABLED: true },
  profile: null as Record<string, unknown> | null,
  entitled: true,
  notebooks: new Map<string, Record<string, unknown>>(),
  published: true,
  siteRole: 'admin' as 'admin' | 'editor' | 'viewer' | null,
  roleAsked: [] as string[][],
}));

vi.mock('../../../config/env.js', () => ({ env: h.env }));
vi.mock('../../user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: async () => h.profile }),
}));
vi.mock('../../user/sitesEntitlement.js', () => ({ isUserSitesEntitled: async () => h.entitled }));
vi.mock('../../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    getNotebookCollection(id: string) {
      return Promise.resolve(h.notebooks.get(id) ?? null);
    }
  },
}));
vi.mock('../../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => ({
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => (h.published ? [{ id: 'site-1' }] : []) }),
      }),
    }),
  }),
}));
vi.mock('../siteAccess.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../siteAccess.js')>()),
  getSiteRole: async (siteId: string, userId: string) => {
    h.roleAsked.push([siteId, userId]);
    return h.siteRole;
  },
}));
vi.mock('../publishedSite.js', () => ({ owningProjectNotTrashed: {} }));

const { availableChatbotRow, chatbotProblem, mayUseChatbots, trialChatbot } =
  await import('./botAccess.js');

const ROW = {
  id: 'bot-1',
  site_id: 'site-1' as string | null,
  owner_user_id: 'owner-1',
  enabled: true,
  notebook_ids: ['nb-1', 'nb-gone'],
} as unknown as Parameters<typeof chatbotProblem>[0];

beforeEach(() => {
  h.env.SITE_CHATBOTS_ENABLED = true;
  h.profile = { id: 'owner-1', is_admin: true, ai_consent_at: '2026-12-01T00:00:00Z' };
  h.entitled = true;
  h.notebooks = new Map([['nb-1', { id: 'nb-1', user_id: 'owner-1', moderation: 'ok' }]]);
  h.published = true;
  h.siteRole = 'admin';
  h.roleAsked = [];
});

describe('chatbotProblem', () => {
  it('answers when every condition holds, even with one notebook gone', async () =>
    expect(await chatbotProblem(ROW)).toBeNull());

  it.each([
    ['instance_off', () => void (h.env.SITE_CHATBOTS_ENABLED = false)],
    ['not_entitled', () => void (h.entitled = false)],
    ['not_entitled', () => void (h.profile = { ...h.profile, is_admin: false })],
    ['no_ai_consent', () => void (h.profile = { ...h.profile, ai_consent_at: null })],
    [
      'no_notebook',
      () => void h.notebooks.set('nb-1', { id: 'nb-1', user_id: 'someone-else', moderation: 'ok' }),
    ],
    [
      'no_notebook',
      () => void h.notebooks.set('nb-1', { id: 'nb-1', user_id: 'owner-1', moderation: 'hidden' }),
    ],
    ['not_published', () => void (h.published = false)],
  ])('%s', async (problem, breakIt) => {
    breakIt();
    expect(await chatbotProblem(ROW)).toBe(problem);
  });

  it('a standalone Chatbot needs no published website', async () => {
    h.published = false;
    expect(await chatbotProblem({ ...ROW, site_id: null })).toBeNull();
    expect(await chatbotProblem(ROW)).toBe('not_published');
  });
});

describe("the owner's role on the Website", () => {
  it.each(['editor', 'viewer', null] as const)(
    'answers neither visitors nor the trial run once the role is %s',
    async (role) => {
      h.siteRole = role;
      expect(await chatbotProblem(ROW)).toBe('not_entitled');
      expect(await availableChatbotRow(ROW)).toBeNull();
      expect(await trialChatbot(ROW)).toEqual({ ok: false, problem: 'not_entitled' });
    }
  );

  it('asks for the owner on that Website, and not at all for a standalone Chatbot', async () => {
    await chatbotProblem(ROW);
    expect(h.roleAsked).toEqual([['site-1', 'owner-1']]);
    h.roleAsked = [];
    h.siteRole = null;
    expect(await chatbotProblem({ ...ROW, site_id: null })).toBeNull();
    expect(h.roleAsked).toEqual([]);
  });
});

describe('mayUseChatbots', () => {
  it('is for instance admins while gated, and for nobody when switched off', async () => {
    expect(await mayUseChatbots('owner-1')).toBe(true);
    h.profile = { is_admin: false };
    expect(await mayUseChatbots('owner-1')).toBe(false);
    h.profile = { is_admin: true };
    h.env.SITE_CHATBOTS_ENABLED = false;
    expect(await mayUseChatbots('owner-1')).toBe(false);
  });
});

describe('released system notebooks', () => {
  const rowWith = (...ids: string[]) =>
    ({ ...ROW, notebook_ids: ids }) as unknown as Parameters<typeof chatbotProblem>[0];

  it('answers from a system notebook alone and keeps own and system ids apart', async () => {
    const bot = await availableChatbotRow(rowWith('nb-1', 'gruene-de-system'));
    expect(bot?.notebookIds).toEqual(['nb-1']);
    expect(bot?.systemNotebookIds).toEqual(['gruene-de-system']);
    const only = await availableChatbotRow(rowWith('gruene-de-system'));
    expect(only?.notebookIds).toEqual([]);
    expect(only?.systemNotebookIds).toEqual(['gruene-de-system']);
  });

  it('drops a collection of the other country, an agent-only one and an unknown id', async () => {
    // A de-DE owner may not release the Austrian party's notebook, nor internal or invented ids.
    const bot = await availableChatbotRow(
      rowWith(
        'nb-1',
        'gruene-at-system',
        'ricarda-lang-tweets-system',
        'examples-system',
        'x-system'
      )
    );
    expect(bot?.systemNotebookIds).toEqual([]);
    expect(await chatbotProblem(rowWith('gruene-at-system'))).toBe('no_notebook');
  });

  it('follows the owner: an Austrian owner releases the Austrian notebook, not the German one', async () => {
    h.profile = { ...h.profile, locale: 'de-AT' };
    const bot = await availableChatbotRow(rowWith('gruene-at-system', 'gruene-de-system'));
    expect(bot?.systemNotebookIds).toEqual(['gruene-at-system']);
  });
});
