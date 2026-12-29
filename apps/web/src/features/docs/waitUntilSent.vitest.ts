import { describe, expect, it } from 'vitest';

import { waitUntilSent } from './waitUntilSent';

function fakeProvider(unsent: boolean) {
  const listeners = new Map<string, Set<() => void>>();
  return {
    hasUnsyncedChanges: unsent,
    isConnected: true,
    on(event: string, listener: () => void) {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    off(event: string, listener: () => void) {
      listeners.get(event)?.delete(listener);
    },
    emit(event: string) {
      for (const listener of listeners.get(event) ?? []) listener();
    },
    count: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

describe('waitUntilSent', () => {
  it('answers at once when everything has arrived', async () => {
    await expect(waitUntilSent(fakeProvider(false), true)).resolves.toBe(true);
  });

  it('is false without a connection', async () => {
    await expect(waitUntilSent(fakeProvider(false), false)).resolves.toBe(false);
    await expect(waitUntilSent(null, true)).resolves.toBe(false);
  });

  it('waits for the server to confirm the last keystrokes', async () => {
    const provider = fakeProvider(true);
    let answer: boolean | null = null;
    const done = waitUntilSent(provider, true).then((value) => (answer = value));
    provider.emit('unsyncedChanges');
    await Promise.resolve();
    expect(answer).toBeNull();
    provider.hasUnsyncedChanges = false;
    provider.emit('unsyncedChanges');
    await done;
    expect(answer).toBe(true);
    expect(provider.count()).toBe(0);
  });

  it('is false when the connection drops while waiting', async () => {
    const provider = fakeProvider(true);
    const done = waitUntilSent(provider, true);
    provider.emit('disconnect');
    await expect(done).resolves.toBe(false);
    expect(provider.count()).toBe(0);
  });
});
