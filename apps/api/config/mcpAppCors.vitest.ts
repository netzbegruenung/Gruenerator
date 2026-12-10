import { type AddressInfo } from 'node:net';

import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { isMcpAppCorsPath, isMcpAppSandboxOrigin, mcpAppCors } from './mcpAppCors.js';

const CLAUDE = 'https://3f9a1c.claudemcpcontent.com';
const CHATGPT = 'https://mcp-endpoint-ab12cd.web-sandbox.oaiusercontent.com';

describe('isMcpAppSandboxOrigin', () => {
  it('accepts the measured sandbox hosts', () => {
    expect(isMcpAppSandboxOrigin(CLAUDE)).toBe(true);
    expect(isMcpAppSandboxOrigin(CHATGPT)).toBe(true);
  });

  it.each([
    'https://evil.com',
    'https://x.claudemcpcontent.com.evil.com',
    'http://3f9a1c.claudemcpcontent.com',
    'https://claudemcpcontent.com',
    'https://a.b.claudemcpcontent.com',
    undefined,
  ])('refuses %s', (origin) => {
    expect(isMcpAppSandboxOrigin(origin)).toBe(false);
  });
});

describe('isMcpAppCorsPath', () => {
  it('covers fonts and thumbs only', () => {
    expect(isMcpAppCorsPath('/api/fonts/GrueneType.woff2')).toBe(true);
    expect(isMcpAppCorsPath('/api/thumbs/media/abc/1')).toBe(true);
    expect(isMcpAppCorsPath('/api/share/abc/download')).toBe(false);
    expect(isMcpAppCorsPath('/api/fontsx')).toBe(false);
  });
});

describe('mcpAppCors', () => {
  const app = express();
  app.use(mcpAppCors);
  app.get('/api/fonts/x.woff2', (_req, res) => res.send('font'));
  let server: ReturnType<typeof app.listen>;
  let base = '';
  beforeAll(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
  });

  it('reflects the sandbox origin without credentials', async () => {
    const res = await fetch(`${base}/api/fonts/x.woff2`, { headers: { Origin: CHATGPT } });
    expect(res.headers.get('access-control-allow-origin')).toBe(CHATGPT);
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    expect(res.headers.get('vary')).toMatch(/Origin/);
  });

  it('answers the preflight', async () => {
    const res = await fetch(`${base}/api/fonts/x.woff2`, {
      method: 'OPTIONS',
      headers: { Origin: CLAUDE, 'Access-Control-Request-Method': 'GET' },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(CLAUDE);
  });
});
