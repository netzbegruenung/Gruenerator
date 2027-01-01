/**
 * Drains uploaded documents into the vector index.
 *
 * The `documents` table *is* the queue — `status='uploaded'` is the pending
 * state. A separate job table would mean writing the same fact twice and
 * drifting exactly the way `document_count` drifted.
 *
 * Claiming follows the pattern the board-agent and schedule workers already
 * use (`FOR UPDATE SKIP LOCKED`), so running this in every cluster worker is
 * safe and parallel OCR is a throughput win rather than a race.
 *
 * What this fixes beyond throughput: before, ingestion was a fire-and-forget
 * promise started when documents were attached to a notebook. A deploy in the
 * middle of a run left the row on `processing` forever, and a wizard the user
 * abandoned left it on `uploaded` forever. Both are now reclaimed by the stale
 * sweep below.
 */
import { runsJob } from '../../../config/backgroundJobs.js';
import { env } from '../../../config/env.js';
import { CURRENT_PRODUCT } from '../../../config/product.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../../utils/intervalWorker.js';
import { createLogger } from '../../../utils/logger.js';
import { reportBackgroundError } from '../../../utils/reportBackgroundError.js';
import { getQdrantDocumentService } from '../DocumentSearchService/index.js';
import { getPostgresDocumentService } from '../PostgresDocumentService/index.js';

import { processUploadedDocument } from './fileProcessing.js';

const log = createLogger('DocumentIngest');

/**
 * How long a document may sit in `processing` without any sign of life before
 * we assume the worker that claimed it died. Generous: OCR of a large scanned
 * PDF plus embedding can run for several minutes, and reclaiming a run that is
 * still alive wastes an expensive pipeline.
 */
const STALE_PROCESSING_MS = 20 * 60 * 1000;

/**
 * "Last sign of life" for a row in `processing`.
 *
 * NOT plain `processing_started_at`: that column arrived with this feature, so
 * every row already stuck in `processing` from before the migration has it as
 * NULL — and `NULL < NOW() - interval` is NULL, i.e. never true. Comparing it
 * directly would silently exclude exactly the stranded backlog this worker
 * exists to rescue. Postgres' GREATEST ignores NULL operands, so those rows
 * fall back to `updated_at`.
 *
 * Using GREATEST rather than COALESCE also buys a heartbeat: a BEFORE UPDATE
 * trigger keeps `updated_at` current, and the pipeline writes its stage into
 * the row as it goes, so a long-but-live run keeps renewing its own lease
 * instead of being reclaimed at the 20-minute mark. A freshly inserted row
 * (saveDocumentMetadata defaults to `processing`) is likewise protected: its
 * `updated_at` is now, so a synchronous upload in flight is never stolen.
 */
const LAST_ACTIVITY_SQL = 'GREATEST(processing_started_at, updated_at)';

/** Die Zeile kam über „Neu indexieren" und war vorher durchsuchbar. */
const PREV_SEARCHABLE_SQL =
  "(jsonb_typeof(metadata) = 'object' AND metadata->>'reindex_prev_searchable' = 'true')";

/** Give up after this many claims so a poison document cannot loop forever. */
const MAX_ATTEMPTS = 3;

const TICK_INTERVAL_MS = 15_000;

/** Bounds one tick so a large backlog cannot starve the interval. */
const MAX_PER_TICK = 25;

interface ClaimedDocument {
  id: string;
  user_id: string;
  ingest_retries: number;
}

/**
 * Mark documents that burned through their attempts as failed. Without this a
 * document that crashes the pipeline every time would be re-claimed forever and
 * the user would never learn why it stays unsearchable.
 */
async function failExhaustedDocuments(): Promise<number> {
  const postgres = getPostgresInstance();
  const rows = (await postgres.query(
    // Ein Neu-Indexieren einer vorher durchsuchbaren Quelle fällt auf die alte
    // Fassung zurück, statt eine funktionierende Quelle als kaputt zu melden;
    // die Markierungen des Laufs gehen in jedem Fall weg. (SET sieht die ALTE
    // Zeile — beide Ausdrücke lesen denselben Vorzustand.)
    `UPDATE documents
        SET status = CASE WHEN ${PREV_SEARCHABLE_SQL} THEN 'completed'
                          ELSE 'failed' END,
            metadata = (
              CASE WHEN jsonb_typeof(metadata) = 'object'
                   THEN metadata - ARRAY['reindex_origin', 'queued_at', 'reindex_prev_searchable']
                   ELSE COALESCE(metadata, '{}'::jsonb)
              END
            ) || jsonb_build_object(
              'processing_error',
              CASE WHEN ${PREV_SEARCHABLE_SQL}
                   THEN 'Neu indexieren wurde mehrfach abgebrochen. Die bisherige Fassung bleibt durchsuchbar.'
                   ELSE 'Die Verarbeitung wurde mehrfach abgebrochen. Bitte lade die Datei erneut hoch.'
              END
            )
      WHERE status = 'processing'
        AND processing_attempts >= $1
        AND ${LAST_ACTIVITY_SQL} < NOW() - ($2::text || ' milliseconds')::interval
      RETURNING id`,
    [MAX_ATTEMPTS, String(STALE_PROCESSING_MS)]
  )) as Array<{ id: string }>;

  if (rows.length > 0) {
    log.error(
      `${rows.length} Dokument(e) nach ${MAX_ATTEMPTS} Versuchen aufgegeben: ${rows
        .map((r) => r.id)
        .join(', ')}`
    );
  }
  return rows.length;
}

