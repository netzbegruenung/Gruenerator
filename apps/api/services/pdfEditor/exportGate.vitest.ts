import { describe, expect, it } from 'vitest';

import { MAX_CONCURRENT_EXPORTS, withExportSlot } from './exportGate.js';

function gate() {
  let release: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

describe('withExportSlot', () => {
  it('allows two concurrent exports and answers busy for the third', async () => {
    expect(MAX_CONCURRENT_EXPORTS).toBe(2);
    const a = gate();
    const b = gate();
    const first = withExportSlot(() => a.promise.then(() => 'a'));
    const second = withExportSlot(() => b.promise.then(() => 'b'));
    expect(await withExportSlot(async () => 'c')).toBe('busy');
    a.release();
    expect(await first).toBe('a');
    expect(await withExportSlot(async () => 'd')).toBe('d');
    b.release();
    expect(await second).toBe('b');
  });

  it('frees the slot when the work throws', async () => {
    for (let i = 0; i < 5; i++) {
      await expect(
        withExportSlot(async () => {
          throw new Error('boom');
        })
      ).rejects.toThrow('boom');
    }
    expect(await withExportSlot(async () => 'ok')).toBe('ok');
  });
});
