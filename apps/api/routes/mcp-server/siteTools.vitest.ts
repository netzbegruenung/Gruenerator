import { siteCardDesignSchema, siteLinksDesignSchema } from '@gruenerator/contracts';
import { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { McpServer } from '@modelcontextprotocol/server';

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  publish: vi.fn(),
  edit: vi.fn(),
  rebuild: vi.fn(),
  blogPublish: vi.fn(),
  blogDelete: vi.fn(),
  chatbotSet: vi.fn(),
  chatbotRemove: vi.fn(),
  form: vi.fn(),
}));

const loose = () => z.object({}).passthrough();

vi.mock('../chat/agents/siteTools.js', () => ({
  makeSitesReadTool: () => ({ inputSchema: loose(), execute: mocks.read }),
  makeSiteEditTool: () => ({ inputSchema: loose(), execute: mocks.edit }),
  makeSiteRebuildTool: () => ({ inputSchema: loose(), execute: mocks.rebuild }),
  makeSitePublishTool: () => ({ inputSchema: loose(), execute: mocks.publish }),
}));
vi.mock('../chat/agents/siteCreateTool.js', () => ({
  makeSiteCreateTool: () => ({ inputSchema: loose(), execute: vi.fn() }),
}));
vi.mock('../chat/agents/siteFormTool.js', () => ({
  makeSiteFormCreateTool: () => ({ inputSchema: loose(), execute: mocks.form }),
}));
vi.mock('../chat/agents/siteBlogTools.js', () => ({
  makeBlogReadTool: () => ({ inputSchema: loose(), execute: vi.fn() }),
  makeBlogWriteTool: () => ({ inputSchema: loose(), execute: vi.fn() }),
  makeBlogPublishTool: () => ({ inputSchema: loose(), execute: mocks.blogPublish }),
  makeBlogDeleteTool: () => ({ inputSchema: loose(), execute: mocks.blogDelete }),
}));
vi.mock('../chat/agents/siteChatbotTools.js', () => ({
  makeChatbotReadTool: () => ({ inputSchema: loose(), execute: vi.fn() }),
  makeChatbotSetTool: () => ({ inputSchema: loose(), execute: mocks.chatbotSet }),
  makeChatbotRemoveTool: () => ({ inputSchema: loose(), execute: mocks.chatbotRemove }),
}));
vi.mock('../../services/canvas/canvasRepository.js', () => ({}));

import { registerSiteTools } from './siteTools.js';

type Handler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
}>;
type Registered = {
  config: { title?: string; description?: string; annotations?: Record<string, unknown> };
  h: Handler;
};

function setup(write: boolean, chatbots = false): Map<string, Registered> {
  const tools = new Map<string, Registered>();
  const server = {
    registerTool: (name: string, config: Registered['config'], h: Handler) =>
      tools.set(name, { config, h }),
  } as unknown as McpServer;
  registerSiteTools(server, { userId: 'u1', userLocale: 'de-DE', write, chatbots });
  return tools;
}

beforeEach(() => vi.clearAllMocks());

