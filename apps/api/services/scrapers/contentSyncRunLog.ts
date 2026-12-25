/**
 * Run history and mail switch for the content sync.
 *
 * Every run that goes through `executeSyncRun` lands here as one row, with
 * the counts of each source it covered. What the admin panel shows by default
 * is not this history but the findings computed from it
 * (`contentSyncHealth.ts`). Mails only go out when an instance admin switches
 * them on — `isContentSyncEmailEnabled` is the one question every sender asks.
 */
import {
  type AdminContentSyncHealthResponse,
  type AdminContentSyncRunsQuery,
  type ContentSyncRun,
  type ContentSyncSource,
  type ContentSyncSourceStat,
} from '@gruenerator/contracts';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';

import {
  contentSyncRuns,
  contentSyncSettings,
  type ContentSyncRunRow,
} from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { toError } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';

import { computeContentSyncHealth, HEALTH_WINDOW_DAYS } from './contentSyncHealth.js';

const log = createLogger('contentSyncRunLog');

const RETENTION_DAYS = 90;
const PAGE_SIZE = 100;
/** Same order of magnitude as the samples the scrapers already cap. */
const MAX_SAMPLES = 20;
/** Per source: a run covers up to ~10 sources, kept for 90 days. */
const MAX_SOURCE_SAMPLES = 5;

export interface ContentSyncRunInput {
  sourceId: ContentSyncSource;
  landesverband: string | null;
  name: string;
  status: 'success' | 'failed';
  recent: boolean;
  dryRun: boolean;
  stored: number;
  updated: number;
  skipped: number;
  errors: number;
  deadLinks: number;
  failureMessage: string | null;
  errorSamples: string[];
  deadLinkSamples: string[];
  runUrl: string | null;
  startedAt: Date;
  durationMs: number;
  sources: ContentSyncSourceStat[];
}

/** Never throws: the history is a report, a lost row must not fail the sync. */
export async function recordContentSyncRun(run: ContentSyncRunInput): Promise<void> {
  try {
    const db = getDrizzleInstance();
    await db.insert(contentSyncRuns).values({
      source_id: run.sourceId,
      landesverband: run.landesverband,
      name: run.name,
      status: run.status,
      recent: run.recent,
      dry_run: run.dryRun,
      stored: run.stored,
      updated: run.updated,
      skipped: run.skipped,
      errors: run.errors,
      dead_links: run.deadLinks,
      failure_message: run.failureMessage,
      error_samples: run.errorSamples.slice(0, MAX_SAMPLES),
      dead_link_samples: run.deadLinkSamples.slice(0, MAX_SAMPLES),
      run_url: run.runUrl,
      started_at: run.startedAt.toISOString(),
      duration_ms: run.durationMs,
      sources: run.sources.map((source) => ({
        ...source,
        errorSamples: source.errorSamples.slice(0, MAX_SOURCE_SAMPLES),
      })),
    });
    await db
      .delete(contentSyncRuns)
      .where(lt(contentSyncRuns.started_at, sql`now() - make_interval(days => ${RETENTION_DAYS})`));
  } catch (error) {
    log.warn(`Failed to record content sync run (non-fatal): ${toError(error).message}`);
  }
}

function toRun(row: ContentSyncRunRow): ContentSyncRun {
  return {
    id: row.id,
    sourceId: row.source_id,
    landesverband: row.landesverband,
    name: row.name,
    status: row.status,
    recent: row.recent,
    dryRun: row.dry_run,
    stored: row.stored,
    updated: row.updated,
    skipped: row.skipped,
    errors: row.errors,
    deadLinks: row.dead_links,
    failureMessage: row.failure_message,
    errorSamples: row.error_samples,
    deadLinkSamples: row.dead_link_samples,
    runUrl: row.run_url,
    startedAt: new Date(row.started_at).toISOString(),
    durationMs: row.duration_ms,
    sources: row.sources,
  };
}

