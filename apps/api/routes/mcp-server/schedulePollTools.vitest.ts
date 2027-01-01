import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/server';

const runs = vi.hoisted(() => vi.fn(async (_name: string, _args: unknown) => ({ ok: true })));
vi.mock('../chat/agents/schedulePollTools.js', async () => {
  const { tool } = await import('ai');
  const { z } = await import('zod');
  const fake = (name: string) =>
    tool({
      description: `${name}. Die Oberfläche fragt die Person vorher selbst; frag nicht zusätzlich.`,
      inputSchema: z.object({ umfrage: z.string() }),
      execute: (args) => runs(name, args),
    });
  return {
    CARD_NOTE: 'Karte',
    makeSchedulePollTools: () =>
      Object.fromEntries(
        [
          'terminumfragen_lesen',
          'terminumfrage_anlegen',
          'terminumfrage_antworten',
          'terminumfrage_teilen',
          'terminumfrage_festlegen',
          'terminumfrage_loeschen',
        ].map((name) => [name, fake(name)])
      ),
  };
});

const { registerSchedulePollTools } = await import('./schedulePollTools.js');

type Handler = (args: Record<string, unknown>) => Promise<{ content: { text: string }[] }>;
const tools = new Map<string, { config: { description: string }; run: Handler }>();

beforeEach(() => {
  vi.clearAllMocks();
  tools.clear();
  registerSchedulePollTools(
    {
      registerTool: (name: string, config: { description: string }, run: Handler) =>
        tools.set(name, { config, run }),
    } as unknown as McpServer,
    { userId: 'u1', userLocale: 'de-DE', read: true, write: true, share: true }
  );
});

describe('Terminumfragen over MCP', () => {
  it.each([
    'terminumfrage_antworten',
    'terminumfrage_teilen',
    'terminumfrage_festlegen',
    'terminumfrage_loeschen',
  ])('%s does nothing without confirm=true', async (name) => {
    const { config, run } = tools.get(name)!;
    expect(config.description).toContain('confirm=true');
    expect(config.description).not.toContain('Die Oberfläche fragt');

    const asked = await run({ umfrage: 'Vorstand', confirm: false });
    expect(asked.content[0].text).toContain('confirm=true');
    expect(runs).not.toHaveBeenCalled();

    await run({ umfrage: 'Vorstand', confirm: true });
    expect(runs).toHaveBeenCalledWith(name, { umfrage: 'Vorstand' });
  });

  it('creates right away', async () => {
    await tools.get('terminumfrage_anlegen')!.run({ umfrage: 'Vorstand' });
    expect(runs).toHaveBeenCalledTimes(1);
  });
});
