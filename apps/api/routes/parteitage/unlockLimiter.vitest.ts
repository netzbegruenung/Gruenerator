import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Local .env disables rate limits for dev; this test needs the real limiter.
vi.stubEnv('DISABLE_RATE_LIMITS', 'false');
const { parteitageUnlockLimiter } = await import('./unlockLimiter.js');

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: req.headers['x-user'] } as typeof req.user;
    next();
  });
  // Mounted like in routes.ts; every password is wrong.
  app.post('/api/parteitage/:slug/entsperren', parteitageUnlockLimiter, (_req, res) => {
    res.status(403).end();
  });
  app.get('/api/parteitage/:slug', (_req, res) => {
    res.status(404).end();
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/parteitage`;
});
afterAll(() => void server.close());

const send = async (method: string, path: string, user: string): Promise<number> =>
  (await fetch(`${base}${path}`, { method, headers: { 'x-user': user } })).status;

const failTenTimes = async (path: string, user: string): Promise<void> => {
  for (let i = 0; i < 10; i++) expect(await send('POST', path, user)).toBe(403);
};

describe('parteitageUnlockLimiter', () => {
  it('answers 429 on the 11th failed attempt of one user', async () => {
    await failTenTimes('/ldk-abc234/entsperren', 'u-limit');
    expect(await send('POST', '/ldk-abc234/entsperren', 'u-limit')).toBe(429);
  });

  it.each(['/ldk-abc234/entsperren/', '/ldk-abc234/Entsperren', '/andere-abc234/entsperren'])(
    'counts %s as the same Parteitag',
    async (path) => {
      const user = `u-same-${path}`;
      await failTenTimes('/ldk-abc234/entsperren', user);
      expect(await send('POST', path, user)).toBe(429);
    }
  );

  it('keeps a separate bucket per Parteitag', async () => {
    await failTenTimes('/ldk-abc234/entsperren', 'u-slug');
    expect(await send('POST', '/ldk-xyz567/entsperren', 'u-slug')).toBe(403);
  });

  it('does not count other requests or other users', async () => {
    for (let i = 0; i < 15; i++) await send('GET', '/ldk-abc234', 'u-read');
    expect(await send('POST', '/ldk-abc234/entsperren', 'u-read')).toBe(403);
    expect(await send('POST', '/ldk-abc234/entsperren', 'u-other')).toBe(403);
  });
});
