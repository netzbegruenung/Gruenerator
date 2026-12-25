/**
 * Hard-deletes every Terminumfrage 90 days after its last proposed day
 * (`SCHEDULE_POLL_KEEP_DAYS`), also out of the Papierkorb: the poll page
 * promises that date, and guests' names must not stay. The DELETE repeats the
 * condition, so a poll that got a new date in between stays.
 */
import { SCHEDULE_POLL_KEEP_DAYS } from '@gruenerator/contracts';

import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { berlinDay, shiftDay } from '../briefing/time.js';
import { deletePollEndedBefore, listPollsEndedBefore } from '../schedulePolls/pollRepository.js';

const log = createLogger('SchedulePollSweeper');

const INTERVAL_MS = 6 * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 7 * 60 * 1000;
/** Per tick; the rest is picked up by the next tick. */
const BATCH = 500;

export async function sweepSchedulePolls(now: Date = new Date()): Promise<number> {
  const day = shiftDay(berlinDay(now), -SCHEDULE_POLL_KEEP_DAYS);
  const ids = await listPollsEndedBefore(day, BATCH);
  let deleted = 0;
  for (const id of ids) {
    try {
      if (await deletePollEndedBefore(id, day)) deleted++;
    } catch (err: unknown) {
      reportBackgroundError(err, { job: 'schedule-poll-sweep', id });
    }
  }
  if (ids.length > 0) log.info(`last day before ${day}: deleted ${deleted} of ${ids.length}`);
  return deleted;
}

const worker = createIntervalWorker({
  name: 'SchedulePollSweeper',
  intervalMs: INTERVAL_MS,
  initialDelayMs: INITIAL_DELAY_MS,
  tick: async () => {
    await sweepSchedulePolls();
  },
});

export function startSchedulePollSweeper(): void {
  worker.start();
}
