import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { type AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { initContract } from '@ts-rest/core';
import { createExpressEndpoints, initServer } from '@ts-rest/express';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { RouteStatsTracker, trackRoutes, UNMATCHED_ROUTE } from './routeStats.js';

const tracker = new RouteStatsTracker();
const app = express();

// The order of routes.ts: tracking first, then guards, contract mounts, routers.
app.use('/api/*splat', trackRoutes(tracker));
app.use('/api/locked', (_req, res) => void res.status(401).end());

const c = initContract();
const contract = c.router({
  poll: {
    method: 'GET',
    path: '/api/schedule-polls/shared/:token',
    responses: { 200: z.object({ ok: z.boolean() }) },
  },
});
createExpressEndpoints(
  contract,
  initServer().router(contract, {
    poll: async () => ({ status: 200 as const, body: { ok: true } }),
  }),
  app
);

const share = express.Router();
share.get('/:shareToken/preview', (_req, res) => void res.end());
share.get('/:shareToken', (_req, _res, next) => next(new Error('boom')));
app.use('/api/share', share);

const projects = express.Router();
projects.get('/verify-token/:joinToken', (_req, res) => void res.status(404).end());
const auth = express.Router();
auth.use('/groups', projects);
app.use('/api/auth', auth);

app.get('{*splat}', (_req, _res, next) => next());
app.use(
  (_err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
    void res.status(500).end()
);

let base: string;
const server = app.listen(0);
beforeAll(() => {
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

// A leading digit used to be cut off as a numeric id, leaving the rest in clear.
const token = `7${randomBytes(16).toString('hex')}`;

const trackedFor = async (url: string): Promise<string[]> => {
  tracker.flush();
  await (await fetch(base + url)).arrayBuffer();
  await expect.poll(() => tracker.hasStats()).toBe(true);
  return [...tracker.flush().keys()];
};

describe('route statistics', () => {
  it.each([
    [`/api/share/${token}/preview`, '/api/share/:shareToken/preview'],
    [`/API/Share/${token}/preview`, '/api/share/:shareToken/preview'],
    [`/api/share/${token}`, '/api/share/:shareToken'],
    [`/api/schedule-polls/shared/${token}`, '/api/schedule-polls/shared/:token'],
    [`/api/auth/groups/verify-token/${token}`, '/api/auth/groups/verify-token/:joinToken'],
    [`/api/unknown/${token}`, UNMATCHED_ROUTE],
    [`/api/locked/${token}`, UNMATCHED_ROUTE],
  ])('counts the pattern, not the path (%#)', async (url, pattern) => {
    expect(await trackedFor(url)).toEqual([`GET ${pattern}`]);
  });

  it('mounts no router on a path with parameters', () => {
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
    const mounts = fs
      .readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.ts$/.test(file) && !/node_modules|dist|vitest/.test(file))
      .flatMap((file) => [
        ...fs
          .readFileSync(path.join(root, file), 'utf8')
          .matchAll(/\buse\(\s*['"`]([^'"`]*[:*][^'"`]*)['"`]\s*,\s*(\w+)/g),
      ])
      .filter(([, mounted]) => mounted !== '/api/*splat')
      .map(([, , handler]) => handler);

    // Its value would end up in `req.baseUrl`. Plain guards are fine.
    expect(new Set(mounts)).toEqual(new Set(['requireAiConsent']));
  });
});
