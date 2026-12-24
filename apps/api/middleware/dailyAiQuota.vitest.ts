import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import { getProduct, type ProductId } from '@gruenerator/shared/products';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';

import { createAiMeter } from './dailyAiQuota.js';

const PATHS = ['/api/chat-graph/stream', '/api/chat-service/notebook/stream', '/api/docs/ai'];
const NOW = new Date('2026-12-24T10:00:00Z');

let server: Server | null = null;

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

function memoryRedis(start = 0) {
  const counts = new Map<string, number>();
  return {
    keys: counts,
    incr: async (key: string) => {
      const next = (counts.get(key) ?? start) + 1;
      counts.set(key, next);
      return next;
    },
    expire: async () => true,
  };
}

async function serve(product: ProductId, redis: ReturnType<typeof memoryRedis>) {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: 'u1' } as NonNullable<typeof req.user>;
    next();
  });
  const meter = createAiMeter(app, getProduct(product), { redis, limit: 50, now: () => NOW });
  for (const path of PATHS) meter(path);
  app.use((_req, res) => {
    res.status(200).json({ ok: true });
  });
  server = createServer(app);
  await new Promise<void>((resolve) => server!.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return (path = PATHS[0]!) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST' });
}

describe('dailyAiQuota', () => {
  it('lets request 50 through and answers 51 with 429 and code DAILY_LIMIT', async () => {
    const post = await serve('greendesk', memoryRedis(49));
    expect((await post()).status).toBe(200);
    const rejected = await post();
    expect(rejected.status).toBe(429);
    expect(rejected.headers.get('x-error-code')).toBe('DAILY_LIMIT');
    expect(await rejected.json()).toMatchObject({ code: 'DAILY_LIMIT' });
  });

  it('admits exactly one of two parallel requests at 49', async () => {
    const post = await serve('greendesk', memoryRedis(49));
    const statuses = (await Promise.all([post(), post()])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 429]);
  });

  it('answers 503 when Redis fails', async () => {
    const redis = memoryRedis();
    redis.incr = async () => {
      throw new Error('down');
    };
    const post = await serve('greendesk', redis);
    expect((await post()).status).toBe(503);
  });

  it('shares one counter across chat, notebook and docs, per Berlin day', async () => {
    const redis = memoryRedis();
    const post = await serve('greendesk', redis);
    for (const path of PATHS) await post(path);
    expect([...redis.keys]).toEqual([['ai_quota:u1:2026-12-24', 3]]);
  });

  it('is not mounted for the Grünerator', async () => {
    const redis = memoryRedis(1000);
    const post = await serve('gruenerator', redis);
    expect((await post()).status).toBe(200);
    expect(redis.keys.size).toBe(0);
  });
});
