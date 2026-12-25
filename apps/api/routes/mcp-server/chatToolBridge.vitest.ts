import { tool } from 'ai';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import {
  absolutizeUrl,
  formatToolResult,
  makeMcpPersonalCtx,
  registerAiTool,
} from './chatToolBridge.js';

import type { McpServer } from '@modelcontextprotocol/server';

// --- helpers -----------------------------------------------------------------

interface RegisteredTool {
  name: string;
  config: {
    title?: string;
    description: string;
    inputSchema: z.ZodRawShape;
    annotations?: Record<string, unknown>;
  };
  handler: (args: Record<string, unknown>) => Promise<{
    content: Array<{ type: 'text'; text: string }>;
    isError?: boolean;
  }>;
}

function fakeServer(): { server: McpServer; tools: Map<string, RegisteredTool> } {
  const tools = new Map<string, RegisteredTool>();
  const server = {
    registerTool: (
      name: string,
      config: RegisteredTool['config'],
      handler: RegisteredTool['handler']
    ) => {
      tools.set(name, { name, config, handler });
    },
  } as unknown as McpServer;
  return { server, tools };
}

const sampleTool = () =>
  tool({
    description: 'chat description',
    inputSchema: z.object({
      action: z.enum(['list', 'get', 'delete']),
      id: z.string().optional(),
    }),
    execute: vi.fn(async ({ action }: { action: string }) => ({ ok: true, note: `ran ${action}` })),
  });

// --- makeMcpPersonalCtx ------------------------------------------------------

describe('makeMcpPersonalCtx', () => {
  it('carries the userId and no threadId (SSE-confirm branches must fail safe)', () => {
    const ctx = makeMcpPersonalCtx('user-1', 'de-AT');
    expect(ctx.state.agentConfig?.userId).toBe('user-1');
    expect(ctx.state.userLocale).toBe('de-AT');
    expect(ctx.threadId).toBeNull();
    expect(ctx.sourceRegistry.register([])).toBe('');
  });

  it('marks the state as MCP so a two-step action takes confirm=true as consent', () => {
    expect(makeMcpPersonalCtx('user-1', 'de-DE').state.confirmMode).toBe('mcp');
  });
});

// --- formatToolResult --------------------------------------------------------

describe('formatToolResult', () => {
  it('maps {error} to isError text', () => {
    expect(formatToolResult({ error: 'kaputt' })).toEqual({ text: 'kaputt', isError: true });
  });

  it('prefixes needsConfirmation for the two-step confirm protocol', () => {
    const { text, isError } = formatToolResult({ needsConfirmation: true, note: 'Wirklich?' });
    expect(text).toBe('⚠️ Bestätigung erforderlich: Wirklich?');
    expect(isError).toBe(false);
  });

  it('passes ok-notes through', () => {
    expect(formatToolResult({ ok: true, note: 'Erledigt.' })).toEqual({
      text: 'Erledigt.',
      isError: false,
    });
  });

  it('renders result rows as markdown with absolutized URLs', () => {
    const { text } = formatToolResult({
      resultCount: 1,
      results: [{ title: 'Mein Doc', url: '/office/abc', type: 'Dokument', snippet: 'hallo' }],
    });
    expect(text).toContain('**Mein Doc**');
    expect(text).toContain(absolutizeUrl('/office/abc'));
    expect(text).not.toContain('— /office/abc');
  });

  it('keeps id and kind of a row, so read_artifact and edit_artifact can be called over MCP', () => {
    const { text } = formatToolResult({
      results: [
        {
          title: 'Deck',
          url: '/studio/canvas/c1',
          type: 'Präsentation oder Design',
          id: 'c1',
          kind: 'canvas',
        },
      ],
    });
    expect(text).toContain('[kind: canvas, id: c1]');
  });

  it('absolutizes url fields in the JSON fallback', () => {
    const { text } = formatToolResult({ document: { title: 'X', url: '/document/1' } });
    expect(text).toContain(absolutizeUrl('/document/1'));
  });

  it('reports empty result lists as "Keine Treffer."', () => {
    expect(formatToolResult({ resultCount: 0, results: [] }).text).toBe('Keine Treffer.');
  });
});

