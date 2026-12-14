import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/server';

const mocks = vi.hoisted(() => ({
  getShareLinks: vi.fn(),
  listRoots: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  extract: vi.fn(),
}));

vi.mock('../../utils/integrations/nextcloud/shareManager.js', () => ({
  NextcloudShareManager: { getShareLinks: mocks.getShareLinks },
}));

vi.mock('../../services/files/index.js', async (orig) => {
  const real = await orig<typeof import('../../services/files/index.js')>();
  const provider = {
    ...real.nextcloudShareProvider,
    id: 'nextcloud-share',
    listRoots: mocks.listRoots,
    list: mocks.list,
    read: mocks.read,
  };
  return {
    ...real,
    nextcloudShareProvider: provider,
    getCloudProvider: () => provider,
  };
});

vi.mock('../../services/document-services/DocumentProcessingService/textExtraction.js', () => ({
  extractTextFromFile: mocks.extract,
}));

// Sidesteps a heavy import chain (personalDataTools -> canvasRepository) irrelevant here.
vi.mock('../../services/canvas/canvasRepository.js', () => ({}));
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    getUserNotebookCollectionsLight = async () => [];
  },
}));

import { registerWolkeTools, WOLKE_MCP_TOOL } from './wolkeTools.js';

type Handler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
}>;
type Registered = {
  config: { annotations?: Record<string, unknown>; inputSchema: Record<string, unknown> };
  h: Handler;
};

function setup(): Registered {
  const tools = new Map<string, Registered>();
  const server = {
    registerTool: (name: string, config: Registered['config'], h: Handler) =>
      tools.set(name, { config, h }),
  } as unknown as McpServer;
  registerWolkeTools(server, { userId: 'u1', userLocale: 'de-DE' });
  return tools.get(WOLKE_MCP_TOOL)!;
}

const link = (id: string, mcp_enabled: boolean, is_active = true) => ({
  id,
  share_link: `https://wolke.netzbegruenung.de/s/${id}`,
  label: id,
  base_url: null,
  share_token: id,
  password: null,
  is_active,
  mcp_enabled,
  created_at: '2026-12-01T00:00:00Z',
});

const root = (connectionId: string, origin: 'own' | 'group' = 'own') => ({
  connectionId,
  providerId: 'nextcloud-share' as const,
  label: connectionId,
  host: 'wolke.netzbegruenung.de',
  origin,
  isActive: true,
  secret: `https://wolke.netzbegruenung.de/s/${connectionId}`,
  password: null,
});

beforeEach(() => vi.clearAllMocks());

describe('wolke_dateien MCP tool', () => {
  it('is read-only and offers no way to connect a link', () => {
    const tool = setup();
    expect(tool.config.annotations?.readOnlyHint).toBe(true);
    const action = tool.config.inputSchema.action as { options: string[] };
    expect(action.options).toEqual(['list_connections', 'list', 'find', 'read']);
  });

  it('lists only own, active connections the person switched on for MCP', async () => {
    mocks.getShareLinks.mockResolvedValue([
      link('freigegeben', true),
      link('privat', false),
      link('inaktiv', true, false),
    ]);
    mocks.listRoots.mockResolvedValue([
      root('freigegeben'),
      root('privat'),
      root('inaktiv'),
      root('projekt', 'group'),
    ]);
    const res = await setup().h({ action: 'list_connections' });
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).toContain('freigegeben');
    expect(res.content[0].text).not.toContain('privat');
    expect(res.content[0].text).not.toContain('inaktiv');
    expect(res.content[0].text).not.toContain('projekt');
    // The share link is the access token — it never leaves the server.
    expect(res.content[0].text).not.toContain('/s/');
  });

  it('points to the setting when nothing is switched on', async () => {
    mocks.getShareLinks.mockResolvedValue([link('privat', false)]);
    mocks.listRoots.mockResolvedValue([root('privat')]);
    const res = await setup().h({ action: 'list_connections' });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Über MCP abrufbar');
  });

  it('refuses a connection that is not switched on, even by id', async () => {
    mocks.getShareLinks.mockResolvedValue([link('freigegeben', true), link('privat', false)]);
    mocks.listRoots.mockResolvedValue([root('freigegeben'), root('privat')]);
    const res = await setup().h({ action: 'list', connectionId: 'privat' });
    expect(res.isError).toBe(true);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('returns the text of a read file as the result', async () => {
    mocks.getShareLinks.mockResolvedValue([link('freigegeben', true)]);
    mocks.listRoots.mockResolvedValue([root('freigegeben')]);
    mocks.read.mockResolvedValue({
      buffer: Buffer.from('x'),
      name: 'Antrag.pdf',
      mimeType: 'application/pdf',
      size: 1,
    });
    mocks.extract.mockResolvedValue('Wir fordern mehr Radwege.');
    const res = await setup().h({ action: 'read', path: 'Anträge/Antrag.pdf' });
    expect(res.isError).toBeUndefined();
    expect(res.content[0].text).toContain('# Antrag.pdf');
    expect(res.content[0].text).toContain('Wir fordern mehr Radwege.');
  });
});
