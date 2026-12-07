import { describe, expect, it, vi } from 'vitest';

import { isStillRunning, manifestFiles, waitForHashes } from './parteitagImport';

describe('isStillRunning', () => {
  it.each([0, 502, 503, 504])('%s is transient', (s) => expect(isStillRunning(s)).toBe(true));
  it.each([200, 400, 403, 500])('%s is not', (s) => expect(isStillRunning(s)).toBe(false));
});

describe('waitForHashes', () => {
  it('polls until all hashes are stored', async () => {
    const fetchHashes = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ a: 'k/a' })
      .mockResolvedValueOnce({ a: 'k/a', b: 'k/b' });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const ok = await waitForHashes({
      wanted: ['a', 'b'],
      fetchHashes,
      sleep,
      intervalMs: 5,
      maxAttempts: 10,
    });
    expect(ok).toBe(true);
    expect(fetchHashes).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('gives up after maxAttempts', async () => {
    const ok = await waitForHashes({
      wanted: ['a'],
      fetchHashes: async () => ({}),
      sleep: async () => undefined,
      intervalMs: 1,
      maxAttempts: 3,
    });
    expect(ok).toBe(false);
  });
});

const file = (name: string) => ({ name, sha256: name.padEnd(64, '0'), sizeBytes: 1 });

describe('manifestFiles', () => {
  it('lists reel, poster, the optional variants and the report', () => {
    const manifest = {
      report: file('report.pdf'),
      speeches: [
        { files: { reel: file('r1.mp4'), poster: file('p1.jpg') } },
        {
          files: {
            reel: file('r2.mp4'),
            poster: file('p2.jpg'),
            posterSmall: file('ps2.jpg'),
            preview: file('v2.mp4'),
          },
        },
      ],
    } as never;
    expect(manifestFiles(manifest).map((f) => f.name)).toEqual([
      'r1.mp4',
      'p1.jpg',
      'r2.mp4',
      'p2.jpg',
      'ps2.jpg',
      'v2.mp4',
      'report.pdf',
    ]);
  });
});
