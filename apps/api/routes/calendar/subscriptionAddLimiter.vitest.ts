import express from 'express';
import { afterAll, describe, expect, it, vi } from 'vitest';

import type { AddressInfo } from 'node:net';

vi.mock('../../config/env.js', () => ({ env: { DISABLE_RATE_LIMITS: false } }));

const { subscriptionAddLimiter } = await import('./subscriptionAddLimiter.js');

describe('adding a subscribed calendar', () => {
  const app = express().post(
    '/s',
    (req, _res, next) => {
      req.user = { id: req.headers['x-user'] } as unknown as express.Request['user'];
      next();
    },
    subscriptionAddLimiter,
    (_req, res) => void res.sendStatus(201)
  );
  const server = app.listen(0, '127.0.0.1');
  afterAll(() => void server.close());
  const post = async (user: string) => {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/s`, {
      method: 'POST',
      headers: { 'x-user': user },
    });
    return res.status;
  };

  it('allows one full list per person in a quarter of an hour', async () => {
    for (let i = 0; i < 20; i++) expect(await post('a')).toBe(201);
    expect(await post('a')).toBe(429);
    expect(await post('b')).toBe(201);
  });
});
