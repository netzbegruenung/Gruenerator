/**
 * Every request of a user's MCP connection goes through the guarded fetch, with
 * the credential on it — real SDK transports against a fake server.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  requests: [] as { method: string; url: string; auth: string | null }[],
  stream: null as ReadableStreamDefaultController<Uint8Array> | null,
}));

vi.mock('../../utils/validation/urlSecurity.js', () => ({
  validateUrlForFetch: (url: string) => Promise.resolve({ isValid: true, url }),
  guardedFetch: (input: string | URL, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    h.requests.push({
      method,
      url: String(input),
      auth: new Headers(init.headers).get('authorization'),
    });
    const encode = (text: string) => new TextEncoder().encode(text);
    const sse = String(input).endsWith('/sse') || String(input).endsWith('/messages');
    if (method === 'GET') {
      if (!sse) return Promise.resolve(new Response(null, { status: 405 }));
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          h.stream = controller;
          controller.enqueue(encode('event: endpoint\ndata: /messages\n\n'));
        },
      });
      return Promise.resolve(
        new Response(body, { headers: { 'content-type': 'text/event-stream' } })
      );
    }
    const message = JSON.parse(init.body as string) as { id?: number };
    if (message.id === undefined) return Promise.resolve(new Response(null, { status: 202 }));
    const reply = JSON.stringify({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        serverInfo: { name: 'fake', version: '1' },
      },
    });
    if (!sse) {
      return Promise.resolve(
        new Response(reply, { headers: { 'content-type': 'application/json' } })
      );
    }
    h.stream!.enqueue(encode(`event: message\ndata: ${reply}\n\n`));
    return Promise.resolve(new Response(null, { status: 202 }));
  },
}));

const { UserMCPClient } = await import('./UserMCPClient.js');

beforeEach(() => {
  h.requests.length = 0;
});

describe('UserMCPClient network access', () => {
  it.each([
    ['sse', 'https://example.invalid/sse'],
    ['http', 'https://example.invalid/mcp'],
  ])('sends every %s request through the guarded fetch', async (kind, url) => {
    const client = new UserMCPClient({
      id: '1',
      name: 'Test',
      url,
      authType: 'bearer',
      token: 'secret',
    });
    await client.connect();
    expect(client.transportKind).toBe(kind);
    expect(h.requests.some((r) => r.method === 'POST')).toBe(true);
    if (kind === 'sse') expect(h.requests[0]).toMatchObject({ method: 'GET', url });
    for (const request of h.requests) expect(request.auth).toBe('Bearer secret');
    await client.close();
  });
});
