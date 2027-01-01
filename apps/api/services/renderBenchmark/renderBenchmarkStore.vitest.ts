import { describe, expect, it } from 'vitest';

import {
  type BenchmarkRedis,
  getBenchmark,
  listBenchmarks,
  startBenchmark,
} from './renderBenchmarkStore.js';

/** In-Memory-Ersatz für die wenigen Redis-Befehle, die der Store nutzt. */
function fakeRedis(): BenchmarkRedis & {
  store: Map<string, string>;
  lists: Map<string, string[]>;
} {
  const store = new Map<string, string>();
  const lists = new Map<string, string[]>();
  const list = (k: string) => lists.get(k) ?? (lists.set(k, []), lists.get(k)!);
  return {
    store,
    lists,
    get: async (k) => store.get(k) ?? null,
    set: async (k, v, opts) => {
      if (opts?.NX && store.has(k)) return null;
      store.set(k, v);
      return 'OK';
    },
    del: async (k) => (store.delete(k) ? 1 : 0),
    exists: async (k) => (store.has(k) ? 1 : 0),
    lPush: async (k, v) => list(k).unshift(v),
    rPush: async (k, v) => list(k).push(v),
    lTrim: async (k, start, stop) => {
      lists.set(k, list(k).slice(start, stop + 1));
      return 'OK';
    },
    lRange: async (k, start, stop) => list(k).slice(start, stop + 1),
  };
}

const BODY = { durationSeconds: 15, workers: 'auto' } as const;

describe('startBenchmark', () => {
  it('answers 503 and queues nothing without a worker heartbeat', async () => {
    const redis = fakeRedis();
    const result = await startBenchmark(redis, BODY);
    expect(result).toEqual({ ok: false, status: 503, message: 'Render-Worker nicht erreichbar.' });
    expect(redis.lists.get('reel-render:queue') ?? []).toEqual([]);
  });

  it('queues a job when the worker is alive', async () => {
    const redis = fakeRedis();
    await redis.set('reel-render:heartbeat', '1');
    const result = await startBenchmark(redis, BODY);
    if (!result.ok) throw new Error('expected ok');
    expect(redis.lists.get('reel-render:queue')).toEqual([result.id]);
    expect(redis.lists.get('reel-render:history')).toEqual([result.id]);
    const job = await getBenchmark(redis, result.id);
    expect(job?.status).toBe('queued');
    expect(job?.durationSeconds).toBe(15);
  });

  it('lets exactly one of two concurrent starts through', async () => {
    const redis = fakeRedis();
    await redis.set('reel-render:heartbeat', '1');
    const results = await Promise.all([startBenchmark(redis, BODY), startBenchmark(redis, BODY)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 409 });
  });

  it('keeps the history at 20 runs', async () => {
    const redis = fakeRedis();
    await redis.set('reel-render:heartbeat', '1');
    for (let i = 0; i < 21; i++) {
      await startBenchmark(redis, BODY);
      await redis.del('reel-render:active');
    }
    expect(redis.lists.get('reel-render:history')).toHaveLength(20);
    expect((await listBenchmarks(redis)).jobs).toHaveLength(20);
  });
});

describe('getBenchmark', () => {
  it('reports a running job as aborted when the worker lock is gone', async () => {
    const redis = fakeRedis();
    await redis.set('reel-render:heartbeat', '1');
    const result = await startBenchmark(redis, BODY);
    if (!result.ok) throw new Error('expected ok');
    const stored = JSON.parse(redis.store.get(`reel-render:job:${result.id}`)!);
    redis.store.set(
      `reel-render:job:${result.id}`,
      JSON.stringify({ ...stored, status: 'running' })
    );
    await redis.del('reel-render:active');

    const job = await getBenchmark(redis, result.id);
    expect(job?.status).toBe('failed');
    expect(job?.error).toBe('Worker abgebrochen.');
    expect(JSON.parse(redis.store.get(`reel-render:job:${result.id}`)!).status).toBe('failed');
  });

  it('returns null for an unknown id', async () => {
    expect(await getBenchmark(fakeRedis(), 'nope')).toBeNull();
  });

  it('lists the worker as dead without a heartbeat', async () => {
    expect((await listBenchmarks(fakeRedis())).workerAlive).toBe(false);
  });
});
