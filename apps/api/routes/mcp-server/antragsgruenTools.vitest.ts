import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

const mocks = vi.hoisted(() => {
  class OrderFailed extends Error {
    readonly userText: string;
    constructor(t: string) {
      super(t);
      this.userText = t;
    }
  }
  return {
    OrderFailed,
    hostingConfig: vi.fn(),
    runSiteOrder: vi.fn(),
    runMotionOrder: vi.fn(),
    runAgendaOrder: vi.fn(),
    hostedSitesOf: vi.fn(),
    sitesOrderedBy: vi.fn(),
    isSubdomainAvailable: vi.fn(),
    deliverableContactOf: vi.fn(),
    find: vi.fn(),
  };
});

vi.mock('../../services/antragsgruen/hosting/session.js', () => ({
  hostingConfigFromEnv: mocks.hostingConfig,
  loginRefusalText: () => null,
}));
vi.mock('../../services/antragsgruen/hosting/orderRunner.js', () => ({
  OrderFailed: mocks.OrderFailed,
  runSiteOrder: mocks.runSiteOrder,
  runMotionOrder: mocks.runMotionOrder,
  runAgendaOrder: mocks.runAgendaOrder,
}));
vi.mock('../../services/antragsgruen/hosting/sites.js', () => ({
  MAX_SITES_PER_USER: 3,
  hostedSitesOf: mocks.hostedSitesOf,
  sitesOrderedBy: mocks.sitesOrderedBy,
  readAntragsgruenAgenda: vi.fn(),
  readOwnSite: vi.fn(),
}));
vi.mock('../../services/antragsgruen/hosting/createSite.js', () => ({
  SUBDOMAIN_RE: /^[a-z0-9][a-z0-9-]{2,39}$/,
  isSubdomainAvailable: mocks.isSubdomainAvailable,
}));
vi.mock('../../services/user/accountContact.js', () => ({
  deliverableContactOf: mocks.deliverableContactOf,
}));
vi.mock('../../services/webForms/formClient.js', () => ({
  FormClient: class {},
  FormStepError: class extends Error {},
}));
vi.mock('../chat/agents/antragsgruenTools.js', async () => {
  const { tool } = await import('ai');
  const { z } = await import('zod');
  const make = () =>
    tool({
      description: 'nrw',
      inputSchema: z.object({ query: z.string().optional() }),
      execute: async (args) => mocks.find(args),
    });
  return {
    makeAntragsgruenTool: make,
    makeAntragsgruenLesenTool: make,
    makeAntragsgruenAuswertenTool: make,
  };
});
// Sidesteps a heavy import chain (personalDataTools -> canvasRepository) irrelevant here.
vi.mock('../../services/canvas/canvasRepository.js', () => ({}));

import { registerAntragsgruenTools } from './antragsgruenTools.js';

type Res = { content: Array<{ text: string }>; isError?: boolean };
type Registered = {
  config: { annotations?: Record<string, unknown> };
  h: (a: unknown) => Promise<Res>;
};

function setup(scopes: string[]): Map<string, Registered> {
  const tools = new Map<string, Registered>();
  const server = {
    registerTool: (name: string, config: Registered['config'], h: Registered['h']) =>
      tools.set(name, { config, h }),
  } as unknown as McpServer;
  registerAntragsgruenTools(server, { userId: 'u1', userLocale: 'de-DE', scopes: new Set(scopes) });
  return tools;
}

const site = { subdomain: 'kv-koeln', title: 'KMV Köln' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.hostingConfig.mockReturnValue({ baseUrl: 'https://antragsgruen.de' });
  mocks.hostedSitesOf.mockResolvedValue([site]);
  mocks.sitesOrderedBy.mockResolvedValue(0);
  mocks.isSubdomainAvailable.mockResolvedValue(true);
  mocks.deliverableContactOf.mockResolvedValue({ email: 'me@example.org' });
});

describe('scope gating', () => {
  it('registers by scope', () => {
    expect([...setup(['search']).keys()].sort()).toEqual([
      'antragsgruen',
      'antragsgruen_auswerten',
      'antragsgruen_lesen',
    ]);
    expect([...setup(['content:read']).keys()]).toEqual(['antragsgruen_seite_lesen']);
    expect([...setup(['content:write']).keys()].sort()).toEqual([
      'antragsgruen_antrag_stellen',
      'antragsgruen_seite_anlegen',
      'antragsgruen_tagesordnung',
    ]);
    expect(setup([]).size).toBe(0);
  });

  it('skips the hosting tools without hosting config but keeps the NRW reads', () => {
    mocks.hostingConfig.mockReturnValue(null);
    expect([...setup(['search', 'content:read', 'content:write']).keys()].sort()).toEqual([
      'antragsgruen',
      'antragsgruen_auswerten',
      'antragsgruen_lesen',
    ]);
  });

  it('annotates reads read-only and writes as open-world', () => {
    const tools = setup(['search', 'content:read', 'content:write']);
    expect(tools.get('antragsgruen')!.config.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.get('antragsgruen_seite_lesen')!.config.annotations).toMatchObject({
      readOnlyHint: true,
    });
    expect(tools.get('antragsgruen_seite_anlegen')!.config.annotations).toMatchObject({
      readOnlyHint: false,
      openWorldHint: true,
    });
  });
});

