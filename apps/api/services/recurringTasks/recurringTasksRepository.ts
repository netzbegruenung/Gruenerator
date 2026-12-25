/**
 * EXPERIMENTAL — CRUD + due-claim for standalone recurring agent tasks
 * (recurring_tasks). Not board-scoped: a task references an agent by identifier
 * and delivers its result to the user directly (see recurringTaskRunner).
 *
 * Owner-scoped like userAgentsRepository; the recurrence↔RRULE + next-run math is
 * reused from boards/scheduleRecurrence.ts, and the cluster-safe due-claim mirrors
 * boardScheduleService.claimAndEnqueueDueSchedules (FOR UPDATE SKIP LOCKED).
 */
import {
  type CreateRecurringTaskBody,
  type RecurringTask as ApiRecurringTask,
  type RecurringTaskRun as ApiRecurringTaskRun,
  type ScheduleRecurrence,
  type UpdateRecurringTaskBody,
} from '@gruenerator/contracts';

import {
  type RecurringTask,
  type RecurringTaskRun,
  type RecurringTaskRunStatus,
} from '../../database/schema/recurringTasks.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import {
  computeNextRun,
  recurrenceToRRuleString,
  rruleStringToRecurrence,
  withRecurrenceDefaults,
} from '../boards/scheduleRecurrence.js';
import { deleteTrashedRow, isRowId, type OwnedTrashTable } from '../trash/ownedRowTrash.js';

import { nextRunBeforeEnd } from './recurringEnd.js';

const db = getPostgresInstance();