describe('sites MCP tools', () => {
  it('registers only the read tool without content:write, marked read-only', () => {
    const tools = setup(false);
    expect([...tools.keys()]).toEqual(['sites_lesen', 'blog_lesen']);
    expect(tools.get('sites_lesen')!.config.annotations?.readOnlyHint).toBe(true);
    expect(tools.get('blog_lesen')!.config.annotations?.readOnlyHint).toBe(true);
    expect([...setup(true).keys()]).toEqual([
      'sites_lesen',
      'blog_lesen',
      'blog_artikel_schreiben',
      'blog_artikel_veroeffentlichen',
      'blog_artikel_loeschen',
      'site_anlegen',
      'site_form_anlegen',
      'site_bearbeiten',
      'site_veroeffentlichen',
      'site_neu_aufbauen',
    ]);
  });

  it('offers every design of both forms and asks which one', () => {
    const { description } = setup(true).get('site_form_anlegen')!.config;
    // Each with a word on what it is for: over MCP nobody sees a preview.
    for (const design of [...siteLinksDesignSchema.options, ...siteCardDesignSchema.options]) {
      expect(description).toMatch(new RegExp(`\\b${design} \\([^)]+\\)`));
    }
    expect(description).toContain('frag');
  });

  it('marks only publishing as open-world: the site is public afterwards', () => {
    const openWorld = [...setup(true)]
      .filter(([, t]) => t.config.annotations?.openWorldHint === true)
      .map(([name]) => name);
    expect(openWorld).toEqual(['blog_artikel_veroeffentlichen', 'site_veroeffentlichen']);
  });

  it('publishes and deletes an article only with confirm=true', async () => {
    const tools = setup(true);
    for (const [name, mock] of [
      ['blog_artikel_veroeffentlichen', mocks.blogPublish],
      ['blog_artikel_loeschen', mocks.blogDelete],
    ] as const) {
      const asked = await tools.get(name)!.h({ site: 'anna', artikel: 'radweg', rev: 2 });
      expect(asked.content[0]!.text).toContain('confirm=true');
      expect(mock).not.toHaveBeenCalled();
      mock.mockResolvedValue({ ok: true, note: 'erledigt' });
      await tools.get(name)!.h({ site: 'anna', artikel: 'radweg', rev: 2, confirm: true });
      expect(mock).toHaveBeenCalledOnce();
    }
  });

  it('lists the chatbot tools only for people who may use chatbots', () => {
    expect([...setup(true)].some(([name]) => name.startsWith('chatbot_'))).toBe(false);
    expect([...setup(false, true).keys()]).toContain('chatbot_lesen');
    expect([...setup(false, true).keys()]).not.toContain('chatbot_einrichten');
    const names = [...setup(true, true).keys()].filter((name) => name.startsWith('chatbot_'));
    expect(names).toEqual(['chatbot_lesen', 'chatbot_einrichten', 'chatbot_entfernen']);
    expect(setup(true, true).get('chatbot_einrichten')!.config.annotations?.openWorldHint).toBe(
      true
    );
  });

  it('sets up and removes a chatbot only with confirm=true, naming the notebooks', async () => {
    const tools = setup(true, true);
    const asked = await tools.get('chatbot_einrichten')!.h({ site: 'anna', notebooks: ['Kita'] });
    expect(asked.content[0]!.text).toContain('Kita');
    expect(asked.content[0]!.text).toContain('confirm=true');
    expect(mocks.chatbotSet).not.toHaveBeenCalled();
    mocks.chatbotSet.mockResolvedValue({ ok: true, note: 'gespeichert' });
    await tools.get('chatbot_einrichten')!.h({ site: 'anna', notebooks: ['Kita'], confirm: true });
    expect(mocks.chatbotSet).toHaveBeenCalledOnce();

    const removeAsked = await tools.get('chatbot_entfernen')!.h({ site: 'anna' });
    expect(removeAsked.content[0]!.text).toContain('confirm=true');
    expect(mocks.chatbotRemove).not.toHaveBeenCalled();
  });

  it('names the standalone chatbot, its domains and the target in the confirmation', async () => {
    const tools = setup(true, true);
    const create = await tools
      .get('chatbot_einrichten')!
      .h({ name: 'Frag die Kita', einbetten_auf: ['https://beispiel.de'] });
    expect(create.content[0]!.text).toMatch(/eigenständigen Chatbot „Frag die Kita“/);
    expect(create.content[0]!.text).toContain('https://beispiel.de');
    const remove = await tools.get('chatbot_entfernen')!.h({ chatbot: 'Frag die Kita' });
    expect(remove.content[0]!.text).toContain('Chatbot „Frag die Kita“');
    expect(mocks.chatbotSet).not.toHaveBeenCalled();
    expect(mocks.chatbotRemove).not.toHaveBeenCalled();
  });

  it('rebuilds only with confirm=true', async () => {
    const tool = setup(true).get('site_neu_aufbauen')!;
    const asked = await tool.h({ site: 'anna', beschreibung: 'Anna, Musterstadt, Klima' });
    expect(asked.content[0]!.text).toContain('confirm=true');
    expect(mocks.rebuild).not.toHaveBeenCalled();
    mocks.rebuild.mockResolvedValue({ ok: true });
    await tool.h({ site: 'anna', beschreibung: 'Anna, Musterstadt, Klima', confirm: true });
    expect(mocks.rebuild).toHaveBeenCalledOnce();
  });

  it('drops the undo handle, which only the chat UI can press', async () => {
    mocks.edit.mockResolvedValue({ ok: true, undo: { siteId: 's', key: 'k' }, note: 'ok' });
    const out = await setup(true).get('site_bearbeiten')!.h({ site: 'anna', ops: [] });
    const text = out.content.map((c) => c.text).join('\n');
    expect(text).not.toContain('undo');
    expect(text).toContain('ok');
  });

  it('returns the editor link absolute', async () => {
    mocks.read.mockResolvedValue({ sites: [{ editor_link: '/sites/anna' }] });
    const out = await setup(false).get('sites_lesen')!.h({});
    expect(out.content.map((c) => c.text).join('\n')).toMatch(/https?:\/\/[^"\s]+\/sites\/anna/);
  });

  it('makes the link to an article document absolute, also inside a refusal', async () => {
    mocks.read.mockResolvedValue({
      error: 'Bearbeite es direkt: /office/d1',
      dokument: '/office/d1',
    });
    const out = await setup(false).get('sites_lesen')!.h({});
    expect(out.content.map((c) => c.text).join('\n')).toMatch(/https?:\/\/[^"\s]+\/office\/d1/);
  });

  it('creates a link page with an absolute editor link in the answer', async () => {
    mocks.form.mockResolvedValue({
      ok: true,
      editor_link: '/sites/anna',
      note: 'Linkseite angelegt: /sites/anna.',
    });
    const tool = setup(true).get('site_form_anlegen')!;
    expect(tool.config.title).toBe('Linkseite oder Visitenkarte anlegen');
    const out = await tool.h({ form: 'links', adresse: 'anna', name: 'Anna' });
    expect(out.content[0]!.text).toMatch(/angelegt: https?:\/\/[^\s]+\/sites\/anna\./);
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
