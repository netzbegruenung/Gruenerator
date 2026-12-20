import { beforeEach, describe, expect, it, vi } from 'vitest';

const redis = vi.hoisted(() => {
  const counts = new Map<string, number>();
  return {
    counts,
    client: {
      isReady: true,
      incr: vi.fn(async (key: string) => {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return counts.get(key)!;
      }),
      expire: vi.fn(async () => true),
    },
  };
});
vi.mock('../../../utils/redis/client.js', () => ({ redisClient: redis.client }));

const { consumeVisitorQuestion } = await import('./botLimits.js');

const NOON = new Date('2026-12-20T11:00:00Z');
const later = (minutes: number) => new Date(NOON.getTime() + minutes * 60_000);

beforeEach(() => {
  redis.counts.clear();
  redis.client.isReady = true;
  redis.client.incr.mockClear();
});

describe('consumeVisitorQuestion', () => {
  it('allows five questions a minute, then asks to wait', async () => {
    for (let i = 0; i < 5; i += 1) {
      expect(await consumeVisitorQuestion('s1', '203.0.113.5', NOON)).toBe('ok');
    }
    expect(await consumeVisitorQuestion('s1', '203.0.113.5', NOON)).toBe('minute');
    expect(await consumeVisitorQuestion('s1', '203.0.113.6', NOON)).toBe('ok');
  });

  it('allows twenty questions a day per Chatbot', async () => {
    for (let i = 0; i < 20; i += 1) {
      expect(await consumeVisitorQuestion('s1', '203.0.113.5', later(i))).toBe('ok');
    }
    expect(await consumeVisitorQuestion('s1', '203.0.113.5', later(30))).toBe('day');
    expect(await consumeVisitorQuestion('s2', '203.0.113.5', later(30))).toBe('ok');
  });

  it('keeps no address in Redis, only a hash', async () => {
    await consumeVisitorQuestion('s1', '203.0.113.5', NOON);
    for (const key of redis.counts.keys()) expect(key).not.toContain('203.0.113.5');
  });

  it('refuses while Redis is away or failing', async () => {
    redis.client.isReady = false;
    expect(await consumeVisitorQuestion('s1', '203.0.113.5', NOON)).toBe('unavailable');
    redis.client.isReady = true;
    redis.client.incr.mockRejectedValueOnce(new Error('down'));
    expect(await consumeVisitorQuestion('s1', '203.0.113.5', NOON)).toBe('unavailable');
  });
});
