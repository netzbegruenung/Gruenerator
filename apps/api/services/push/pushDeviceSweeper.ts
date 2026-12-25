/**
 * Deletes push registrations whose session has expired.
 *
 * Logout, revocation and account deletion remove the row through the CASCADE
 * on `push_devices.session_id`. An expired session does not: Better Auth keeps
 * the `ba_sessions` row until someone touches it, so the device row (token and
 * key) would stay forever for a person who never comes back. Delivery already
 * skips it (`pushDelivery.ts` checks `expires_at`); this sweep makes the
 * privacy policy's promise true — the registration is deleted once the session
 * ends (#6820).
 */
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('PushDeviceSweeper');

const INTERVAL_MS = 60 * 60 * 1000;
const INITIAL_DELAY_MS = 7 * 60 * 1000;

export async function sweepExpiredPushDevices(): Promise<number> {
  const rows = await getPostgresInstance().query(
    `DELETE FROM push_devices pd
     USING ba_sessions s
     WHERE s.id = pd.session_id AND s.expires_at <= now()
     RETURNING pd.id`
  );
  if (rows.length > 0) log.info(`Removed ${rows.length} push device(s) with expired session`);
  return rows.length;
}

const worker = createIntervalWorker({
  name: 'PushDeviceSweeper',
  intervalMs: INTERVAL_MS,
  initialDelayMs: INITIAL_DELAY_MS,
  tick: async () => {
    await sweepExpiredPushDevices();
  },
});

export function startPushDeviceSweeper(): void {
  worker.start();
}
