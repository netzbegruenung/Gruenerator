import { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

const mocks = vi.hoisted(() => ({
  pollsOf: vi.fn(),
  readOwnPollResults: vi.fn(),
  create: vi.fn(),
  edit: vi.fn(),
  del: vi.fn(),
}));

// Write tools: the chat tools are faked at their execute; the wrapper is under test.
const loose = () => z.object({}).passthrough();

vi.mock('../chat/agents/nuudelTools.js', async (orig) => {
  const real = await orig<typeof import('../chat/agents/nuudelTools.js')>();
  return {
    ...real,
    nuudelConfigured: () => true,
    // The real schema, so its refinements (past dates) are exercised.
    makeNuudelCreateTool: () => ({ inputSchema: real.createInputSchema(), execute: mocks.create }),
    makeNuudelEditTool: () => ({ inputSchema: loose(), execute: mocks.edit }),
    makeNuudelDeleteTool: () => ({ inputSchema: loose(), execute: mocks.del }),
  };
});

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

function setupAll(write: boolean): Map<string, Registered> {
  const tools = new Map<string, Registered>();
  const server = {
    registerTool: (name: string, config: Registered['config'], h: Handler) =>
      tools.set(name, { config, h }),
  } as unknown as McpServer;
  registerNuudelTools(server, { userId: 'u1', userLocale: 'de-DE', write });
  return tools;
}

function setup(): Registered {
  return setupAll(false).get('nuudel_umfrage_lesen')!;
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

const ADMIN = 'https://nuudel.digitalcourage.de/abc123/admin/secret';
const createArgs = {
  art: 'termin',
  titel: 'Sommerfest',
  termine: [{ tag: '2027-06-01', uhrzeiten: ['18:00'] }],
};

describe('nuudel MCP write tools', () => {
  it('are absent without content:write', () => {
    const tools = setupAll(false);
    expect([...tools.keys()]).toEqual(['nuudel_umfrage_lesen']);
  });

  it('are registered with content:write, delete is destructive', () => {
    const tools = setupAll(true);
    expect(tools.has('nuudel_umfrage_anlegen')).toBe(true);
    expect(tools.has('nuudel_umfrage_bearbeiten')).toBe(true);
    expect(tools.get('nuudel_umfrage_loeschen')!.config.annotations?.destructiveHint).toBe(true);
    expect(tools.get('nuudel_umfrage_lesen')!.config.annotations?.readOnlyHint).toBe(true);
  });

  it('call nothing without confirm', async () => {
    const tools = setupAll(true);
    const created = await tools.get('nuudel_umfrage_anlegen')!.h(createArgs);
    expect(created.content[0].text).toContain('Bestätigung erforderlich');
    expect(created.content[0].text).toContain('Sommerfest');
    expect(created.content[0].text).toContain('2027-06-01');
    expect(created.content[0].text).toContain('E-Mail');
    await tools.get('nuudel_umfrage_bearbeiten')!.h({ umfrage: 'x', stimmen_verwerfen: true });
    const del = await tools.get('nuudel_umfrage_loeschen')!.h({ umfrage: 'x', confirm: false });
    expect(del.content[0].text).toContain('Bestätigung erforderlich');
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.edit).not.toHaveBeenCalled();
    expect(mocks.del).not.toHaveBeenCalled();
  });

  it('create with confirm calls the service and hides the admin link everywhere', async () => {
    mocks.create.mockResolvedValue({
      ok: true,
      titel: 'Sommerfest',
      teilnahme_link: 'https://nuudel.digitalcourage.de/abc123',
      admin_link: ADMIN,
      nested: { admin_link: ADMIN },
      note: `Angelegt. Teilnahme-Link: https://nuudel.digitalcourage.de/abc123. Admin-Link: ${ADMIN}. Fertig.`,
    });
    const res = await setupAll(true)
      .get('nuudel_umfrage_anlegen')!
      .h({
        ...createArgs,
        confirm: true,
      });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty('confirm');
    expect(res.content[0].text).toContain('abc123');
    expect(res.content[0].text).not.toContain('secret');
    expect(res.content[0].text).not.toContain('admin_link');
  });

  it('edit with confirm hides the admin link and passes errors through', async () => {
    mocks.edit.mockResolvedValueOnce({ ok: true, admin_link: ADMIN, note: 'Geändert.' });
    const tool = setupAll(true).get('nuudel_umfrage_bearbeiten')!;
    const ok = await tool.h({ umfrage: 'x', titel: 'Neu', confirm: true });
    expect(ok.content[0].text).not.toContain('secret');
    mocks.edit.mockResolvedValueOnce({ error: 'nuudel ist gerade nicht erreichbar.' });
    const err = await tool.h({ umfrage: 'x', titel: 'Neu', confirm: true });
    expect(err.isError).toBe(true);
    expect(err.content[0].text).toContain('nicht erreichbar');
  });

  it('hides the admin link inside an error text that carries no admin_link key', async () => {
    // formStepText names poll.adminUrl in the error itself (review on #6464).
    mocks.edit.mockResolvedValueOnce({
      error:
        'nuudel hat beim Bearbeiten anders geantwortet als erwartet (title). Die Person soll über den Admin-Link prüfen, was angekommen ist: https://nuudel.digitalcourage.de/abcdefghijklmnopqrstuvwx/admin',
    });
    const tool = setupAll(true).get('nuudel_umfrage_bearbeiten')!;
    const err = await tool.h({ umfrage: 'x', titel: 'Neu', confirm: true });
    expect(err.content[0].text).not.toContain('abcdefghijklmnopqrstuvwx');
    expect(err.content[0].text).toContain('anders geantwortet');
  });

  it('rejects a date in the past before asking for confirmation', async () => {
    const res = await setupAll(true)
      .get('nuudel_umfrage_anlegen')!
      .h({ ...createArgs, termine: [{ tag: '2020-01-01' }], confirm: true });
    expect(res.content[0].text).toContain('Vergangenheit');
    expect(res.content[0].text).not.toContain('Bestätigung erforderlich');
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('delete with confirm calls the service', async () => {
    mocks.del.mockResolvedValue({ ok: true, titel: 'T', note: 'Gelöscht.' });
    const res = await setupAll(true).get('nuudel_umfrage_loeschen')!.h({
      umfrage: 'x',
      confirm: true,
    });
    expect(mocks.del).toHaveBeenCalledTimes(1);
    expect(res.content[0].text).toBe('Gelöscht.');
  });
});
