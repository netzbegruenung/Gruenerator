import { describe, expect, it } from 'vitest';

import { JobAbortedError, JobQueue, QueueFullError } from './jobQueue.js';

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('JobQueue', () => {
  it('runs jobs one after another, in order', async () => {
    const queue = new JobQueue(5);
    const order: string[] = [];
    const first = deferred();
    const a = queue.run(async () => {
      order.push('a:start');
      await first.promise;
      order.push('a:end');
    });
    const b = queue.run(async () => {
      order.push('b');
    });
    await Promise.resolve();
    expect(order).toEqual(['a:start']);
    first.resolve();
    await Promise.all([a, b]);
    expect(order).toEqual(['a:start', 'a:end', 'b']);
  });

  it('refuses a job once running plus waiting reach the cap', async () => {
    const queue = new JobQueue(2);
    const gate = deferred();
    const a = queue.run(() => gate.promise);
    const b = queue.run(() => Promise.resolve());
    await expect(queue.run(() => Promise.resolve())).rejects.toBeInstanceOf(QueueFullError);
    expect(queue.size).toBe(2);
    gate.resolve();
    await Promise.all([a, b]);
    expect(queue.size).toBe(0);
    await expect(queue.run(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });

  it('frees the slot of a failed job', async () => {
    const queue = new JobQueue(1);
    await expect(queue.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(queue.run(() => Promise.resolve(1))).resolves.toBe(1);
  });

  it('skips a waiting job whose caller has gone away', async () => {
    const queue = new JobQueue(5);
    const gate = deferred();
    const a = queue.run(() => gate.promise);
    const controller = new AbortController();
    let ran = false;
    const b = queue.run(async () => {
      ran = true;
    }, controller.signal);
    controller.abort();
    gate.resolve();
    await a;
    await expect(b).rejects.toBeInstanceOf(JobAbortedError);
    expect(ran).toBe(false);
    expect(queue.size).toBe(0);
  });

  it('drain waits for the job in flight and those behind it', async () => {
    const queue = new JobQueue(5);
    const gate = deferred();
    let secondDone = false;
    void queue.run(() => gate.promise);
    void queue.run(async () => {
      secondDone = true;
    });
    const drained = queue.drain(1000);
    gate.resolve();
    await expect(drained).resolves.toBe(true);
    expect(secondDone).toBe(true);
  });

  it('drain gives up after its timeout', async () => {
    const queue = new JobQueue(5);
    void queue.run(() => new Promise(() => undefined));
    await expect(queue.drain(10)).resolves.toBe(false);
  });
});