// --- registerAiTool ----------------------------------------------------------

describe('registerAiTool', () => {
  it('registers with the chat schema shape and delegates execution', async () => {
    const { server, tools } = fakeServer();
    const aiTool = sampleTool();
    registerAiTool(server, 'documents', aiTool, { title: 'T' });

    const reg = tools.get('documents');
    expect(reg).toBeDefined();
    expect(reg!.config.description).toBe('chat description');
    expect(Object.keys(reg!.config.inputSchema)).toContain('action');

    const result = await reg!.handler({ action: 'list' });
    expect(aiTool.execute).toHaveBeenCalledWith(
      { action: 'list' },
      expect.objectContaining({ toolCallId: 'mcp-documents' })
    );
    expect(result.content[0].text).toBe('ran list');
    expect(result.isError).toBeUndefined();
  });

  it('registers the shape under a refined chat schema (find_content)', () => {
    const { server, tools } = fakeServer();
    const refined = tool({
      description: 'refined',
      inputSchema: z
        .object({ action: z.enum(['search', 'recent']), query: z.string().optional() })
        .superRefine(() => {}),
      execute: vi.fn(async () => ({ ok: true })),
    });
    registerAiTool(server, 'find_content', refined, { title: 'T', actions: ['search'] });
    expect(Object.keys(tools.get('find_content')!.config.inputSchema)).toEqual(['action', 'query']);
  });

  it('narrows the action enum to the granted subset', () => {
    const { server, tools } = fakeServer();
    registerAiTool(server, 'documents', sampleTool(), { title: 'T', actions: ['list', 'get'] });

    const actionSchema = tools.get('documents')!.config.inputSchema.action as z.ZodEnum;
    expect(actionSchema.options).toEqual(['list', 'get']);
    expect(actionSchema.safeParse('delete').success).toBe(false);
  });

  it('routes override actions to the MCP-native handler instead of the chat tool', async () => {
    const { server, tools } = fakeServer();
    const aiTool = sampleTool();
    const override = vi.fn(async () => ({ ok: true, note: 'override ran' }));
    registerAiTool(server, 'documents', aiTool, {
      title: 'T',
      overrides: { delete: override },
    });

    const result = await tools.get('documents')!.handler({ action: 'delete', id: 'x' });
    expect(override).toHaveBeenCalledWith({ action: 'delete', id: 'x' });
    expect(aiTool.execute).not.toHaveBeenCalled();
    expect(result.content[0].text).toBe('override ran');
  });

  it('merges extraShape fields into the input schema', () => {
    const { server, tools } = fakeServer();
    registerAiTool(server, 'notebooks', sampleTool(), {
      title: 'T',
      extraShape: { query: z.string().optional() },
    });
    expect(Object.keys(tools.get('notebooks')!.config.inputSchema)).toContain('query');
  });

  it('surfaces chat-tool errors as isError content', async () => {
    const { server, tools } = fakeServer();
    const aiTool = tool({
      description: 'x',
      inputSchema: z.object({ action: z.enum(['list']) }),
      execute: async () => ({ error: 'Kein Zugriff.' }),
    });
    registerAiTool(server, 'media', aiTool, { title: 'T' });

    const result = await tools.get('media')!.handler({ action: 'list' });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Kein Zugriff.');
  });

  it('marks read-only tools via annotations', () => {
    const { server, tools } = fakeServer();
    registerAiTool(server, 'find_content', sampleTool(), { title: 'Finden', readOnly: true });
    expect(tools.get('find_content')!.config.title).toBe('Finden');
    expect(tools.get('find_content')!.config.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
  });

  it('marks write tools destructive unless they only add', () => {
    const { server, tools } = fakeServer();
    registerAiTool(server, 'documents_delete', sampleTool(), { title: 'T', actions: ['delete'] });
    registerAiTool(server, 'recipes_add', sampleTool(), {
      title: 'T',
      actions: ['list'],
      destructive: false,
    });
    expect(tools.get('documents_delete')!.config.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
    expect(tools.get('recipes_add')!.config.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
  });
});
