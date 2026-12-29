import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getProduct, type ProductId } from '@gruenerator/shared/products';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';

import { createProductGate } from './productGate.js';

let server: Server | null = null;

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

async function get(product: ProductId, url: string): Promise<{ status: number; body: unknown }> {
  const app = express();
  app.use(createProductGate(getProduct(product)));
  app.use((_req, res) => {
    res.status(200).json({ ok: true });
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server!.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}${url}`);
  return { status: response.status, body: await response.json() };
}

describe('createProductGate', () => {
  it.each(['/api/docs', '/api/docs/abc', '/api/auth/groups', '/api/boards/public/x', '/health'])(
    'passes %s',
    async (url) => {
      expect((await get('greendesk', url)).status).toBe(200);
    }
  );

  it.each([
    '/api/sites',
    '/API/Sites',
    '/api/docsx',
    '/api/board-schedules/x',
    '/api/voice/agent-session',
    '/api/connections/status',
    '/api/wolke',
    '/api/auth/admin/users',
    '/api/mcp-server',
    '/.well-known/oauth-authorization-server',
    '/api/uploads-lv',
    '/web',
    '/api/landesverband-social/x.jpg',
  ])('answers 404 for %s', async (url) => {
    expect(await get('greendesk', url)).toEqual({ status: 404, body: { error: 'Not found' } });
  });

  it('is a no-op for the Grünerator', async () => {
    expect((await get('gruenerator', '/api/sites')).status).toBe(200);
  });
});

/**
 * Mount order and job starts are what a diff silently changes, so they are read
 * from the source, like `routes.mountGuard.vitest.ts`.
 */
describe('server.ts', () => {
  const source = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../server.ts'),
    'utf8'
  );

  it('mounts the product gate before every other handler', () => {
    const mounts = [...source.matchAll(/\bapp\.(?:use|get|all|post)\(\s*/g)];
    const gate = 'createProductGate(CURRENT_PRODUCT)';
    expect(mounts.length).toBeGreaterThan(1);
    const first = mounts[0]!;
    expect(source.slice(first.index + first[0].length).startsWith(gate)).toBe(true);
  });

  it('starts every background job through startJob', () => {
    expect(source.match(/^\s*(?:void )?start(?!Job\b|Worker\b)[A-Z]\w*\(/gm)).toBeNull();
  });
});
