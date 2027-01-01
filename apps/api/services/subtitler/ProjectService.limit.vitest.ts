import { PgDialect } from 'drizzle-orm/pg-core';
import { type SQL } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The 20-Reel cap. Duplicating a Reel at the cap must evict some other Reel,
 * never the one being copied (#6540 review).
 */
const wheres: SQL[] = [];

/** A Drizzle select chain that reports `count` and records every WHERE. */
function fakeDb(count: number) {
  const chain = {
    from: () => chain,
    where: (cond: SQL) => {
      wheres.push(cond);
      return Object.assign(Promise.resolve([{ count }]), chain);
    },
    orderBy: () => chain,
    limit: () => Promise.resolve([]),
  };
  return { select: () => chain };
}

vi.mock('fs/promises', () => ({ default: { mkdir: vi.fn() } }));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ ensureInitialized: vi.fn() }),
}));
const getDrizzleInstance = vi.fn();
vi.mock('../../database/services/DrizzleService.js', () => ({ getDrizzleInstance }));
vi.mock('./ffmpegWrapper.js', () => ({ ffmpegPath: '/usr/bin/ffmpeg', spawnFfmpeg: vi.fn() }));

const { SubtitlerProjectService } = await import('./ProjectService.js');

const USER = '11111111-1111-4111-8111-111111111111';
const SOURCE = '33333333-3333-4333-8333-333333333333';
const render = (cond: SQL) => new PgDialect().sqlToQuery(cond);

beforeEach(() => {
  wheres.length = 0;
  getDrizzleInstance.mockReturnValue(fakeDb(20));
});

describe('enforceProjectLimit', () => {
  it('never picks the kept project for eviction', async () => {
    await new SubtitlerProjectService().enforceProjectLimit(USER, SOURCE);
    const eviction = render(wheres[1]);
    expect(eviction.sql).toContain('<>');
    expect(eviction.params).toContain(SOURCE);
  });

  it('considers every project without one to keep', async () => {
    await new SubtitlerProjectService().enforceProjectLimit(USER);
    const eviction = render(wheres[1]);
    expect(eviction.sql).not.toContain('<>');
    expect(eviction.params).toEqual([USER]);
  });
});
