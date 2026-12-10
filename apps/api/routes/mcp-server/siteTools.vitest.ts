import { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/server';

const mocks = vi.hoisted(() => ({
  entitled: vi.fn(),
  read: vi.fn(),
  publish: vi.fn(),
}));

const loose = () => z.object({}).passthrough();

vi.mock('../chat/agents/siteTools.js', () => ({
  makeSitesReadTool: () => ({ inputSchema: loose(), execute: mocks.read }),
  makeSiteCreateTool: () => ({ inputSchema: loose(), execute: vi.fn() }),
  makeSiteEditTool: () => ({ inputSchema: loose(), execute: vi.fn() }),
  makeSitePublishTool: () => ({ inputSchema: loose(), execute: mocks.publish }),
}));
vi.mock('../../services/user/sitesEntitlement.js', () => ({ isUserSitesEntitled: mocks.entitled }));
vi.mock('../../services/canvas/canvasRepository.js', () => ({}));

import { registerSiteTools } from './siteTools.js';

type Handler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
}>;
type Registered = { config: { annotations?: Record<string, unknown> }; h: Handler };

function setup(write: boolean): Map<string, Registered> {
  const tools = new Map<string, Registered>();
  const server = {
    registerTool: (name: string, config: Registered['config'], h: Handler) =>
      tools.set(name, { config, h }),
  } as unknown as McpServer;
  registerSiteTools(server, { userId: 'u1', userLocale: 'de-DE', write });
  return tools;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.entitled.mockResolvedValue(true);
});

describe('sites MCP tools', () => {
  it('registers only the read tool without content:write, marked read-only', () => {
    const tools = setup(false);
    expect([...tools.keys()]).toEqual(['sites_lesen']);
    expect(tools.get('sites_lesen')!.config.annotations?.readOnlyHint).toBe(true);
    expect([...setup(true).keys()]).toEqual([
      'sites_lesen',
      'site_anlegen',
      'site_bearbeiten',
      'site_veroeffentlichen',
    ]);
  });

  it('refuses without the Sites unlock, before the chat tool runs', async () => {
    mocks.entitled.mockResolvedValue(false);
    const out = await setup(false).get('sites_lesen')!.h({});
    expect(out.content[0]!.text).toContain('nicht freigeschaltet');
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it('returns the editor link absolute', async () => {
    mocks.read.mockResolvedValue({ sites: [{ editor_link: '/sites/anna' }] });
    const out = await setup(false).get('sites_lesen')!.h({});
    expect(out.content.map((c) => c.text).join('\n')).toMatch(/https?:\/\/[^"\s]+\/sites\/anna/);
  });

  it('keeps the hint and the failing paths in the error text', async () => {
    mocks.read.mockResolvedValue({
      error: 'invalid',
      note: 'Nichts ist gespeichert.',
      issues: [{ path: 'ops.0.image', message: 'Bild nicht erlaubt' }],
    });
    const out = await setup(false).get('sites_lesen')!.h({});
    expect(out.isError).toBe(true);
    expect(out.content[0]!.text).toBe(
      'invalid\nNichts ist gespeichert.\n- ops.0.image: Bild nicht erlaubt'
    );
  });

  it('publishes only with confirm=true', async () => {
    const tool = setup(true).get('site_veroeffentlichen')!;
    const asked = await tool.h({ site: 'anna', veroeffentlichen: true });
    expect(asked.content[0]!.text).toContain('confirm=true');
    expect(mocks.publish).not.toHaveBeenCalled();
    mocks.publish.mockResolvedValue({ ok: true });
    await tool.h({ site: 'anna', veroeffentlichen: true, confirm: true });
    expect(mocks.publish).toHaveBeenCalledWith(
      { site: 'anna', veroeffentlichen: true },
      expect.anything()
    );
  });
});
