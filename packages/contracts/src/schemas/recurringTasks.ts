/**
 * EXPERIMENTAL — Zod schemas for standalone recurring agent tasks
 * ("Wiederkehrende Aufgabe"). Source of truth for the /api/recurring-tasks
 * request/response shapes; mirrors recurringTasksContractRouter.ts.
 *
 * A recurring task runs an agent (referenced by identifier) on a schedule and
 * delivers the result to the user. Unlike board schedules it is NOT board/card
 * scoped. Recurrence reuses `scheduleRecurrenceSchema` (structured ↔ RRULE on the
 * backend) so the boundary stays fully typed.
 */
import { z } from 'zod';

import { scheduleRecurrenceSchema } from './boardSchedules.js';

// ── Closed sets ──────────────────────────────────────────────────────────────

/** Where a run's result is delivered. Mirrors RecurringTaskDelivery in the schema. */
export const recurringTaskDeliverySchema = z.enum(['document', 'summary', 'thread']);
export type RecurringTaskDelivery = z.infer<typeof recurringTaskDeliverySchema>;

/** 'running' seit #3221: der Lauf wird beim Claim angelegt, nicht erst am Ende. */
export const recurringTaskRunStatusSchema = z.enum(['running', 'completed', 'empty', 'failed']);
export type RecurringTaskRunStatus = z.infer<typeof recurringTaskRunStatusSchema>;

// ── Response item ──────────────────────────────────────────────────────────────

export const recurringTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  instruction: z.string(),
  /** Agent to run (own / group / system). Null → the default universal agent. */
  agentIdentifier: z.string().nullable(),
  /** Projekt, dessen Anweisungen und Wissen im Lauf gelten. Null → ohne Projekt. */
  groupId: z.string().nullable(),
  delivery: recurringTaskDeliverySchema,
  /** Whether a completed run additionally notifies the user by email. */
  emailNotify: z.boolean(),
  /**
   * Opt-in for background writes: when true, create-type confirm actions
   * (e.g. `boards_tasks` add_card) execute directly in the headless run
   * instead of being refused for lack of a confirmable thread. Deletes,
   * shares and publishes stay refused. Additiv — ältere Clients sehen false.
   */
  allowWrites: z.boolean().optional(),
  recurrence: scheduleRecurrenceSchema,
  timezone: z.string(),
  enabled: z.boolean(),
  locale: z.string(),
  nextRunAt: z.string(),
  lastRunAt: z.string().nullable(),
  /** Gesetzt, wenn die Aufgabe sich selbst abgeschaltet hat (#3221). */
  pausedReason: z.enum(['auto_failures']).nullable(),
  /**
   * Optionales Ende (ISO-Zeitpunkt): ein Lauf, der danach läge, findet nicht
   * mehr statt, die Aufgabe schaltet sich ab. Additiv — ältere Clients kennen
   * das Feld nicht und sehen eine abgeschaltete Aufgabe.
   */
  endsAt: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type RecurringTask = z.infer<typeof recurringTaskSchema>;

// ── Request bodies ───────────────────────────────────────────────────────────

/** Cap of a task's instruction — shared with the builders. */
export const MAX_RECURRING_TASK_INSTRUCTION = 4000;

export const createRecurringTaskBodySchema = z.object({
  title: z.string().min(1).max(120),
  instruction: z.string().min(1).max(MAX_RECURRING_TASK_INSTRUCTION),
  agentIdentifier: z.string().max(64).nullish(),
  groupId: z.string().uuid().nullish(),
  delivery: recurringTaskDeliverySchema.default('document'),
  emailNotify: z.boolean().default(true),
  /** Background runs may execute create-type writes directly (default: refuse). */
  allowWrites: z.boolean().default(false),
  recurrence: scheduleRecurrenceSchema,
  timezone: z.string().min(1).default('Europe/Berlin'),
  locale: z.string().default('de-DE'),
  enabled: z.boolean().default(true),
  /** Letzter möglicher Lauf (ISO mit Zeitzone); null/fehlt → läuft unbegrenzt. */
  endsAt: z
    .string()
    .datetime({ offset: true })
    .refine((v) => Date.parse(v) > Date.now(), { message: 'Das Ende muss in der Zukunft liegen.' })
    .nullish(),
});
export type CreateRecurringTaskBody = z.infer<typeof createRecurringTaskBodySchema>;

/** PATCH: every field optional (enable/disable or edit an existing task). */
export const updateRecurringTaskBodySchema = createRecurringTaskBodySchema.partial();
export type UpdateRecurringTaskBody = z.infer<typeof updateRecurringTaskBodySchema>;

// ── Run history ────────────────────────────────────────────────────────────────

/**
 * Verdict of the per-run self-check (#3221). A MEASUREMENT, not a gate: the
 * result is delivered no matter what it says, because nobody is at the run to
 * act on a withheld one. Null on runs from before the check existed and on runs
 * that were never checked (empty/failed).
 */
export const recurringRunVerdictSchema = z.object({
  ok: z.boolean(),
  /** Why the check complained. Only a hint present triggers the repair round. */
  hint: z.string().optional(),
  /** True → the delivered text is the revised draft; false → the repair round
   *  itself failed and the first draft shipped. */
  repaired: z.boolean().optional(),
});
export type RecurringRunVerdict = z.infer<typeof recurringRunVerdictSchema>;

export const recurringTaskRunSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  status: recurringTaskRunStatusSchema,
  resultsSummary: z.string().nullable(),
  resultUrl: z.string().nullable(),
  error: z.string().nullable(),
  /** Wall-clock duration of the run. Null on rows written before it was kept. */
  durationMs: z.number().nullable(),
  verdict: recurringRunVerdictSchema.nullable(),
  /** Gesetzt beim Claim; null bei Läufen von vor der Lease-Einführung. */
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type RecurringTaskRun = z.infer<typeof recurringTaskRunSchema>;

// ── Response wrappers ──────────────────────────────────────────────────────────

export const recurringTasksListResponseSchema = z.object({
  success: z.boolean(),
  tasks: z.array(recurringTaskSchema),
});

export const recurringTaskItemResponseSchema = z.object({
  success: z.boolean(),
  task: recurringTaskSchema,
});

export const recurringTaskRunsResponseSchema = z.object({
  success: z.boolean(),
  runs: z.array(recurringTaskRunSchema),
});

export const recurringTaskDeleteResponseSchema = z.object({
  success: z.boolean(),
});

export const recurringTaskErrorResponseSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});
