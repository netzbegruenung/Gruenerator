import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/server';

const mocks = vi.hoisted(() => ({
  getShareLinks: vi.fn(),
  listRoots: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  extract: vi.fn(),
  createFolder: vi.fn(),
  reorganize: vi.fn(),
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
    nextcloudShareWriter: { createFolder: mocks.createFolder, reorganize: mocks.reorganize },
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

import {
  buildWolkeMethodDocument,
  registerWolkeTools,
  WOLKE_MCP_TOOL,
  WOLKE_MCP_WRITE_TOOL,
} from './wolkeTools.js';

type Handler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
}>;
type Registered = {
  config: { annotations?: Record<string, unknown>; inputSchema: Record<string, unknown> };
  h: Handler;
};

function register(write: boolean): Map<string, Registered> {
  const tools = new Map<string, Registered>();
  const server = {
    registerTool: (name: string, config: Registered['config'], h: Handler) =>
      tools.set(name, { config, h }),
  } as unknown as McpServer;
  registerWolkeTools(server, { userId: 'u1', userLocale: 'de-DE', write });
  return tools;
}

function setup(): Registered {
  return register(false).get(WOLKE_MCP_TOOL)!;
}

const link = (id: string, mcp_enabled: boolean, is_active = true, write_enabled = false) => ({
  id,
  share_link: `https://wolke.netzbegruenung.de/s/${id}`,
  label: id,
  base_url: null,
  share_token: id,
  password: null,
  is_active,
  mcp_enabled,
  write_enabled,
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
    expect(action.options).toEqual(['list_connections', 'list', 'tree', 'find', 'search', 'read']);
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

describe('wolke_dateien_write MCP tool', () => {
  it('exists only with the write scope', () => {
    expect(register(false).has(WOLKE_MCP_WRITE_TOOL)).toBe(false);
    expect(register(true).has(WOLKE_MCP_WRITE_TOOL)).toBe(true);
  });

  it('sees only connections with MCP and writing switched on', async () => {
    mocks.getShareLinks.mockResolvedValue([
      link('nur-mcp', true),
      link('beides', true, true, true),
    ]);
    mocks.listRoots.mockResolvedValue([
      { ...root('nur-mcp'), writable: false },
      { ...root('beides'), writable: true },
    ]);
    mocks.createFolder.mockResolvedValue({ path: 'Presse', created: true });
    const tool = register(true).get(WOLKE_MCP_WRITE_TOOL)!;
    const refused = await tool.h({ action: 'create_folder', connectionId: 'nur-mcp', path: 'X' });
    expect(refused.isError).toBe(true);
    const ok = await tool.h({ action: 'create_folder', path: 'Presse' });
    expect(ok.isError).toBeUndefined();
    expect(mocks.createFolder.mock.calls[0][0].connectionId).toBe('beides');
  });

  it('names both switches when nothing may be written', async () => {
    mocks.getShareLinks.mockResolvedValue([link('nur-mcp', true)]);
    mocks.listRoots.mockResolvedValue([root('nur-mcp')]);
    const res = await register(true).get(WOLKE_MCP_WRITE_TOOL)!.h({
      action: 'create_folder',
      path: 'X',
    });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('ablegen und umsortieren');
  });

  it('asks before moving and moves after confirm=true', async () => {
    mocks.getShareLinks.mockResolvedValue([link('beides', true, true, true)]);
    mocks.listRoots.mockResolvedValue([{ ...root('beides'), writable: true }]);
    mocks.reorganize.mockResolvedValue({ done: ['Verschieben: a → b/a'], skipped: 0 });
    const tool = register(true).get(WOLKE_MCP_WRITE_TOOL)!;
    const ask = await tool.h({ action: 'move', path: 'a', targetPath: 'b/a' });
    expect(ask.content[0].text).toContain('confirm=true');
    expect(mocks.reorganize).not.toHaveBeenCalled();
    await tool.h({ action: 'move', path: 'a', targetPath: 'b/a', confirm: true });
    expect(mocks.reorganize).toHaveBeenCalledTimes(1);
  });
});

describe('gruenerator://wolke', () => {
  it('maps the chat tool and the confirm card to their MCP counterparts', () => {
    const doc = buildWolkeMethodDocument();
    expect(doc).toContain(WOLKE_MCP_WRITE_TOOL);
    expect(doc).toContain('confirm=true');
    expect(doc.length).toBeGreaterThan(200);
  });
});
