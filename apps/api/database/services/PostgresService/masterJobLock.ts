/**
 * Lets one process at a time run the master jobs (cleanup, domain orders).
 *
 * With `PROCESS_ROLE=jobs` more than one process can exist: a second container,
 * or the old and the new one during a deploy. Most master jobs have no claim of
 * their own, so a second run would repeat them.
 *
 * A session advisory lock on a connection of its own: Postgres frees it the moment
 * the process is gone, without a lease that a blocked event loop could lose. It needs
 * a direct connection; a transaction pooler in between would not keep the session.
 */
import { setTimeout as sleep } from 'node:timers/promises';

import pg from 'pg';

import { createLogger } from '../../../utils/logger.js';

import { loadConfig } from './config.js';

const log = createLogger('MasterJobLock');

/** Next to MIGRATION_LOCK_ID (42_000_001); never reuse either. */
const MASTER_JOB_LOCK_ID = 42_000_002;

const RETRY_MS = 30_000;

type LockClient = Pick<pg.Client, 'connect' | 'end' | 'on' | 'once'> & {
  query(sql: string): Promise<{ rows: Array<{ acquired: boolean }> }>;
};

function createLockClient(): LockClient {
  return new pg.Client({
    ...loadConfig(),
    application_name: 'gruenerator-master-jobs',
    // Notice a database host that went away without closing the connection.
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });
}

export interface MasterJobLockOptions {
  /** Called once, when this process holds the lock. */
  onAcquired: () => void;
  /**
   * The connection is gone and with it the lock, so another process may already be
   * running the jobs. They cannot be paused: the process has to end.
   */
  onLost: () => void;
  createClient?: () => LockClient;
  retryMs?: number;
}

/** Waits for the lock for as long as it takes, then resolves once it is lost again. */
export async function holdMasterJobLock({
  onAcquired,
  onLost,
  createClient = createLockClient,
  retryMs = RETRY_MS,
}: MasterJobLockOptions): Promise<void> {
  for (;;) {
    const client = createClient();
    const closed = new Promise<void>((resolve) => client.once('end', () => resolve()));
    // Without a listener a dropped connection would be an uncaught exception.
    client.on('error', (error: Error) => log.warn(`Lock connection failed: ${error.message}`));

    try {
      await client.connect();
      if (!(await tryLock(client))) {
        log.info('Another process runs the master jobs, standing by');
        do await sleep(retryMs);
        while (!(await tryLock(client)));
      }
    } catch (error) {
      log.warn(`No lock for the master jobs yet: ${(error as Error).message}`);
      await client.end().catch(() => {});
      await sleep(retryMs);
      continue;
    }

    log.info('This process runs the master jobs');
    onAcquired();
    await closed;
    log.error('Lost the lock for the master jobs');
    onLost();
    return;
  }
}

async function tryLock(client: LockClient): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT pg_try_advisory_lock(${MASTER_JOB_LOCK_ID}) AS acquired`
  );
  return rows[0]?.acquired === true;
}
