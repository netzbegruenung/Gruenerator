import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import express, { type RequestHandler } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/** The AI consent gate in routes.ts covers every spelling its routes answer to. */
const ASKED_FOR_CONSENT = 418;

vi.mock('../../middleware/authMiddleware.js', async (importOriginal) => {
  const actual = await importOriginal<{ default: object }>();
  const signedIn: RequestHandler = (req, _res, next) => {
    req.user = { id: 'u1' } as typeof req.user;
    next();
  };
  const gates = { requireAuth: signedIn, optionalAuth: signedIn };
  return { ...actual, ...gates, default: { ...actual.default, ...gates } };
});

vi.mock('../../middleware/requireAiConsent.js', async (importOriginal) => {
  const gate: RequestHandler = (_req, res) => void res.status(ASKED_FOR_CONSENT).end();
  return { ...(await importOriginal<object>()), requireAiConsent: gate, default: gate };
});

let server: Server;
let base: string;

beforeAll(async () => {
  const { setupRoutes } = await import('../../routes.js');
  const app = express();
  app.use(express.json());
  await setupRoutes(app);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/subtitler`;
}, 60_000);
afterAll(() => void server.close());

// An empty body: behind the gate the contract answers 400 before any work.
const post = async (path: string): Promise<number> =>
  (
    await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
  ).status;

describe('AI consent on the reel routes', () => {
  it.each(['/process', '/process-auto', '/generate-social', '/Process', '/Generate-Social/'])(
    'is asked for on %s',
    async (path) => {
      expect(await post(path)).toBe(ASKED_FOR_CONSENT);
    }
  );

  it('is not asked for on /process-parteitag, which runs no model', async () => {
    expect(await post('/process-parteitag')).toBe(400);
  });
});
