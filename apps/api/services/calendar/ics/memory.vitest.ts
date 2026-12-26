/**
 * What is kept after reading a file must not hold the file: V8 lets a slice of a
 * string keep the whole string alive. A file of its own, so a process of its own.
 */
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { describe, expect, it, vi } from 'vitest';

const rows = vi.hoisted(() => ({ list: (): unknown[] => [] }));

// Plain functions: `vi.fn` would keep every argument and result alive.
vi.mock('./subscriptionRepository.js', () => ({
  listSubscriptions: async () => rows.list(),
  cacheKey: (id: string) => id,
}));
vi.mock('../../../utils/redis/index.js', () => ({ redisClient: {} }));
vi.mock('../../../utils/validation/encryption.js', () => ({
  encryptCredential: (text: string) => text,
  decryptCredential: (text: string) => text,
}));
vi.mock('../../../utils/logger.js', () => ({ createLogger: () => ({ warn: () => {} }) }));

const { loadSubscriptions } = await import('./subscriptions.js');

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;
const heap = () => {
  gc();
  gc();
  return process.memoryUsage().heapUsed;
};

const FILES = 20;
const from = new Date('2027-01-01T00:00:00Z');
const to = new Date('2027-02-01T00:00:00Z');
/** Two megabytes, of which one short event is read. */
const file = (i: number) =>
  Buffer.from(
    [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      `UID:a-rather-long-uid-${i}@example.org`,
      `SUMMARY:Ein ausreichend langer Titel ${i}`,
      'DTSTART:20270105T180000Z',
      `DESCRIPTION:${'x'.repeat(2_000_000)}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
  ).toString();

describe('memory held after reading', () => {
  it('keeps parsed results without the files they came from', async () => {
    const read = (i: number) => {
      rows.list = () => [{ id: `m${i}`, name: 'x', kind: 'file', content_encrypted: file(i) }];
      return loadSubscriptions('u1', from, to);
    };
    await read(-1);
    const before = heap();
    for (let i = 0; i < FILES; i++) await read(i);
    expect((heap() - before) / 1e6).toBeLessThan(10);
  });
});
