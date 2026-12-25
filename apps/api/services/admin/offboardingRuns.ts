/**
 * Offboarding-Läufe aus dem Admin-Panel: starten und auflisten.
 *
 * Ein Lauf dauert so lange, wie die Grüne-API Personen liefert. Gestartet wird
 * er deshalb im Hintergrund; die Zeile in `offboarding_runs` ist zugleich die
 * Sperre (höchstens ein Lauf mit `running`, partieller Unique-Index) und das
 * Protokoll, das der Tab abfragt. Gespeichert werden nur Zahlen.
 */
import { type OffboardingRun } from '@gruenerator/contracts';
import { and, desc, eq, lt, sql } from 'drizzle-orm';

import { offboardingRuns, profiles, type OffboardingRunRow } from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { createLogger } from '../../utils/logger.js';
import { isUniqueViolation } from '../trash/ownedRowTrash.js';

import { OffboardingService } from './OffboardingService.js';

const log = createLogger('offboardingRuns');

const LIST_LIMIT = 50;
/** Ein Lauf, der länger auf `running` steht, gilt als abgebrochen (Prozess neu gestartet). */
const STALE_AFTER = '2 hours';

export class OffboardingAlreadyRunningError extends Error {
  constructor() {
    super('Es läuft bereits ein Offboarding.');
  }
}

function toRun(row: OffboardingRunRow, startedBy: string | null): OffboardingRun {
  return {
    id: row.id,
    status: row.status,
    startedBy,
    deleted: row.deleted,
    anonymized: row.anonymized,
    notFound: row.not_found,
    failed: row.failed,
    retriesProcessed: row.retries_processed,
    errorMessage: row.error_message,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export async function listOffboardingRuns(): Promise<OffboardingRun[]> {
  const rows = await getDrizzleInstance()
    .select({ run: offboardingRuns, startedBy: profiles.display_name })
    .from(offboardingRuns)
    .leftJoin(profiles, eq(profiles.id, offboardingRuns.started_by))
    .orderBy(desc(offboardingRuns.started_at))
    .limit(LIST_LIMIT);
  return rows.map((r) => toRun(r.run, r.startedBy ?? null));
}

async function finishRun(id: string, values: Partial<OffboardingRunRow>): Promise<void> {
  try {
    await getDrizzleInstance()
      .update(offboardingRuns)
      .set({ ...values, finished_at: new Date().toISOString() })
      .where(eq(offboardingRuns.id, id));
  } catch (error) {
    log.error(`Could not record the end of offboarding run ${id}:`, error);
  }
}

async function execute(id: string): Promise<void> {
  try {
    const result = await new OffboardingService().runOffboarding();
    await finishRun(id, {
      status: result.success ? 'success' : 'failed',
      deleted: result.deleted,
      anonymized: result.anonymized,
      not_found: result.notFound,
      failed: result.failed,
      retries_processed: result.retriesProcessed,
      error_message: result.success
        ? null
        : 'Nicht alle Ergebnisse konnten an die Grüne-API gemeldet werden; sie werden beim nächsten Lauf erneut gemeldet.',
    });
  } catch (error) {
    log.error(`Offboarding run ${id} failed:`, error);
    await finishRun(id, {
      status: 'failed',
      error_message: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Startet einen Lauf und kehrt sofort zurück. Wirft, wenn die Zugangsdaten
 * fehlen ({@link OffboardingService.validateConfig}) oder schon ein Lauf läuft.
 */
export async function startOffboardingRun(adminId: string): Promise<OffboardingRun> {
  OffboardingService.validateConfig();
  const db = getDrizzleInstance();

  await db
    .update(offboardingRuns)
    .set({
      status: 'failed',
      error_message: 'Abgebrochen: der Lauf hat nicht zu Ende gemeldet (Neustart der API?).',
      finished_at: new Date().toISOString(),
    })
    .where(
      and(
        eq(offboardingRuns.status, 'running'),
        lt(offboardingRuns.started_at, sql`now() - ${STALE_AFTER}::interval`)
      )
    );

  let row: OffboardingRunRow | undefined;
  try {
    [row] = await db
      .insert(offboardingRuns)
      .values({ status: 'running', started_by: adminId })
      .returning();
  } catch (error) {
    if (isUniqueViolation(error)) throw new OffboardingAlreadyRunningError();
    throw error;
  }
  if (!row) throw new Error('Offboarding run could not be recorded');

  log.info(`Offboarding run ${row.id} started by ${adminId}`);
  void execute(row.id);
  return toRun(row, null);
}