/**
 * Atomically take ownership of one document. Picks up fresh uploads and rows
 * abandoned mid-flight by a dead process alike — the second case is what makes
 * a deploy during ingestion survivable.
 */
async function claimNextDocument(): Promise<ClaimedDocument | null> {
  const postgres = getPostgresInstance();
  const rows = (await postgres.query(
    `UPDATE documents
        SET status = 'processing',
            processing_started_at = NOW(),
            processing_attempts = COALESCE(processing_attempts, 0) + 1
      WHERE id = (
        SELECT id
          FROM documents
         WHERE deleted_at IS NULL
           AND (
                 status = 'uploaded'
                 OR (
                   status = 'processing'
                   AND ${LAST_ACTIVITY_SQL} < NOW() - ($1::text || ' milliseconds')::interval
                 )
               )
           AND COALESCE(processing_attempts, 0) < $2
           -- Nach einem Anbieter-Ausfall wartet die Zeile bis retry_after
           -- (ingestRetry.ts).
           AND COALESCE((metadata->>'retry_after')::timestamptz, '-infinity') <= NOW()
         -- Ein neu indexiertes Dokument stellt sich hinten an (queued_at),
         -- statt mit seinem alten created_at frische Uploads zu überholen.
         ORDER BY COALESCE((metadata->>'queued_at')::timestamptz, created_at)
           FOR UPDATE SKIP LOCKED
         LIMIT 1
      )
      RETURNING id, user_id, COALESCE((metadata->>'ingest_retries')::int, 0) AS ingest_retries`,
    [String(STALE_PROCESSING_MS), MAX_ATTEMPTS]
  )) as ClaimedDocument[];

  return rows[0] ?? null;
}

let draining = false;

/**
 * Process claimed documents until the queue runs dry. Re-entrant by design:
 * a second call while a drain is in flight returns immediately, because the
 * running drain will pick up whatever was just enqueued.
 */
export async function drainIngestQueue(): Promise<number> {
  if (draining) return 0;
  draining = true;

  let processed = 0;
  try {
    await failExhaustedDocuments();

    const pgDocService = getPostgresDocumentService();
    const qdrantDocService = getQdrantDocumentService();

    while (processed < MAX_PER_TICK) {
      const claimed = await claimNextDocument();
      if (!claimed) break;

      processed++;
      try {
        await processUploadedDocument(pgDocService, qdrantDocService, claimed.id, claimed.user_id, {
          ingestRetries: claimed.ingest_retries,
        });
      } catch (err) {
        // processUploadedDocument already writes status='failed' plus the
        // reason; reporting keeps the failure visible in Sentry as well.
        reportBackgroundError(err, {
          job: 'document-ingest',
          docId: claimed.id,
          userId: claimed.user_id,
        });
      }
    }
  } finally {
    draining = false;
  }

  if (processed > 0) log.info(`${processed} Dokument(e) verarbeitet`);
  return processed;
}

/**
 * Nudge the worker after an upload so the user does not wait for the next tick.
 * Fire-and-forget on purpose: the caller is an HTTP handler that must return
 * immediately, and a missed kick only costs one interval of latency.
 *
 * In role `web` the kick does nothing: OCR and embedding belong to the `jobs`
 * process, whose next tick finds the row.
 */
export function kickIngestWorker(): void {
  if (!runsJob(env.PROCESS_ROLE, CURRENT_PRODUCT, 'documentIngest')) return;
  void drainIngestQueue().catch((err) => {
    reportBackgroundError(err, { job: 'document-ingest-kick' });
  });
}

const worker = createIntervalWorker({
  name: 'DocumentIngest',
  intervalMs: TICK_INTERVAL_MS,
  tick: async () => {
    await drainIngestQueue();
  },
});

export function startDocumentIngestWorker(): void {
  worker.start();
}

export function stopDocumentIngestWorker(): void {
  worker.stop();
}
