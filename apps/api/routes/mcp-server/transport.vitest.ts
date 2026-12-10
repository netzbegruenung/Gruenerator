/**
 * Die Tür des MCP-Servers gegen das echte SDK v2: ein 2025er-Client (ohne
 * Umschlag, zustandslos) und ein 2026-07-28-Client (Umschlag in `_meta`,
 * `server/discover`) müssen beide dieselben Werkzeuge sehen — claude.ai und
 * ChatGPT sprechen noch 2025.
 *
 * Löst die frühere Kanarienvogel-Prüfung `protocol-version.vitest.ts` ab, die an
 * `LATEST_PROTOCOL_VERSION` des v1-Pakets hing und nach dem Wechsel auf
 * `@modelcontextprotocol/server` blind gewesen wäre. Dieser Test fährt dagegen
 * Anfragen durch `routes/mcp-server/index.ts` (Express, geparster Body, Auth,
 * Rate-Limit-Hülle) in den Handler des SDK und zurück.
 */
import { createServer, type Server as HttpServer } from 'node:http';
import { type AddressInfo } from 'node:net';

import { McpServer } from '@modelcontextprotocol/server';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('../../config/env.js', () => ({ env: { DISABLE_RATE_LIMITS: true } }));
vi.mock('../../config/mcpServer.js', () => ({ MCP_RESOURCE_URL: 'https://mcp.example.test/' }));
vi.mock('../../lib/sentry.js', () => ({ Sentry: { captureException: vi.fn() } }));
vi.mock('../../middleware/apiKeyRateLimitMiddleware.js', () => ({
  API_KEY_DEFAULT_RATE_LIMIT: 60,
  consumeApiKeyRateLimit: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock('../../middleware/requireAiConsent.js', () => ({
  hasAiConsent: vi.fn().mockResolvedValue(true),
}));
vi.mock('../../services/user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: async () => ({ locale: 'de-AT' }) }),
}));
vi.mock('./mcpAuth.js', () => ({
  resolveMcpAuth: async (req: { headers: Record<string, string | undefined> }) =>
    req.headers.authorization === 'Bearer ok'
      ? { userId: 'user-1', scopes: new Set(['search']) }
      : null,
}));
vi.mock('./serverFactory.js', () => ({
  buildAuthenticatedMcpServer: ({ userLocale }: { userLocale: string }) => {
    const server = new McpServer(
      { name: 'gruenerator-test', version: '0.0.0' },
      { capabilities: { tools: {} } }
    );
    server.registerTool(
      'echo_locale',
      { inputSchema: z.object({}), outputSchema: z.object({ locale: z.string() }) },
      async () => ({
        content: [{ type: 'text' as const, text: userLocale }],
        structuredContent: { locale: userLocale },
      })
    );
    server.registerTool(
      'bad_output',
      { inputSchema: z.object({}), outputSchema: z.object({ n: z.number() }) },
      async () =>
        ({ content: [{ type: 'text' as const, text: 'ohne structuredContent' }] }) as never
    );
    return server;
  },
}));

const { default: router } = await import('./index.js');

const MODERN_META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'test', version: '0.0.0' },
};

let http: HttpServer;
let base = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/mcp-server', router);
  http = createServer(app);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}/api/mcp-server`;
});

afterAll(() => new Promise<void>((resolve) => http.close(() => resolve())));

/** Antwort als JSON-RPC-Objekt, ob als JSON oder als einzelnes SSE-Ereignis geliefert. */
async function rpc(body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: 'Bearer ok',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  const payload = raw.startsWith('event:')
    ? raw
        .split('\n')
        .find((l) => l.startsWith('data: '))!
        .slice(6)
    : raw;
  return { status: res.status, json: JSON.parse(payload) };
}

const names = (res: { json: { result: { tools: Array<{ name: string }> } } }) =>
  res.json.result.tools.map((t) => t.name);

describe('MCP-Tür: 2025er-Client (zustandslos)', () => {
  it('initialize + tools/list liefert die Werkzeuge ohne Session-ID', async () => {
    const init = await rpc(
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'claude-ai', version: '1' },
        },
      },
      { 'mcp-protocol-version': '2025-11-25' }
    );
    expect(init.status).toBe(200);
    expect(init.json.result.protocolVersion).toBe('2025-11-25');

    const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(names(list)).toEqual(['echo_locale', 'bad_output']);
  });

  it('reicht die Locale aus dem Profil an die Werkzeuge durch', async () => {
    const call = await rpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'echo_locale', arguments: {} },
    });
    expect(call.json.result.structuredContent).toEqual({ locale: 'de-AT' });
  });

  it('GET und DELETE bleiben 405', async () => {
    for (const method of ['GET', 'DELETE']) {
      const res = await fetch(base, { method, headers: { authorization: 'Bearer ok' } });
      expect(res.status).toBe(405);
    }
  });
});

describe('MCP-Tür: 2026-07-28-Client', () => {
  const headers = (method: string, name?: string) => ({
    'mcp-protocol-version': '2026-07-28',
    'mcp-method': method,
    ...(name ? { 'mcp-name': name } : {}),
  });

  it('server/discover nennt 2026-07-28', async () => {
    const res = await rpc(
      { jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: MODERN_META } },
      headers('server/discover')
    );
    expect(res.status).toBe(200);
    expect(res.json.result.supportedVersions).toContain('2026-07-28');
  });

  it('tools/list liefert dieselben Werkzeuge wie für 2025', async () => {
    const res = await rpc(
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: { _meta: MODERN_META } },
      headers('tools/list')
    );
    expect(names(res)).toEqual(['echo_locale', 'bad_output']);
  });
});

describe('MCP-Tür: Auth und Fallen', () => {
  it('ohne Token 401 mit WWW-Authenticate', async () => {
    const res = await fetch(base, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('resource_metadata=');
  });

  // Gemessen auf v2 (2.4.0): anders als unter v1 (-32602) kommt der Fehler jetzt
  // als Ergebnis mit isError:true — die Falle in CLAUDE-mcp.md bleibt, die Form nicht.
  it('outputSchema ohne structuredContent ist ein Fehlerergebnis, kein Erfolg', async () => {
    const call = await rpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'bad_output', arguments: {} },
    });
    expect(call.json.result.isError).toBe(true);
    expect(call.json.result.content[0].text).toMatch(/Output validation error/);
  });
});
