/**
 * Admin view of the content sync: findings, run history and the mail switch.
 * Mirrors apps/api/routes/admin/adminContentSyncContractRouter.ts.
 */
import { z } from 'zod';

import { contentSyncSourceSchema } from './contentSync.js';

export const contentSyncRunStatusSchema = z.enum(['success', 'failed']);
export type ContentSyncRunStatus = z.infer<typeof contentSyncRunStatusSchema>;

/**
 * One source inside a run. A Landesverband run covers several sources (party,
 * Fraktion, Beschlüsse …); summed into one row, a single source that silently
 * returns nothing disappears — that is how the Bayern relaunch went unnoticed
 * for two months (#6825).
 */
export const contentSyncSourceStatSchema = z.object({
  /** LV source id (`bayern-lv-presse`) or, for every other run, the run's `sourceId`. */
  sourceId: z.string(),
  name: z.string(),
  stored: z.number(),
  updated: z.number(),
  skipped: z.number(),
  errors: z.number(),
  deadLinks: z.number(),
  errorSamples: z.array(z.string()),
});
export type ContentSyncSourceStat = z.infer<typeof contentSyncSourceStatSchema>;

export const contentSyncRunSchema = z.object({
  id: z.string(),
  sourceId: contentSyncSourceSchema,
  landesverband: z.string().nullable(),
  name: z.string(),
  status: contentSyncRunStatusSchema,
  recent: z.boolean(),
  dryRun: z.boolean(),
  stored: z.number(),
  updated: z.number(),
  skipped: z.number(),
  errors: z.number(),
  deadLinks: z.number(),
  failureMessage: z.string().nullable(),
  errorSamples: z.array(z.string()),
  deadLinkSamples: z.array(z.string()),
  runUrl: z.string().nullable(),
  startedAt: z.string(),
  durationMs: z.number(),
  /** Empty for runs recorded before per-source counts existed. */
  sources: z.array(contentSyncSourceStatSchema),
});
export type ContentSyncRun = z.infer<typeof contentSyncRunSchema>;

export const adminContentSyncRunsQuerySchema = z.object({
  /** Only runs of one target, e.g. from a finding (`ContentSyncFinding.run`). */
  sourceId: contentSyncSourceSchema.optional(),
  landesverband: z.string().max(10).optional(),
  /** `startedAt` of the last run already shown: the next page starts below it. */
  before: z.iso.datetime().optional(),
});
export type AdminContentSyncRunsQuery = z.infer<typeof adminContentSyncRunsQuerySchema>;

export const adminContentSyncRunsResponseSchema = z.object({
  runs: z.array(contentSyncRunSchema),
  hasMore: z.boolean(),
});

/**
 * What is wrong right now. Every finding is recomputed from the run history on
 * each request and disappears once the source's latest run is clean again —
 * nothing here is stored or acknowledged.
 *
 * - `aborted`: the latest run of a target (source or Landesverband) failed.
 * - `empty`: the source found no documents at all in a full run (an hourly
 *   run asks for the last two days only and is legitimately empty when quiet).
 * - `stale`: the source usually stores new documents but has not for much
 *   longer than its usual gap.
 * - `errors`: the latest run had errors, grouped by kind of message.
 * - `systemic`: the same kind of error started in three or more sources within
 *   the same hour — one cause, shown once.
 * - `missing`: no run of a target for more than a day.
 */
export const contentSyncFindingKindSchema = z.enum([
  'aborted',
  'empty',
  'stale',
  'errors',
  'systemic',
  'missing',
]);
export type ContentSyncFindingKind = z.infer<typeof contentSyncFindingKindSchema>;

export const contentSyncFindingSchema = z.object({
  /** Stable while the problem lasts: React key and the mail's "already told" mark. */
  key: z.string(),
  kind: contentSyncFindingKindSchema,
  /** Source or target name; for `systemic` the error kind. */
  title: z.string(),
  landesverband: z.string().nullable(),
  /** First run of the current streak (for `stale`/`missing`: the last good moment). */
  since: z.string(),
  /** Runs in the current streak. */
  occurrences: z.number(),
  samples: z.array(z.string()),
  /** `systemic`: the sources it hit. */
  affected: z.array(z.string()),
  /** `empty`: documents the source usually finds; `stale`: usual gap in days. */
  expected: z.number().nullable(),
  /** `errors`: whether the latest erroring run was an hourly one. */
  recent: z.boolean().nullable(),
  runUrl: z.string().nullable(),
  /** Filter for the run history; null for `systemic`. */
  run: z
    .object({ sourceId: contentSyncSourceSchema, landesverband: z.string().nullable() })
    .nullable(),
});
export type ContentSyncFinding = z.infer<typeof contentSyncFindingSchema>;

export const adminContentSyncHealthResponseSchema = z.object({
  generatedAt: z.string(),
  findings: z.array(contentSyncFindingSchema),
  /** Sources with a run in the last day and nothing wrong. */
  healthySources: z.number(),
  lastRunAt: z.string().nullable(),
  /** Oldest run with per-source counts: comparisons reach back no further. */
  comparableSince: z.string().nullable(),
});
export type AdminContentSyncHealthResponse = z.infer<typeof adminContentSyncHealthResponseSchema>;

export const contentSyncSettingsSchema = z.object({
  emailEnabled: z.boolean(),
});
export type ContentSyncSettings = z.infer<typeof contentSyncSettingsSchema>;

export const adminContentSyncErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
});

const findingDate = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Berlin',
});

/** One German sentence per finding — the admin panel and the mail say the same. */
export function describeContentSyncFinding(finding: ContentSyncFinding): string {
  const since = findingDate.format(new Date(finding.since));
  const runs = (n: number) => (n === 1 ? '1 Lauf' : `${n} Läufe`);
  switch (finding.kind) {
    case 'aborted':
      return `Lauf abgebrochen, ${runs(finding.occurrences)} in Folge seit ${since}.`;
    case 'empty':
      return finding.expected
        ? `Hat im Vollauf nichts gefunden (sonst ${finding.expected} Dokumente), seit ${since}.`
        : `Hat im Vollauf nichts gefunden, seit ${since}.`;
    case 'stale':
      return `Seit ${since} nichts Neues gespeichert, sonst etwa alle ${finding.expected} Tage.`;
    case 'errors':
      return `Fehler in ${runs(finding.occurrences)} in Folge seit ${since}.`;
    case 'systemic':
      return `Derselbe Fehler in ${finding.affected.length} Quellen seit ${since}.`;
    case 'missing':
      return `Kein Lauf mehr seit ${since}.`;
  }
}
