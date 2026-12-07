import { describe, expect, it } from 'vitest';

import { isRunnable, keepLock, LOCK_TTL_S, type LockRedis, releaseLock } from './lock.js';

function fake(
  active: string | null
): LockRedis & { store: Map<string, string>; ttl: number | null } {
  const store = new Map<string, string>(active ? [['reel-render:active', active]] : []);
  const r = {
    store,
    ttl: null as number | null,
    get: async (k: string) => store.get(k) ?? null,
    expire: async (_k: string, s: number) => {
      r.ttl = s;
      return 1;
    },
    del: async (k: string) => (store.delete(k) ? 1 : 0),
  };
  return r;
}

describe('keepLock', () => {
  it('shortens and renews the lock of the running job', async () => {
    const redis = fake('j1');
    await keepLock(redis, 'j1');
    expect(redis.ttl).toBe(LOCK_TTL_S);
    expect(LOCK_TTL_S).toBeLessThanOrEqual(120);
  });

  it('leaves a lock that belongs to another job alone', async () => {
    const redis = fake('j2');
    await keepLock(redis, 'j1');
    expect(redis.ttl).toBeNull();
  });
});

describe('releaseLock', () => {
  it('deletes only its own lock', async () => {
    const own = fake('j1');
    await releaseLock(own, 'j1');
    expect(own.store.has('reel-render:active')).toBe(false);

    const other = fake('j2');
    await releaseLock(other, 'j1');
    expect(other.store.get('reel-render:active')).toBe('j2');
  });
});

describe('isRunnable', () => {
  it('runs only queued jobs', () => {
    expect(isRunnable({ status: 'queued' })).toBe(true);
    expect(isRunnable({ status: 'failed' })).toBe(false);
    expect(isRunnable({ status: 'running' })).toBe(false);
    expect(isRunnable(null)).toBe(false);
  });
});
