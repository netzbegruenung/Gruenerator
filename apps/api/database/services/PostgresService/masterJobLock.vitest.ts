import { EventEmitter } from 'node:events';

import { describe, expect, it, vi } from 'vitest';

import { holdMasterJobLock } from './masterJobLock.js';

/** Stands in for Postgres: whoever asks first holds the lock until its connection ends. */
function fakeDatabase() {
  const db = { holder: null as EventEmitter | null, up: true, connections: 0 };

  function createClient() {
    const client = Object.assign(new EventEmitter(), {
      connect: async () => {
        db.connections++;
        if (!db.up) throw new Error('connect ECONNREFUSED');
      },
      query: async () => {
        db.holder ??= client;
        return { rows: [{ acquired: db.holder === client }] };
      },
      end: async () => {},
    });
    return client as unknown as ReturnType<
      NonNullable<Parameters<typeof holdMasterJobLock>[0]['createClient']>
    >;
  }

  function dropHolder() {
    const client = db.holder;
    db.holder = null;
    client?.emit('error', new Error('Connection terminated unexpectedly'));
    client?.emit('end');
  }

  return { db, createClient, dropHolder };
}

function contender(createClient: ReturnType<typeof fakeDatabase>['createClient']) {
  const onAcquired = vi.fn();
  const onLost = vi.fn();
  const ended = holdMasterJobLock({ onAcquired, onLost, createClient, retryMs: 5 });
  return { onAcquired, onLost, ended };
}

describe('holdMasterJobLock', () => {
  it('runs the jobs in one of two processes and hands over when that one is gone', async () => {
    const { createClient, dropHolder } = fakeDatabase();
    const first = contender(createClient);
    await vi.waitFor(() => expect(first.onAcquired).toHaveBeenCalledTimes(1));

    const second = contender(createClient);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(second.onAcquired).not.toHaveBeenCalled();

    dropHolder();
    await vi.waitFor(() => expect(second.onAcquired).toHaveBeenCalledTimes(1));
    await first.ended;
    expect(first.onLost).toHaveBeenCalledTimes(1);
    expect(first.onAcquired).toHaveBeenCalledTimes(1);
    expect(second.onLost).not.toHaveBeenCalled();
  });

  it('does not start the jobs without a database and keeps trying', async () => {
    const { db, createClient } = fakeDatabase();
    db.up = false;
    const only = contender(createClient);
    await vi.waitFor(() => expect(db.connections).toBeGreaterThan(2));
    expect(only.onAcquired).not.toHaveBeenCalled();
    expect(only.onLost).not.toHaveBeenCalled();

    db.up = true;
    await vi.waitFor(() => expect(only.onAcquired).toHaveBeenCalledTimes(1));
  });
});
