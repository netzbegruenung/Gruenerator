import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const info = vi.hoisted(() => vi.fn());
const append = vi.hoisted(() => vi.fn());
vi.mock('../../utils/logger.js', () => ({ createLogger: () => ({ info }) }));
vi.mock('./memoryHistory.js', () => ({ appendMemoryEntry: append }));

const { recordSyncMemory, startMemoryRecorder } = await import('./memoryRecorder.js');

describe('memory recorder', () => {
  beforeEach(() => {
    info.mockClear();
    append.mockClear();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });
  afterEach(() => vi.useRealTimers());

  it('logs a sync in MB, splits native memory from the V8 heap, and stores it', () => {
    const MB = 1024 * 1024;
    vi.spyOn(process, 'memoryUsage').mockReturnValueOnce({
      rss: 900 * MB,
      heapTotal: 400 * MB,
      heapUsed: 300 * MB,
      external: 50 * MB,
      arrayBuffers: 20 * MB,
    });
    process.memoryUsage.rss = () => 900 * MB;

    recordSyncMemory('start', 'landesverbaende:TH');

    expect(info).toHaveBeenCalledExactlyOnceWith(
      `sync start landesverbaende:TH pid=${process.pid} rss=900 heap=300/400 heapAfterGc=- native=500 external=50 buffers=20`
    );
    expect(append).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        kind: 'sync-start',
        sync: 'landesverbaende:TH',
        rssMb: 900,
        heapAfterGcMb: null,
      })
    );
  });

  it('stores one sample a minute without a log line, also when started twice', () => {
    startMemoryRecorder();
    startMemoryRecorder();
    vi.advanceTimersByTime(120_000);

    expect(append).toHaveBeenCalledTimes(2);
    expect(append).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'sample' }));
    expect(info).not.toHaveBeenCalled();
  });
});
