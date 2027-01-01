import { beforeEach, describe, expect, it, vi } from 'vitest';

const redis = vi.hoisted(() => ({ isReady: true, xAdd: vi.fn(), xRange: vi.fn() }));
vi.mock('../../utils/redis/index.js', () => ({ redisClient: redis }));

const { appendMemoryEntry, buildMemoryHistory } = await import('./memoryHistory.js');

const MIN = 60_000;
const FROM = 1_000 * 60 * MIN;
const TO = FROM + 60 * MIN;

type Entry = Parameters<typeof buildMemoryHistory>[0][number];
const entry = (
  process: string,
  minute: number,
  rssMb: number,
  more: Partial<Entry> = {}
): Entry => ({
  kind: 'sample',
  process,
  at: FROM + minute * MIN,
  rssMb,
  heapAfterGcMb: null,
  sync: null,
  ...more,
});
const build = (entries: Entry[]) => buildMemoryHistory(entries, FROM, TO, 10);

describe('buildMemoryHistory', () => {
  it('keeps the peak of a step and leaves steps without reports empty', () => {
    const { workers } = build([
      entry('a:1', 1, 500, { heapAfterGcMb: 90 }),
      entry('a:1', 2, 800),
      entry('a:1', 3, 600, { heapAfterGcMb: 100 }),
      entry('a:1', 31, 700),
    ]);

    expect(workers).toHaveLength(1);
    expect(workers[0]!.points.map((p) => p.rssMb)).toEqual([
      800,
      null,
      null,
      700,
      null,
      null,
      null,
    ]);
    expect(workers[0]!.points[0]!.heapAfterGcMb).toBe(100);
    expect(workers[0]!.restarts).toEqual([]);
    expect(workers[0]!.currentRssMb).toBeNull();
  });

  it('gives a restarted process the slot of the one it replaces', () => {
    const { workers } = build([
      entry('a:1', 1, 500),
      entry('a:2', 1, 510),
      entry('a:1', 20, 900),
      entry('a:2', 21, 910),
      entry('b:1', 25, 200),
      entry('b:2', 25, 210),
      entry('b:1', 59, 300),
      entry('b:2', 59, 310),
    ]);

    expect(workers.map((w) => w.currentRssMb)).toEqual([300, 310]);
    expect(workers.map((w) => w.restarts)).toEqual([[FROM + 25 * MIN], [FROM + 25 * MIN]]);
  });

  it('marks every step a sync ran in, also without a start or an end', () => {
    const { workers } = build([
      entry('a:1', 1, 500),
      entry('a:1', 12, 500, { kind: 'sync-end', sync: 'early' }),
      entry('a:1', 25, 500, { kind: 'sync-start', sync: 'full' }),
      entry('a:1', 35, 500, { kind: 'sync-end', sync: 'full' }),
      entry('a:1', 45, 500, { kind: 'sync-start', sync: 'crashed' }),
      entry('a:1', 51, 500),
    ]);

    expect(workers[0]!.points.map((p) => p.syncs)).toEqual([
      ['early'],
      ['early'],
      ['full'],
      ['full'],
      ['crashed'],
      ['crashed'],
      [],
    ]);
  });

  it('does not mark the time before a process existed', () => {
    const { workers } = build([entry('a:1', 45, 500, { kind: 'sync-end', sync: 'x' })]);

    expect(workers[0]!.points.filter((p) => p.syncs.length > 0)).toHaveLength(1);
  });

  it('returns no workers without entries', () => {
    expect(build([]).workers).toEqual([]);
  });
});

describe('appendMemoryEntry', () => {
  const sample = {
    kind: 'sample',
    process: 'a:1',
    rssMb: 5,
    heapAfterGcMb: null,
    sync: null,
  } as const;
  beforeEach(() => {
    redis.xAdd.mockReset();
    redis.isReady = true;
  });

  it('writes nothing while Redis is away, so the client queues nothing', async () => {
    redis.isReady = false;
    await appendMemoryEntry(sample);
    expect(redis.xAdd).not.toHaveBeenCalled();
  });

  it('swallows a failed write', async () => {
    redis.xAdd.mockRejectedValueOnce(new Error('OOM'));
    await expect(appendMemoryEntry(sample)).resolves.toBeUndefined();
  });
});
