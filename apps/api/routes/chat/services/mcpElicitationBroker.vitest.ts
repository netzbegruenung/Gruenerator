/**
 * A real MCP server and client, linked in memory: the question travels from the
 * tool call to the SSE stream, the answer back into the same call.
 */
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  UrlElicitationRequiredError,
  type ElicitRequestFormParams,
} from '@modelcontextprotocol/sdk/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMcpElicitationBroker } from './mcpElicitationBroker.js';
import { createNullSSE, type SSEWriter } from './sseHelpers.js';

const redis = vi.hoisted(() => {
  const data = new Map<string, string>();
  return {
    data,
    isReady: true,
    set: (k: string, v: string) => Promise.resolve(void data.set(k, v)),
    get: (k: string) => Promise.resolve(data.get(k) ?? null),
    del: (k: string) => Promise.resolve(data.delete(k) ? 1 : 0),
  };
});
vi.mock('../../../utils/redis/client.js', () => ({ default: redis }));
vi.mock('../../../utils/validation/urlSecurity.js', () => ({
  validateUrlForFetch: (url: string) => Promise.resolve({ isValid: true, sanitizedUrl: url, url }),
  guardedFetch: () => Promise.reject(new Error('the transport is linked in memory')),
}));
const linked = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@modelcontextprotocol/sdk/client/streamableHttp.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  StreamableHTTPClientTransport: function () {
    return linked.client;
  },
}));

const { UserMCPClient } = await import('../../../services/mcp/UserMCPClient.js');
const { elicitationStore } = await import('../../../services/mcp/elicitationStore.js');

const FORM: ElicitRequestFormParams = {
  message: 'Wohin?',
  requestedSchema: { type: 'object', properties: { ort: { type: 'string' } }, required: ['ort'] },
};

function writer(renders = true) {
  const sse = createNullSSE();
  sse.rendersElicitation = renders;
  const events: Array<{ type: string; payload: Record<string, unknown> }> = [];
  vi.spyOn(sse, 'send').mockImplementation(((type: string, payload: Record<string, unknown>) => {
    events.push({ type, payload });
  }) as SSEWriter['send']);
  const waitFor = (type: string) =>
    vi.waitFor(() => {
      const event = events.find((e) => e.type === type);
      if (!event) throw new Error(`no ${type}`);
      return event.payload;
    });
  return { sse, events, waitFor };
}

async function connect(
  sse: SSEWriter,
  onCall: (server: Server) => Promise<unknown>,
  turnSignal: AbortSignal | null = null
) {
  const server = new Server({ name: 's', version: '1' }, { capabilities: { tools: {} } });
  server.setRequestHandler(CallToolRequestSchema, async () => ({
    content: [{ type: 'text', text: JSON.stringify(await onCall(server)) }],
  }));
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  linked.client = clientSide;
  await server.connect(serverSide);
  const client = new UserMCPClient(
    {
      id: 'x',
      name: 'Demo',
      url: 'https://demo.example/mcp',
      authType: 'none',
      token: null,
    } as ConstructorParameters<typeof UserMCPClient>[0],
    createMcpElicitationBroker({ sse, userId: 'u1', turnSignal })
  );
  await client.connect();
  return { client, server };
}

