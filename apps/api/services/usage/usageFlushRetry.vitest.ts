/**
 * A flush took its batch out of the buffer before the write. When the write
 * failed (connection reset, failover, a full pool), the batch was logged and
 * gone: up to 15 seconds of every person's consumption, although the file's
 * own header accepts that loss only for a hard crash.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const onConflictDoUpdate = vi.fn();
const values = vi.fn((_rows: { day: string; model: string; ops: number }[]) => ({
  onConflictDoUpdate,
}));

vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => ({ insert: () => ({ values }) }),
}));
vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

type Usage = typeof import('./UsageTrackingService.js');
let usage: Usage;

const image = (model = 'flux', count = 1) =>
  usage.recordOperation({ unit: 'images', provider: 'bfl', model, count, userId: 'user-1' });

/** The rows of the n-th write, 1-based. */
const written = (n: number) => values.mock.calls[n - 1]![0];

beforeEach(async () => {
  vi.resetModules();
  onConflictDoUpdate.mockReset().mockResolvedValue(undefined);
  values.mockClear();
  usage = await import('./UsageTrackingService.js');
});

afterEach(async () => {
  vi.useRealTimers();
  await usage.stopUsageTracking();
});

describe('a failed usage flush', () => {
  it('writes the batch again with the next flush', async () => {
    onConflictDoUpdate.mockRejectedValueOnce(new Error('connection reset'));

    image('flux', 3);
    await usage.flushUsageBuffer();
    await usage.flushUsageBuffer();

    expect(values).toHaveBeenCalledTimes(2);
    expect(written(2)).toHaveLength(1);
    expect(written(2)[0]).toMatchObject({ model: 'flux', ops: 3 });
  });

  it('adds what was counted in between to the same row', async () => {
    onConflictDoUpdate.mockRejectedValueOnce(new Error('connection reset'));

    image('flux', 3);
    await usage.flushUsageBuffer();
    image('flux', 2);
    await usage.flushUsageBuffer();

    expect(written(2)).toHaveLength(1);
    expect(written(2)[0]).toMatchObject({ ops: 5 });
  });

  it('keeps the day a row was counted on', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T23:59:50Z'));
    onConflictDoUpdate.mockRejectedValueOnce(new Error('connection reset'));

    image('flux', 3);
    await usage.flushUsageBuffer();
    vi.setSystemTime(new Date('2027-01-02T00:00:05Z'));
    image('flux', 2);
    await usage.flushUsageBuffer();

    expect(written(2).map((row) => [row.day, row.ops])).toEqual([
      ['2027-01-01', 3],
      ['2027-01-02', 2],
    ]);
  });

  it('gives up on a batch that keeps failing, so it cannot hold back later counters', async () => {
    onConflictDoUpdate.mockRejectedValue(new Error('integer out of range'));

    image('kaputt', 1);
    for (let attempt = 0; attempt < 4; attempt++) await usage.flushUsageBuffer();

    onConflictDoUpdate.mockResolvedValue(undefined);
    image('flux', 1);
    await usage.flushUsageBuffer();

    expect(values).toHaveBeenCalledTimes(5);
    expect(written(5)).toHaveLength(1);
    expect(written(5)[0]).toMatchObject({ model: 'flux' });
  });

  it('leaves the retry to the timer instead of trying again with every new counter', async () => {
    onConflictDoUpdate.mockRejectedValueOnce(new Error('connection reset'));

    // 200 distinct rows reach the size threshold and start a flush on their own.
    for (let n = 0; n < 200; n++) image(`modell-${n}`);
    await usage.flushUsageBuffer();
    expect(values).toHaveBeenCalledTimes(1);

    // The buffer is over the threshold again. Another counter must not start
    // a write per call while the database is down.
    image('flux');
    await Promise.resolve();
    expect(values).toHaveBeenCalledTimes(1);

    await usage.flushUsageBuffer();
    expect(written(2)).toHaveLength(201);
  });
});

describe('stopping while a flush is running', () => {
  it('also writes what was counted after that flush took its batch', async () => {
    let finishWrite!: () => void;
    onConflictDoUpdate.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishWrite = resolve;
      })
    );

    image('flux', 3);
    void usage.flushUsageBuffer();
    image('flux', 2);
    const stopped = usage.stopUsageTracking();
    finishWrite();
    await stopped;

    expect(values).toHaveBeenCalledTimes(2);
    expect(written(2)[0]).toMatchObject({ ops: 2 });
  });
});