export async function listContentSyncRuns(
  query: AdminContentSyncRunsQuery
): Promise<{ runs: ContentSyncRun[]; hasMore: boolean }> {
  const db = getDrizzleInstance();
  const rows = await db
    .select()
    .from(contentSyncRuns)
    .where(
      and(
        query.sourceId ? eq(contentSyncRuns.source_id, query.sourceId) : undefined,
        query.landesverband ? eq(contentSyncRuns.landesverband, query.landesverband) : undefined,
        query.before ? lt(contentSyncRuns.started_at, query.before) : undefined
      )
    )
    .orderBy(desc(contentSyncRuns.started_at))
    .limit(PAGE_SIZE + 1);
  return { runs: rows.slice(0, PAGE_SIZE).map(toRun), hasMore: rows.length > PAGE_SIZE };
}

/** Every non-dry run since `from`, oldest first: the input of the findings. */
export async function listContentSyncRunsSince(from: Date): Promise<ContentSyncRun[]> {
  const db = getDrizzleInstance();
  const rows = await db
    .select()
    .from(contentSyncRuns)
    .where(
      and(gte(contentSyncRuns.started_at, from.toISOString()), eq(contentSyncRuns.dry_run, false))
    )
    .orderBy(contentSyncRuns.started_at);
  return rows.map(toRun);
}

/** The findings over the last `HEALTH_WINDOW_DAYS` days. */
export async function loadContentSyncHealth(
  now: Date = new Date()
): Promise<AdminContentSyncHealthResponse> {
  const from = new Date(now.getTime() - HEALTH_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return computeContentSyncHealth(await listContentSyncRunsSince(from), now);
}

/**
 * Marks `keys` as reported and returns those that were not reported yet.
 * Parallel runs (one per Landesverband) finish close together: the update only
 * succeeds against the list it read, so exactly one of them mails a finding.
 */
export async function claimUnreportedFindings(keys: string[]): Promise<string[]> {
  const db = getDrizzleInstance();
  const next = [...new Set(keys)].sort();
  for (let attempt = 0; attempt < 3; attempt++) {
    const [row] = await db
      .select({ notified: contentSyncSettings.notified_findings })
      .from(contentSyncSettings)
      .where(eq(contentSyncSettings.id, 1));
    const previous = row?.notified ?? [];
    const fresh = next.filter((key) => !previous.includes(key));
    const unchanged = previous.length === next.length && fresh.length === 0;
    if (unchanged) return [];
    const updated = await db
      .update(contentSyncSettings)
      .set({ notified_findings: next })
      .where(
        and(
          eq(contentSyncSettings.id, 1),
          sql`${contentSyncSettings.notified_findings} = ${JSON.stringify(previous)}::jsonb`
        )
      )
      .returning({ id: contentSyncSettings.id });
    if (updated.length > 0) return fresh;
  }
  return [];
}

/** Off when the row is missing or the database is unreachable — mails are opt-in. */
export async function isContentSyncEmailEnabled(): Promise<boolean> {
  try {
    const db = getDrizzleInstance();
    const [row] = await db
      .select({ emailEnabled: contentSyncSettings.email_enabled })
      .from(contentSyncSettings)
      .where(eq(contentSyncSettings.id, 1));
    return row?.emailEnabled ?? false;
  } catch (error) {
    log.warn(`Could not read content sync settings, mails stay off: ${toError(error).message}`);
    return false;
  }
}

export async function setContentSyncEmailEnabled(
  emailEnabled: boolean,
  userId: string
): Promise<boolean> {
  const db = getDrizzleInstance();
  const now = new Date().toISOString();
  await db
    .insert(contentSyncSettings)
    .values({ id: 1, email_enabled: emailEnabled, updated_at: now, updated_by: userId })
    .onConflictDoUpdate({
      target: contentSyncSettings.id,
      set: { email_enabled: emailEnabled, updated_at: now, updated_by: userId },
    });
  return emailEnabled;
}
