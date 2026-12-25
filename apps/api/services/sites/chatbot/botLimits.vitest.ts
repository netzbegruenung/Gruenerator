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
      decr: vi.fn(async (key: string) => {
        counts.set(key, (counts.get(key) ?? 0) - 1);
        return counts.get(key)!;
      }),
    },
  };
});
vi.mock('../../../utils/redis/client.js', () => ({ redisClient: redis.client }));

const {
  acquireBotSlot,
  consumeVisitorQuestion,
  consumeVisitorVote,
  releaseBotSlot,
  visitorAddress,
} = await import('./botLimits.js');

describe('visitorAddress', () => {
  it.each([
    ['203.0.113.5', '203.0.113.5'],
    ['::ffff:203.0.113.5', '203.0.113.5'],
    ['2001:0db8:000a:000b:1:2:3:4', '2001:db8:a:b::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['2001:DB8:A:B::', '2001:db8:a:b::/64'],
    ['::1', '0:0:0:0::/64'],
  ])('%s → %s', (ip, expected) => {
    expect(visitorAddress(ip)).toBe(expected);
  });
});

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

  it('allows sixty questions a day across all Chatbots', async () => {
    for (let i = 0; i < 60; i += 1) {
      const bot = `s${Math.floor(i / 20)}`;
      expect(await consumeVisitorQuestion(bot, '203.0.113.5', later(i))).toBe('ok');
    }
    expect(await consumeVisitorQuestion('s9', '203.0.113.5', later(70))).toBe('day');
    expect(await consumeVisitorQuestion('s9', '203.0.113.6', later(70))).toBe('ok');
  });

  it('allows thirty questions a minute per Chatbot from all visitors together', async () => {
    for (let i = 0; i < 30; i += 1) {
      expect(await consumeVisitorQuestion('s1', `203.0.113.${i + 1}`, NOON)).toBe('ok');
    }
    expect(await consumeVisitorQuestion('s1', '203.0.114.1', NOON)).toBe('botMinute');
    expect(await consumeVisitorQuestion('s2', '203.0.114.1', NOON)).toBe('ok');
    expect(await consumeVisitorQuestion('s1', '203.0.114.1', later(1))).toBe('ok');
  });

  it('counts one IPv6 /64 as one visitor', async () => {
    for (let i = 0; i < 5; i += 1) {
      expect(await consumeVisitorQuestion('s1', `2001:db8:a:b::${i + 1}`, NOON)).toBe('ok');
    }
    expect(await consumeVisitorQuestion('s1', '2001:db8:a:b:ffff::9', NOON)).toBe('minute');
    expect(await consumeVisitorQuestion('s1', '2001:db8:a:c::1', NOON)).toBe('ok');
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

describe('consumeVisitorVote', () => {
  it('allows ten thumbs a minute, never touching the question counters', async () => {
    for (let i = 0; i < 10; i += 1) {
      expect(await consumeVisitorVote('s1', '203.0.113.5', NOON)).toBe('ok');
    }
    expect(await consumeVisitorVote('s1', '203.0.113.5', NOON)).toBe('limit');
    expect(await consumeVisitorQuestion('s1', '203.0.113.5', NOON)).toBe('ok');
  });

  it('allows a hundred thumbs a day, and none without Redis', async () => {
    for (let i = 0; i < 100; i += 1) {
      expect(await consumeVisitorVote('s1', '203.0.113.5', later(i))).toBe('ok');
    }
    expect(await consumeVisitorVote('s1', '203.0.113.5', later(200))).toBe('limit');
    redis.client.isReady = false;
    expect(await consumeVisitorVote('s2', '203.0.113.5', NOON)).toBe('unavailable');
  });
});

describe('acquireBotSlot', () => {
  it('lets five answers run at once per Chatbot and frees a slot on release', async () => {
    for (let i = 0; i < 5; i += 1) expect(await acquireBotSlot('s1')).toBe('ok');
    expect(await acquireBotSlot('s1')).toBe('busy');
    expect(await acquireBotSlot('s2')).toBe('ok');
    await releaseBotSlot('s1');
    expect(await acquireBotSlot('s1')).toBe('ok');
  });

  it('a refused question leaves the count where it was, and nothing runs without Redis', async () => {
    for (let i = 0; i < 6; i += 1) await acquireBotSlot('s1');
    expect(redis.counts.get('chatbot:s1:running')).toBe(5);
    redis.client.isReady = false;
    expect(await acquireBotSlot('s3')).toBe('unavailable');
  });
});
