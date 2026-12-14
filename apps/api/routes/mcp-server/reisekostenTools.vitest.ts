import { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/server';

const mocks = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), getAbrechnung: vi.fn() }));

vi.mock('../chat/agents/reisekostenTools.js', () => ({
  makeReisekostenLesenTool: () => ({
    description: 'lesen',
    inputSchema: z.object({ abrechnung: z.string().optional() }),
    execute: mocks.read,
  }),
  makeReisekostenTool: (ctx: { state: Record<string, unknown> }) => ({
    description: 'Bekannte Veranstaltungen: …',
    inputSchema: z.object({
      abrechnung: z.string().optional(),
      pdfErstellen: z.boolean().optional(),
      format: z.enum(['excel', 'pdf']).optional(),
    }),
    execute: (args: unknown, options: unknown) => mocks.write(args, options, ctx),
  }),
}));

vi.mock('../../services/reisekosten/abrechnungService.js', () => ({
  getAbrechnung: mocks.getAbrechnung,
}));

// Sidesteps a heavy import chain (personalDataTools -> canvasRepository) irrelevant here.
vi.mock('../../services/canvas/canvasRepository.js', () => ({}));

import { registerReisekostenTools } from './reisekostenTools.js';

type Handler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
}>;
type Registered = {
  config: { annotations?: Record<string, unknown>; inputSchema: Record<string, unknown> };
  h: Handler;
};

function setup(write: boolean): Map<string, Registered> {
  const tools = new Map<string, Registered>();
  const server = {
    registerTool: (name: string, config: Registered['config'], h: Handler) =>
      tools.set(name, { config, h }),
  } as unknown as McpServer;
  registerReisekostenTools(server, { userId: 'u1', userLocale: 'de-DE', write });
  return tools;
}

beforeEach(() => vi.clearAllMocks());

describe('reisekosten MCP tools', () => {
  it('registers the write tool only with write access', () => {
    expect([...setup(false).keys()]).toEqual(['reisekosten']);
    expect([...setup(true).keys()]).toEqual(['reisekosten', 'reisekosten_write']);
  });

  it('reads read-only and returns absolute links', async () => {
    mocks.read.mockResolvedValue({
      ok: true,
      abrechnungen: [{ slug: 'a-1', link: '/reisekosten/a-1' }],
    });
    const tool = setup(false).get('reisekosten')!;
    expect(tool.config.annotations?.readOnlyHint).toBe(true);
    const res = await tool.h({});
    expect(res.content[0].text).toMatch(/"link": "https?:\/\/.+\/reisekosten\/a-1"/);
  });

  it('asks for confirmation before changing a submitted claim', async () => {
    mocks.getAbrechnung.mockResolvedValue({ status: 'eingereicht', titel: 'BDK' });
    const tool = setup(true).get('reisekosten_write')!;
    const res = await tool.h({ abrechnung: 'bdk-abc123', pdfErstellen: true, format: 'pdf' });
    expect(res.content[0].text).toContain('Bestätigung erforderlich');
    expect(mocks.write).not.toHaveBeenCalled();

    mocks.write.mockResolvedValue({ ok: true });
    await tool.h({ abrechnung: 'bdk-abc123', confirm: true });
    expect(mocks.write).toHaveBeenCalledWith(
      { abrechnung: 'bdk-abc123' },
      expect.anything(),
      expect.anything()
    );
  });

  it('does not ask for a draft or a new claim', async () => {
    mocks.getAbrechnung.mockResolvedValue({ status: 'entwurf', titel: 'BDK' });
    mocks.write.mockResolvedValue({ ok: true });
    const tool = setup(true).get('reisekosten_write')!;
    await tool.h({ abrechnung: 'bdk-abc123' });
    await tool.h({});
    expect(mocks.write).toHaveBeenCalledTimes(2);
  });

  it('hands out the file as an absolute download link plus the claim link', async () => {
    mocks.write.mockImplementation(
      (_a: unknown, _o: unknown, ctx: { state: Record<string, unknown> }) => {
        ctx.state.computedResult = {
          fileAssets: [{ name: 'x.xlsx', url: '/api/chat-service/compute-assets/abc.xlsx' }],
        };
        return Promise.resolve({
          ok: true,
          fileName: 'reisekosten-2026-12-06.xlsx',
          abrechnung: { slug: 'bdk-abc123', link: '/reisekosten/bdk-abc123', neu: true },
          note: 'steht bereits zum Download bereit … KEINEN Link ausgeben',
        });
      }
    );
    const res = await setup(true)
      .get('reisekosten_write')!
      .h({ pdfErstellen: true, format: 'excel' });
    const text = res.content[0].text;
    expect(text).toMatch(/https?:\/\/.+\/reisekosten\/bdk-abc123/);
    expect(text).toMatch(/https?:\/\/.+\/api\/chat-service\/compute-assets\/abc\.xlsx/);
    expect(text).not.toContain('KEINEN Link');
  });

  it('shows the client the numbers and open questions, not only the note', async () => {
    mocks.write.mockResolvedValue({
      ok: true,
      aufstellung: { gesamt: 622.73, auszahlung: 622.73 },
      rueckfragen: ['Wann bist du zurückgekehrt?'],
      note: 'Frag alles gebündelt ab.',
    });
    const tool = setup(true).get('reisekosten_write')!;
    const text = (await tool.h({ pdfErstellen: false })).content[0].text;
    expect(text).toContain('622.73');
    expect(text).toContain('Wann bist du zurückgekehrt?');

    mocks.write.mockResolvedValue({
      error: 'Die Datei wurde NICHT erstellt – die Abrechnung ist noch unvollständig.',
      fehler: ['Reisebeginn fehlt.'],
    });
    const unvollstaendig = await tool.h({ pdfErstellen: true, format: 'pdf' });
    expect(unvollstaendig.isError).toBeFalsy();
    expect(unvollstaendig.content[0].text).toContain('Reisebeginn fehlt.');
  });

  it('passes the chat tool error through', async () => {
    mocks.write.mockResolvedValue({ error: 'Keine gespeicherte Abrechnung „x".' });
    const res = await setup(true).get('reisekosten_write')!.h({ abrechnung: 'x' });
    expect(res.isError).toBe(true);
  });
});
