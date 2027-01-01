import { type Request, type Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createPublicHealthHandler } from './publicHealth.js';

type Check = Parameters<typeof createPublicHealthHandler>[0][number];

const up: Check = async () => ({ connected: true });

async function get(handler: ReturnType<typeof createPublicHealthHandler>) {
  const sent = { status: 0, headers: {} as Record<string, string>, body: null as unknown };
  const res = {
    status: (code: number) => ((sent.status = code), res),
    set: (name: string, value: string) => ((sent.headers[name] = value), res),
    json: (body: unknown) => ((sent.body = body), res),
  };
  // Boundary cast: the handler only touches these three methods.
  await handler({} as Request, res as unknown as Response, () => {});
  return sent;
}

describe('GET /api/health', () => {
  afterEach(() => vi.useRealTimers());

  it('answers 200 when every dependency is up', async () => {
    const res = await get(createPublicHealthHandler([up, up]));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', commit: null });
    expect(res.headers['Cache-Control']).toBe('no-store');
  });

  it('answers 503 without saying what failed', async () => {
    const down: Check = async () => {
      const health = { connected: false, error: 'connect ECONNREFUSED 172.17.0.1:5432' };
      return health;
    };
    const res = await get(createPublicHealthHandler([up, down]));

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable', commit: null });
  });

  it('names the commit the image was built from', async () => {
    const res = await get(createPublicHealthHandler([up], 'a'.repeat(40)));

    expect(res.body).toEqual({ status: 'ok', commit: 'a'.repeat(40) });
  });

  it('answers 503 when a check throws', async () => {
    const res = await get(createPublicHealthHandler([up, () => Promise.reject(new Error('boom'))]));

    expect(res.status).toBe(503);
  });

  it('answers 503 when a check never returns', async () => {
    vi.useFakeTimers();
    const pending = get(createPublicHealthHandler([up, () => new Promise(() => {})]));
    await vi.advanceTimersByTimeAsync(3000);

    expect((await pending).status).toBe(503);
  });

  it('shares one check between requests, then checks again', async () => {
    vi.useFakeTimers();
    const check = vi.fn(up);
    const handler = createPublicHealthHandler([check]);

    await Promise.all([get(handler), get(handler)]);
    expect(check).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 5000);
    await get(handler);
    expect(check).toHaveBeenCalledTimes(2);
  });
});
