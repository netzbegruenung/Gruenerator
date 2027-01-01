/**
 * The same hand-over against a real PostgreSQL: that a session lock excludes a second
 * connection and is freed with the first one is a property of the server, not of our code.
 * Creates no tables, so it can share the database of `migrations.db.vitest.ts`.
 */
import pg from 'pg';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { holdMasterJobLock } from './masterJobLock.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;

describe.skipIf(!url)('holdMasterJobLock on PostgreSQL', () => {
  const clients: pg.Client[] = [];
  const admin = new pg.Pool({ connectionString: url, max: 1 });

  function contender(name: string) {
    const onAcquired = vi.fn();
    const onLost = vi.fn();
    void holdMasterJobLock({
      onAcquired,
      onLost,
      retryMs: 20,
      createClient: () => {
        const client = new pg.Client({ connectionString: url, application_name: name });
        clients.push(client);
        return client;
      },
    });
    return { onAcquired, onLost };
  }

  afterAll(async () => {
    await Promise.all(clients.map((client) => client.end().catch(() => {})));
    await admin.end();
  });

  it('excludes a second process and lets it take over when the first connection dies', async () => {
    const first = contender('lock-test-first');
    await vi.waitFor(() => expect(first.onAcquired).toHaveBeenCalledTimes(1), 5000);

    const second = contender('lock-test-second');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(second.onAcquired).not.toHaveBeenCalled();

    await admin.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'lock-test-first'`
    );
    await vi.waitFor(() => expect(first.onLost).toHaveBeenCalledTimes(1), 5000);
    await vi.waitFor(() => expect(second.onAcquired).toHaveBeenCalledTimes(1), 5000);
    expect(first.onAcquired).toHaveBeenCalledTimes(1);
    expect(second.onLost).not.toHaveBeenCalled();
  }, 20_000);
});
