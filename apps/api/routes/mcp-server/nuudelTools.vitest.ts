import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

const mocks = vi.hoisted(() => ({
  pollsOf: vi.fn(),
  readOwnPollResults: vi.fn(),
}));

vi.mock('../../services/nuudel/polls.js', async (orig) => ({
  ...(await orig<typeof import('../../services/nuudel/polls.js')>()),
  pollsOf: mocks.pollsOf,
  readOwnPollResults: mocks.readOwnPollResults,
}));

// Sidesteps a heavy import chain (personalDataTools -> canvasRepository) irrelevant here.
vi.mock('../../services/canvas/canvasRepository.js', () => ({}));

import { registerNuudelTools } from './nuudelTools.js';

type Handler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
}>;

type Registered = { config: { annotations?: Record<string, unknown> }; h: Handler };

function setup(): Registered {
  const tools = new Map<string, Registered>();
  const server = {
    registerTool: (name: string, config: Registered['config'], h: Handler) =>
      tools.set(name, { config, h }),
  } as unknown as McpServer;
  registerNuudelTools(server, { userId: 'u1', userLocale: 'de-DE' });
  return tools.get('nuudel_umfrage_lesen')!;
}

const poll = {
  id: 'p1',
  kind: 'classic' as const,
  title: 'Sommerfest Motto',
  pollUrl: 'https://nuudel.digitalcourage.de/abc123',
  adminUrl: 'https://nuudel.digitalcourage.de/abc123/admin/secret',
  createdAt: new Date('2026-12-01T10:00:00Z'),
};

beforeEach(() => vi.clearAllMocks());

describe('nuudel MCP tool', () => {
  it('is read-only and maps own polls without the admin link', async () => {
    mocks.pollsOf.mockResolvedValue([poll]);
    mocks.readOwnPollResults.mockResolvedValue({
      options: [{ label: 'Grün', yes: 2, maybe: 0, no: 0 }],
      participants: [{ name: 'Anna', answers: ['yes'] }],
    });
    const tool = setup();
    expect(tool.config.annotations?.readOnlyHint).toBe(true);
    const res = await tool.h({});
    expect(res.content[0].text).toContain('Sommerfest Motto');
    expect(res.content[0].text).toContain('abc123');
    expect(res.content[0].text).not.toContain('secret');
  });

  it('answers not found for a foreign poll link', async () => {
    mocks.pollsOf.mockResolvedValue([poll]);
    const res = await setup().h({ umfrage: 'https://nuudel.digitalcourage.de/zzzzzzzz' });
    expect(res.content[0].text).toContain('keine Umfrage, die der Grünerator');
    expect(mocks.readOwnPollResults).not.toHaveBeenCalled();
  });

  it('gives a hint when the person has no polls yet', async () => {
    mocks.pollsOf.mockResolvedValue([]);
    const res = await setup().h({});
    expect(res.content[0].text).toContain('noch keine nuudel-Umfrage');
  });
});