describe('NRW read tools', () => {
  it('pass the chat tool result through', async () => {
    mocks.find.mockResolvedValue({ resultCount: 1, sources: 'Antrag L-02 …' });
    const res = await setup(['search']).get('antragsgruen')!.h({ query: 'Verkehr' });
    expect(mocks.find).toHaveBeenCalledWith({ query: 'Verkehr' });
    expect(res.content[0].text).toContain('Antrag L-02');
  });

  it('surface the chat decline as an error', async () => {
    mocks.find.mockResolvedValue({ resultCount: 0, sources: '', error: 'Nur für Deutschland.' });
    const res = await setup(['search']).get('antragsgruen')!.h({});
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toBe('Nur für Deutschland.');
  });
});

describe('antragsgruen_seite_anlegen', () => {
  const args = {
    title: 'KMV Köln 2027',
    organization: 'GRÜNE KV Köln',
    subdomain: 'kv-koeln-kmv27',
  };
  const tool = () => setup(['content:write']).get('antragsgruen_seite_anlegen')!;

  it('only announces without confirm', async () => {
    const res = await tool().h(args);
    expect(mocks.runSiteOrder).not.toHaveBeenCalled();
    expect(res.content[0].text).toContain('Bestätigung erforderlich');
    expect(res.content[0].text).toContain('kv-koeln-kmv27.antragsgruen.de');
    expect(res.content[0].text).toContain('me@example.org');
  });

  it('runs the order with confirm', async () => {
    mocks.runSiteOrder.mockResolvedValue({ message: 'Die Seite steht.', url: 'https://x' });
    const res = await tool().h({ ...args, confirm: true });
    expect(mocks.runSiteOrder).toHaveBeenCalledWith('u1', {
      title: 'KMV Köln 2027',
      organization: 'GRÜNE KV Köln',
      subdomain: 'kv-koeln-kmv27',
      agenda: null,
    });
    expect(res.content[0].text).toBe('Die Seite steht.');
  });

  it('respects the site limit and taken addresses', async () => {
    mocks.sitesOrderedBy.mockResolvedValue(3);
    expect((await tool().h({ ...args, confirm: true })).isError).toBe(true);
    mocks.sitesOrderedBy.mockResolvedValue(0);
    mocks.isSubdomainAvailable.mockResolvedValue(false);
    const res = await tool().h({ ...args, confirm: true });
    expect(res.content[0].text).toContain('schon vergeben');
    expect(mocks.runSiteOrder).not.toHaveBeenCalled();
  });

  it('turns executor refusals and crashes into German messages', async () => {
    mocks.runSiteOrder.mockRejectedValueOnce(
      new mocks.OrderFailed('Keine Antwort von Antragsgrün.')
    );
    let res = await tool().h({ ...args, confirm: true });
    expect(res).toMatchObject({
      isError: true,
      content: [{ text: 'Keine Antwort von Antragsgrün.' }],
    });
    mocks.runSiteOrder.mockRejectedValueOnce(new Error('ECONNRESET'));
    res = await tool().h({ ...args, confirm: true });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Es wurde nichts bestätigt');
    expect(res.content[0].text).not.toContain('ECONNRESET');
  });
});

describe('antragsgruen_antrag_stellen', () => {
  const args = { titel: 'Mehr Radwege', antragstext: 'Die Stadt baut mehr Radwege überall.' };
  const tool = () => setup(['content:write']).get('antragsgruen_antrag_stellen')!;

  it('announces without confirm, submits with confirm', async () => {
    let res = await tool().h(args);
    expect(mocks.runMotionOrder).not.toHaveBeenCalled();
    expect(res.content[0].text).toContain('Mehr Radwege');
    expect(res.content[0].text).toContain('kv-koeln');

    mocks.runMotionOrder.mockResolvedValue({ message: 'Eingereicht.' });
    res = await tool().h({ ...args, confirm: true, top: '3' });
    expect(mocks.runMotionOrder).toHaveBeenCalledWith('u1', {
      subdomain: 'kv-koeln',
      title: 'Mehr Radwege',
      text: args.antragstext,
      reason: null,
      organization: null,
      agendaItem: '3',
    });
    expect(res.content[0].text).toBe('Eingereicht.');
  });

  it('reports a missing site and executor errors', async () => {
    mocks.hostedSitesOf.mockResolvedValue([]);
    expect((await tool().h({ ...args, confirm: true })).isError).toBe(true);
    mocks.hostedSitesOf.mockResolvedValue([site]);
    mocks.runMotionOrder.mockRejectedValue(new mocks.OrderFailed('Du bist dort nicht mehr Admin.'));
    const res = await tool().h({ ...args, confirm: true });
    expect(res.content[0].text).toBe('Du bist dort nicht mehr Admin.');
  });
});

describe('antragsgruen_tagesordnung', () => {
  const punkte = [{ titel: 'Eröffnung' }, { titel: 'Anträge', antraege: true }];
  const tool = () => setup(['content:write']).get('antragsgruen_tagesordnung')!;

  it('announces replacement without confirm, sets it with confirm', async () => {
    let res = await tool().h({ punkte });
    expect(mocks.runAgendaOrder).not.toHaveBeenCalled();
    expect(res.content[0].text).toContain('ersetzt');

    mocks.runAgendaOrder.mockResolvedValue({ message: 'Die Tagesordnung steht: 2 Punkte.' });
    res = await tool().h({ punkte, confirm: true });
    expect(mocks.runAgendaOrder).toHaveBeenCalledWith('u1', 'kv-koeln', [
      { code: '1.', title: 'Eröffnung', time: null, motions: false },
      { code: '2.', title: 'Anträge', time: null, motions: true },
    ]);
    expect(res.content[0].text).toBe('Die Tagesordnung steht: 2 Punkte.');
  });
});
