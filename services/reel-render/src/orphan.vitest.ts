import { describe, expect, it } from 'vitest';

import { failOrphanedJob, type OrphanRedis } from './orphan.js';

function fake(entries: Record<string, string>): OrphanRedis & { store: Map<string, string> } {
  const store = new Map(Object.entries(entries));
  return {
    store,
    get: async (k) => store.get(k) ?? null,
    set: async (k, v) => {
      store.set(k, v);
      return 'OK';
    },
    del: async (k) => (store.delete(k) ? 1 : 0),
  };
}

describe('failOrphanedJob', () => {
  it('fails a job left running and releases the lock', async () => {
    const redis = fake({
      'reel-render:active': 'j1',
      'reel-render:job:j1': JSON.stringify({ id: 'j1', status: 'running', error: null }),
    });
    expect(await failOrphanedJob(redis)).toBe('j1');
    expect(JSON.parse(redis.store.get('reel-render:job:j1')!)).toMatchObject({
      status: 'failed',
      error: 'Worker abgebrochen.',
    });
    expect(redis.store.has('reel-render:active')).toBe(false);
  });

  it('leaves a queued job and its lock alone', async () => {
    const redis = fake({
      'reel-render:active': 'j2',
      'reel-render:job:j2': JSON.stringify({ id: 'j2', status: 'queued' }),
    });
    expect(await failOrphanedJob(redis)).toBeNull();
    expect(redis.store.get('reel-render:active')).toBe('j2');
  });
});
