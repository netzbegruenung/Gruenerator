/**
 * Hard-deletes every „Temporärer Chat" 24 hours after its last message.
 *
 * Unlike the Papierkorb purge this one really deletes, from the first deploy:
 * the deletion IS the feature, and there is no Papierkorb to restore from.
 * The time is the newest message, not `updated_at` (a trigger lifts that on
 * every UPDATE). The DELETE repeats the condition, so a thread that got a new
 * message between listing and deleting stays.
 */
import {
  listExpiredTemporaryThreads,
  purgeTemporaryThread,
} from '../../routes/chat/services/threadTrashService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';

const log = createLogger('TemporaryThreadSweeper');

export const TEMPORARY_THREAD_TTL_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MS = 60 * 60 * 1000;
const INITIAL_DELAY_MS = 5 * 60 * 1000;
/** Per tick; the rest is picked up by the next tick. */
const BATCH = 500;

export interface SweepReport {
  found: number;
  deleted: number;
  failed: number;
}

export async function sweepTemporaryThreads(now: Date = new Date()): Promise<SweepReport> {
  const cutoff = new Date(now.getTime() - TEMPORARY_THREAD_TTL_MS);
  const ids = await listExpiredTemporaryThreads(cutoff, BATCH);
  const report: SweepReport = { found: ids.length, deleted: 0, failed: 0 };
  for (const id of ids) {
    try {
      if (await purgeTemporaryThread(id, cutoff)) report.deleted++;
    } catch (err: unknown) {
      report.failed++;
      reportBackgroundError(err, { job: 'temporary-thread-sweep', id });
    }
  }
  if (report.found > 0) {
    log.info(
      `Stichtag ${cutoff.toISOString()} — gefunden/gelöscht/fehlgeschlagen: ` +
        `${report.found}/${report.deleted}/${report.failed}`
    );
  }
  return report;
}

const worker = createIntervalWorker({
  name: 'TemporaryThreadSweeper',
  intervalMs: INTERVAL_MS,
  initialDelayMs: INITIAL_DELAY_MS,
  tick: async () => {
    await sweepTemporaryThreads();
  },
});

export function startTemporaryThreadSweeper(): void {
  worker.start();
}