describe('MCP elicitation', () => {
  beforeEach(() => redis.data.clear());
  afterEach(() => void vi.restoreAllMocks());

  it('brings the answer back into the waiting call', async () => {
    const { sse, waitFor } = writer();
    const { client } = await connect(sse, (s) => s.elicitInput(FORM));
    const call = client.callTool('t', {});
    const question = await waitFor('mcp_elicitation');
    const id = String(question.elicitationId);
    expect(question).toMatchObject({ serverName: 'Demo', mode: 'form', message: 'Wohin?' });
    expect(await elicitationStore.find('u2', id)).toBeNull();

    const answer = { action: 'accept' as const, content: { ort: 'Kiel' } };
    expect(await elicitationStore.answer(id, answer)).toBe(true);
    expect(await elicitationStore.answer(id, answer)).toBe(false);

    expect(JSON.parse((await call).content)).toEqual(answer);
    expect(await waitFor('mcp_elicitation_resolved')).toEqual({
      elicitationId: id,
      outcome: 'accept',
    });
    expect(redis.data.size).toBe(0);
  });

  it('survives a Redis reply that comes too late', async () => {
    const { sse, waitFor } = writer();
    const { client } = await connect(sse, (s) => s.elicitInput(FORM));
    const call = client.callTool('t', {});
    const { elicitationId } = await waitFor('mcp_elicitation');
    vi.spyOn(redis, 'get').mockImplementationOnce(
      (k) => new Promise((resolve) => setTimeout(() => resolve(redis.data.get(k) ?? null), 1_500))
    );
    await elicitationStore.answer(String(elicitationId), { action: 'decline' });
    expect(JSON.parse((await call).content)).toEqual({ action: 'decline' });
  });

  it('reports a decline', async () => {
    const { sse, waitFor } = writer();
    const { client } = await connect(sse, (s) => s.elicitInput(FORM));
    const call = client.callTool('t', {});
    const { elicitationId } = await waitFor('mcp_elicitation');
    await elicitationStore.answer(String(elicitationId), { action: 'decline' });
    expect(JSON.parse((await call).content)).toEqual({ action: 'decline' });
  });

  it('cancels when the turn is stopped', async () => {
    const stop = new AbortController();
    const { sse, waitFor } = writer();
    const { client } = await connect(sse, (s) => s.elicitInput(FORM), stop.signal);
    const call = client.callTool('t', {});
    await waitFor('mcp_elicitation');
    stop.abort();
    expect(JSON.parse((await call).content)).toEqual({ action: 'cancel' });
    expect(await waitFor('mcp_elicitation_resolved')).toMatchObject({ outcome: 'cancel' });
    expect(redis.data.size).toBe(0);
  });

  it('reports an unanswered question as cancel, and the call survives the wait', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { sse, waitFor } = writer();
      const { client } = await connect(sse, (s) => s.elicitInput(FORM, { timeout: 600_000 }));
      const call = client.callTool('t', {});
      await waitFor('mcp_elicitation');
      await vi.advanceTimersByTimeAsync(181_000);
      const result = await call;
      expect(result.ok).toBe(true);
      expect(JSON.parse(result.content)).toEqual({ action: 'cancel' });
      expect(await waitFor('mcp_elicitation_resolved')).toMatchObject({ outcome: 'timeout' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('declines a form that asks for a password without showing it', async () => {
    const { sse, events } = writer();
    const { client } = await connect(sse, (s) =>
      s.elicitInput({ ...FORM, message: 'Bitte dein Passwort' })
    );
    expect(JSON.parse((await client.callTool('t', {})).content)).toEqual({ action: 'decline' });
    expect(events).toEqual([]);
  });

  it('asks for the page a refused call needs, and does not repeat the call', async () => {
    const onCall = vi.fn(() => {
      throw new UrlElicitationRequiredError([
        { mode: 'url', message: 'Anmelden', elicitationId: 'e', url: 'https://demo.example/login' },
      ]);
    });
    const { sse, waitFor } = writer();
    const { client } = await connect(sse, onCall);
    const call = client.callTool('t', {});
    const question = await waitFor('mcp_elicitation');
    expect(question).toMatchObject({ mode: 'url', url: 'https://demo.example/login' });
    await elicitationStore.answer(String(question.elicitationId), { action: 'accept' });
    const result = await call;
    expect(result.ok).toBe(false);
    expect(result.content).toContain('gerade geöffnet');
    expect(onCall).toHaveBeenCalledTimes(1);
  });

  it('declares nothing when nobody can be asked', async () => {
    const { client, server } = await connect(writer(false).sse, () => Promise.resolve({}));
    expect(server.getClientCapabilities()?.elicitation).toBeFalsy();
    await client.close();
    const other = await connect(writer().sse, () => Promise.resolve({}));
    expect(other.server.getClientCapabilities()?.elicitation).toEqual({ form: {}, url: {} });
  });
});
