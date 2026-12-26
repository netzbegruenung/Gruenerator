/**
 * Hard-deletes support threads 12 months after they were resolved, with their
 * messages and screenshots. The privacy policy names this period. Open threads
 * have no limit, and reopening one clears `resolved_at`, so the period restarts.
 */
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { deleteExpiredThreads } from '../support/supportService.js';

const log = createLogger('SupportThreadSweeper');

const INTERVAL_MS = 24 * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 9 * 60 * 1000;

const worker = createIntervalWorker({
  name: 'SupportThreadSweeper',
  intervalMs: INTERVAL_MS,
  initialDelayMs: INITIAL_DELAY_MS,
  tick: async () => {
    const deleted = await deleteExpiredThreads();
    if (deleted > 0) log.info(`deleted ${deleted} threads past the retention period`);
  },
});

export function startSupportThreadSweeper(): void {
  worker.start();
}