/** Map a DB row to the typed API shape (recurrence parsed back from the RRULE). */
export function toApiTask(row: RecurringTask): ApiRecurringTask {
  return {
    id: row.id,
    title: row.title,
    instruction: row.instruction,
    agentIdentifier: row.agent_identifier,
    groupId: row.group_id ?? null,
    delivery: row.delivery,
    emailNotify: row.email_notify,
    allowWrites: row.allow_writes,
    continueThread: row.continue_thread,
    recurrence: rruleStringToRecurrence(row.rrule),
    timezone: row.timezone,
    enabled: row.enabled,
    locale: row.locale,
    nextRunAt: row.next_run_at.toISOString(),
    lastRunAt: row.last_run_at ? row.last_run_at.toISOString() : null,
    pausedReason: row.paused_reason ?? null,
    endsAt: row.ends_at ? row.ends_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

/** Exported for tests: pure row → wire mapping, no database needed. */
export function toApiRun(row: RecurringTaskRun): ApiRecurringTaskRun {
  return {
    id: row.id,
    taskId: row.task_id,
    status: row.status,
    resultsSummary: row.results_summary,
    resultUrl: row.result_url,
    error: row.error,
    durationMs: row.duration_ms,
    // Written since #3221, so every row older than that carries null.
    verdict: row.verdict ?? null,
    startedAt: row.started_at ? row.started_at.toISOString() : null,
    finishedAt: row.finished_at ? row.finished_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

/** Resolve the stored RRULE + first fire instant from a structured recurrence. */
function resolveSchedule(
  recurrence: ScheduleRecurrence,
  timezone: string,
  endsAt: Date | null
): { rrule: string; nextRunAt: Date; fitsBeforeEnd: boolean } {
  const now = new Date();
  const withDefaults = withRecurrenceDefaults(recurrence, timezone, now);
  const nextRunAt = computeNextRun(withDefaults, timezone, now);
  return {
    rrule: recurrenceToRRuleString(withDefaults),
    nextRunAt,
    // Passt gar kein Lauf mehr vor das Ende, ist die Aufgabe von Anfang an fertig.
    fitsBeforeEnd: nextRunBeforeEnd(withDefaults, timezone, now, endsAt) !== null,
  };
}

export async function listRecurringTasks(userId: string): Promise<ApiRecurringTask[]> {
  const rows = await db.query<RecurringTask>(
    `SELECT * FROM recurring_tasks WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC`,
    [userId]
  );
  return rows.map(toApiTask);
}

export async function getRecurringTask(
  userId: string,
  id: string
): Promise<ApiRecurringTask | undefined> {
  const rows = await db.query<RecurringTask>(
    `SELECT * FROM recurring_tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL LIMIT 1`,
    [id, userId]
  );
  return rows[0] ? toApiTask(rows[0]) : undefined;
}

/** Owner-scoped raw row fetch (for the runner / run-now, which need the row id). */
export async function getRecurringTaskRow(
  userId: string,
  id: string
): Promise<RecurringTask | undefined> {
  const rows = await db.query<RecurringTask>(
    `SELECT * FROM recurring_tasks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL LIMIT 1`,
    [id, userId]
  );
  return rows[0];
}

export async function createRecurringTask(
  userId: string,
  body: CreateRecurringTaskBody
): Promise<ApiRecurringTask> {
  const endsAt = body.endsAt ? new Date(body.endsAt) : null;
  const { rrule, nextRunAt, fitsBeforeEnd } = resolveSchedule(
    body.recurrence,
    body.timezone,
    endsAt
  );
  const rows = await db.query<RecurringTask>(
    `INSERT INTO recurring_tasks
       (user_id, agent_identifier, title, instruction, delivery, email_notify, allow_writes, rrule, timezone, enabled, locale, next_run_at, group_id, ends_at, continue_thread)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     RETURNING *`,
    [
      userId,
      body.agentIdentifier ?? null,
      body.title,
      body.instruction,
      body.delivery,
      body.emailNotify,
      body.allowWrites ?? false,
      rrule,
      body.timezone,
      body.enabled && fitsBeforeEnd,
      body.locale,
      nextRunAt,
      body.groupId ?? null,
      endsAt,
      body.continueThread ?? false,
    ]
  );
  return toApiTask(rows[0]);
}

export async function updateRecurringTask(
  userId: string,
  id: string,
  body: UpdateRecurringTaskBody
): Promise<ApiRecurringTask | undefined> {
  const existing = await getRecurringTaskRow(userId, id);
  if (!existing) return undefined;

  // Recompute the RRULE + next fire only when recurrence or timezone changed.
  const timezone = body.timezone ?? existing.timezone;
  let rrule = existing.rrule;
  let nextRunAt = existing.next_run_at;
  const endsAt =
    body.endsAt !== undefined ? (body.endsAt ? new Date(body.endsAt) : null) : existing.ends_at;
  let enabled = body.enabled ?? existing.enabled;
  // Ein Ende (neu, geändert oder bestehend) verlangt frisch gerechnet: eine
  // beendete Aufgabe hat einen veralteten next_run_at, der sonst einmal feuerte.
  const reenabled = enabled && !existing.enabled && endsAt !== null;
  if (
    body.recurrence !== undefined ||
    body.timezone !== undefined ||
    body.endsAt !== undefined ||
    reenabled
  ) {
    const recurrence = body.recurrence ?? rruleStringToRecurrence(existing.rrule);
    const resolved = resolveSchedule(recurrence, timezone, endsAt);
    rrule = resolved.rrule;
    nextRunAt = resolved.nextRunAt;
    // Passt kein Lauf mehr vor das Ende, gilt die Aufgabe als beendet.
    if (!resolved.fitsBeforeEnd) enabled = false;
  }

  const rows = await db.query<RecurringTask>(
    `UPDATE recurring_tasks
        SET title = $3,
            instruction = $4,
            agent_identifier = $5,
            delivery = $6,
            timezone = $7,
            locale = $8,
            enabled = $9,
            -- Wer eine Aufgabe wieder AKTIVIERT, startet mit sauberer Weste.
            -- Ohne das bliebe der Zähler auf 3 stehen: der nächste einzelne
            -- Fehlschlag schaltete sie wieder ab (statt nach dreien), und das
            -- Banner „automatisch angehalten" verschwände nie wieder.
            --
            -- Das AND NOT enabled ist der Übergang aus→an: rechts vom
            -- Gleichheitszeichen liefert die Spalte den ALTEN Wert. Ohne diese
            -- Bedingung setzte JEDE Änderung an einer laufenden Aufgabe den
            -- Zähler zurück — ein über den Chat umbenannter Titel, der das
            -- Enabled-Flag gar nicht anfasst, löschte die Fehlerserie und
            -- hebelte damit die Drei-Schläge-Regel aus.
            consecutive_failure_count =
              CASE WHEN $9 AND NOT enabled THEN 0 ELSE consecutive_failure_count END,
            paused_reason = CASE WHEN $9 AND NOT enabled THEN NULL ELSE paused_reason END,
            rrule = $10,
            next_run_at = $11,
            email_notify = $12,
            group_id = $13,
            ends_at = $14,
            allow_writes = $15,
            continue_thread = $16,
            updated_at = now()
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
      RETURNING *`,
    [
      id,
      userId,
      body.title ?? existing.title,
      body.instruction ?? existing.instruction,
      body.agentIdentifier !== undefined ? body.agentIdentifier : existing.agent_identifier,
      body.delivery ?? existing.delivery,
      timezone,
      body.locale ?? existing.locale,
      enabled,
      rrule,
      nextRunAt,
      body.emailNotify ?? existing.email_notify,
      body.groupId !== undefined ? body.groupId : existing.group_id,
      endsAt,
      body.allowWrites ?? existing.allow_writes,
      body.continueThread ?? existing.continue_thread,
    ]
  );
  return rows[0] ? toApiTask(rows[0]) : undefined;
}

/**
 * Move a Wiederkehrende Aufgabe to the Papierkorb: only `deleted_at` is set.
 * The worker's due query skips it, so it does not fire while trashed; its
 * runs stay until the purge. Owner only — the check restore and purge-now ask.
 */
export async function deleteRecurringTask(userId: string, id: string): Promise<boolean> {
  if (!isRowId(id)) return false;
  const rows = await db.query<{ id: string }>(
    `UPDATE recurring_tasks SET deleted_at = now()
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
      RETURNING id`,
    [id, userId]
  );
  return rows.length > 0;
}

export const RECURRING_TASK_TRASH: OwnedTrashTable = {
  table: 'recurring_tasks',
  columns: 'id, title',
};

/**
 * Hard-delete a trashed task; `recurring_task_runs` cascades. A restore keeps
 * the old `next_run_at`, so a task whose slot passed while trashed fires once
 * on the next tick — the same catch-up a re-enabled task gets.
 */
export async function purgeRecurringTask(id: string, cutoff: Date | null): Promise<boolean> {
  return (await deleteTrashedRow(RECURRING_TASK_TRASH, id, cutoff)) !== null;
}

export async function listRecurringTaskRuns(
  userId: string,
  taskId: string,
  limit = 20
): Promise<ApiRecurringTaskRun[]> {
  const rows = await db.query<RecurringTaskRun>(
    `SELECT r.* FROM recurring_task_runs r
       JOIN recurring_tasks t ON t.id = r.task_id
      WHERE r.task_id = $1 AND t.user_id = $2 AND t.deleted_at IS NULL
      ORDER BY r.created_at DESC
      LIMIT $3`,
    [taskId, userId, limit]
  );
  return rows.map(toApiRun);
}

// ── Runner-facing helpers (no owner scope — called by the trusted worker) ──────

/**
 * Claim every task whose next_run_at has passed. Cluster-safe: the claim advances
 * next_run_at inside a `FOR UPDATE SKIP LOCKED` transaction so two nodes never fire
 * the same task. Returns the claimed rows for the runner to execute after commit.
 */
export async function claimDueRecurringTasks(
  limit = 5
): Promise<Array<{ task: RecurringTask; runId: string }>> {
  return db.transaction(async (client) => {
    const due = (await db.transactionQuery(
      client,
      `SELECT * FROM recurring_tasks
        WHERE enabled = TRUE AND next_run_at <= now() AND deleted_at IS NULL
          -- Archiviertes Projekt = Aufgabe pausiert (#5951). Nicht vorgerückt:
          -- nach „Wiederherstellen" läuft eine überfällige Aufgabe einmal nach.
          AND NOT EXISTS (
            SELECT 1 FROM groups ag
             WHERE ag.id = recurring_tasks.group_id
               AND ag.archived_at IS NOT NULL AND ag.deleted_at IS NULL
          )
        ORDER BY next_run_at
        FOR UPDATE SKIP LOCKED
        LIMIT $1`,
      [limit]
    )) as unknown as RecurringTask[];

    const claimed: Array<{ task: RecurringTask; runId: string }> = [];
    for (const row of due) {
      // ERST den Lauf-Slot holen, dann erst den Zeitplan vorrücken. Die Zeile
      // entsteht damit vor dem Lauf: stirbt der Prozess mittendrin, ist der Lauf
      // trotzdem sichtbar und der Wächter kann ihn abräumen.
      //
      // Läuft für die Aufgabe schon einer (Handlauf), greift der partielle
      // Unique-Index und wir lassen `next_run_at` STEHEN — der nächste Tick
      // versucht es erneut. Würde hier vorgerückt, wäre diese Ausführung still
      // verloren, obwohl sie nie stattgefunden hat.
      const inserted = (await db.transactionQuery(
        client,
        `INSERT INTO recurring_task_runs (task_id, status, started_at)
         VALUES ($1, 'running', now())
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [row.id]
      )) as unknown as Array<{ id: string }>;
      const runId = inserted[0]?.id;
      if (!runId) continue;

      const recurrence = rruleStringToRecurrence(row.rrule);
      // Mit `ends_at`: passt nach diesem Lauf keiner mehr davor, war es der
      // letzte. Die Aufgabe schaltet sich ab (`enabled = FALSE`, kein
      // `paused_reason` — kein Fehler, kein „automatisch angehalten"-Banner);
      // `next_run_at` bleibt stehen, die Spalte ist NOT NULL.
      const nextRunAt = nextRunBeforeEnd(recurrence, row.timezone, new Date(), row.ends_at);
      await db.transactionQuery(
        client,
        `UPDATE recurring_tasks
            SET next_run_at = COALESCE($2, next_run_at),
                enabled = enabled AND $2 IS NOT NULL,
                last_run_at = now(), updated_at = now()
          WHERE id = $1`,
        [row.id, nextRunAt]
      );
      claimed.push({ task: row, runId });
    }
    return claimed;
  });
}

/** Startet einen Lauf von Hand. `null` ⇒ für diese Aufgabe läuft schon einer. */
export async function startManualRecurringRun(taskId: string): Promise<string | null> {
  const rows = await db.query<{ id: string }>(
    `INSERT INTO recurring_task_runs (task_id, status, started_at)
     VALUES ($1, 'running', now())
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [taskId]
  );
  return rows[0]?.id ?? null;
}

/**
 * Räumt Läufe ab, deren Frist abgelaufen ist — der einzige Weg, auf dem ein
 * abgestürzter Lauf je einen Endstatus bekommt. Die Frist deckt zwei volle
 * Loop-Läufe (Erstversuch + Reparatur) samt Prüfung und Zustellung.
 */
export async function sweepStaleRecurringRuns(staleMinutes = 20): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `UPDATE recurring_task_runs
        SET status = 'failed',
            error = 'Lauf abgebrochen: der Dienst wurde neu gestartet, während er lief.',
            finished_at = now()
      WHERE status = 'running'
        AND started_at < now() - make_interval(mins => $1)
      RETURNING id`,
    [staleMinutes]
  );
  return rows.length;
}

/** Fetch a task row by id without owner scoping (trusted worker path). */
export async function getRecurringTaskById(id: string): Promise<RecurringTask | undefined> {
  const rows = await db.query<RecurringTask>(
    `SELECT * FROM recurring_tasks WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
    [id]
  );
  return rows[0];
}

/**
 * Schliesst den beim Claim angelegten Lauf ab. Kein INSERT mehr: die Zeile
 * existiert bereits als 'running', sonst wäre der Absturz unsichtbar.
 */
export async function finishRecurringTaskRun(params: {
  runId: string;
  status: Exclude<RecurringTaskRunStatus, 'running'>;
  resultsSummary?: string | null;
  resultUrl?: string | null;
  error?: string | null;
  durationMs?: number | null;
  /** Verdikt der Ergebnis-Prüfung (#3221) — Messwert, kein Gate. */
  verdict?: { ok: boolean; hint?: string; repaired?: boolean } | null;
}): Promise<void> {
  await db.query(
    `UPDATE recurring_task_runs
        SET status = $2, results_summary = $3, result_url = $4, error = $5,
            duration_ms = $6, verdict = $7, finished_at = now()
      WHERE id = $1`,
    [
      params.runId,
      params.status,
      params.resultsSummary ?? null,
      params.resultUrl ?? null,
      params.error ?? null,
      params.durationMs ?? null,
      params.verdict != null ? JSON.stringify(params.verdict) : null,
    ]
  );
}

/**
 * Zählt Fehlschläge in Folge und schaltet die Aufgabe nach `limit` ab.
 * Gibt zurück, ob dieser Lauf die Abschaltung ausgelöst hat — der Runner
 * benachrichtigt dann genau einmal.
 */
export async function bumpRecurringFailureCount(
  taskId: string,
  limit = 3
): Promise<{ count: number; paused: boolean }> {
  const rows = await db.query<{ consecutive_failure_count: number; enabled: boolean }>(
    `UPDATE recurring_tasks
        SET consecutive_failure_count = consecutive_failure_count + 1,
            -- Abschalten im selben Schritt: zwei Anweisungen könnten sich
            -- zwischen zwei Knoten überholen und zweimal benachrichtigen.
            enabled = CASE WHEN consecutive_failure_count + 1 >= $2 THEN FALSE ELSE enabled END,
            paused_reason = CASE
              WHEN consecutive_failure_count + 1 >= $2 THEN 'auto_failures'
              ELSE paused_reason END,
            updated_at = now()
      WHERE id = $1
      RETURNING consecutive_failure_count, enabled`,
    [taskId, limit]
  );
  const row = rows[0];
  if (!row) return { count: 0, paused: false };
  // `>=`, nicht `===`: bei einem Zähler, der aus irgendeinem Grund über das
  // Limit hinausgelaufen ist, meldete die Gleichheitsprüfung „nicht pausiert"
  // und der Runner schickte die gewöhnliche Fehlschlag-Meldung, während die
  // Aufgabe still abgeschaltet wurde.
  return { count: row.consecutive_failure_count, paused: row.consecutive_failure_count >= limit };
}

/** Ein gelungener oder leerer Lauf beendet die Fehlerserie. */
export async function resetRecurringFailureCount(taskId: string): Promise<void> {
  await db.query(
    `UPDATE recurring_tasks SET consecutive_failure_count = 0 WHERE id = $1 AND consecutive_failure_count <> 0`,
    [taskId]
  );
}

/** Bump / reset the empty-suppression counter after a run. */
export async function setConsecutiveEmptyCount(taskId: string, value: number): Promise<void> {
  await db.query(`UPDATE recurring_tasks SET consecutive_empty_count = $2 WHERE id = $1`, [
    taskId,
    value,
  ]);
}
