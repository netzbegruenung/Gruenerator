import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const info = vi.hoisted(() => vi.fn());
vi.mock('./logger.js', () => ({ createLogger: () => ({ info }) }));

const { logMemory, startMemoryLog } = await import('./memoryLog.js');

describe('memory log', () => {
  beforeEach(() => {
    info.mockClear();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });
  afterEach(() => vi.useRealTimers());

  it('writes one line in MB and splits native memory from the V8 heap', () => {
    const MB = 1024 * 1024;
    vi.spyOn(process, 'memoryUsage').mockReturnValueOnce({
      rss: 900 * MB,
      heapTotal: 400 * MB,
      heapUsed: 300 * MB,
      external: 50 * MB,
      arrayBuffers: 20 * MB,
    });

    logMemory('sync start');

    expect(info).toHaveBeenCalledExactlyOnceWith(
      `sync start pid=${process.pid} rss=900 heap=300/400 heapAfterGc=- native=500 external=50 buffers=20`
    );
  });

  it('logs once a minute, also when started twice', () => {
    startMemoryLog();
    startMemoryLog();
    vi.advanceTimersByTime(120_000);

    expect(info).toHaveBeenCalledTimes(2);
  });
});
