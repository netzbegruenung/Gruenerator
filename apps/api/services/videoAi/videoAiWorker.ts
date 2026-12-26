/**
 * Turns queued KI-Schnitt projects into a first plan: analyse the material,
 * let Gemma cut (stage A) and design (stage B), store version 1, notify.
 *
 * `video_ai_projects` is the queue, claimed with `FOR UPDATE SKIP LOCKED`, so
 * every cluster process may run this; one project per tick and process — a
 * job is minutes of ffmpeg and several model calls.
 *
 * Retries continue where the last attempt stopped: the analysis is saved clip
 * by clip, and only the two decisions (seconds, cheap) run again. When a
 * decision gives up after its repair turn, the conservative fallback plan
 * (fallbackPlan.ts) takes its place — the job fails only when the material
 * cannot be analysed. A failed job gives its trees back; a cancelled one
 * stops at the next step.
 */
import {
  VIDEO_AI_ACTIVE_STATUSES,
  type VideoAiEdl,
  type VideoAiHighlight,
} from '@gruenerator/contracts';

import { type VideoAiProjectRow } from '../../database/schema/index.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { runWorkerWithUserContexts } from '../ai/modelCostPolicyResolver.js';
import { createNotification } from '../notifications/NotificationService.js';
import { getTreeBudget } from '../trees/index.js';

import {
  analyzeAssets,
  analyzeOneClip,
  VideoAiFinalError,
  type AnalyzeJob,
} from './analyzeProject.js';
import { decideCut, type CutDecision, type CutInput } from './decideCut.js';
import { decideDesign, type DesignDecision, type DesignInput } from './decideDesign.js';
import { completeBrief } from './defaults.js';
import { fallbackCut, fallbackDesign } from './fallbackPlan.js';
import { checkHighlights, profileFor } from './highlights/checkHighlights.js';
import { fallbackHighlights } from './highlights/fallbackHighlights.js';
import { findHighlights, type HighlightCandidate } from './highlights/findHighlights.js';
import { planContext, withAutoRoles } from './projectContext.js';
import {
  type StoredAssetAnalysis,
  type StoredClipAnalysis,
  type StoredVideoAiAnalysis,
  type StoredVideoAiInput,
  type StoredVideoAiVersion,
} from './projectTypes.js';
import { materialWarnings } from './warnings.js';

const log = createLogger('VideoAiWorker');

export const MAX_ATTEMPTS = 3;
/** The claim is renewed every minute while a job runs; a crash frees it after this. */
export const STALE_CLAIM_MS = 5 * 60 * 1000;
export const HEARTBEAT_MS = 60_000;
/**
 * Longest a run keeps its claim alive. A hung ffmpeg or network call would
 * otherwise renew it forever; after this the heartbeat stops and the
 * stale-claim path (retry, then give-up with refund) takes over.
 */
export const JOB_BUDGET_MS = 30 * 60 * 1000;
/** A failed attempt becomes claimable again after this, not on the next tick. */
export const RETRY_DELAY_MS = 60_000;
const TICK_INTERVAL_MS = 10_000;

export const GENERIC_FAILURE =
  'Der KI-Schnitt konnte nicht erstellt werden. Deine Bäume sind zurückgebucht. ' +
  'Bitte versuch es noch einmal.';

export type ClaimedProject = Pick<
  VideoAiProjectRow,
  | 'id'
  | 'user_id'
  | 'slug_suffix'
  | 'title'
  | 'locale'
  | 'brief'
  | 'inputs'
  | 'analysis'
  | 'attempts'
  | 'tree_units'
  | 'tree_day'
>;

type NotifiedProject = Pick<ClaimedProject, 'id' | 'user_id' | 'slug_suffix' | 'title' | 'brief'>;

export interface VideoAiWorkerDeps {
  db: { query: <T>(sql: string, params?: unknown[]) => Promise<T[]> };
  analyzeClip: (
    job: AnalyzeJob,
    input: StoredVideoAiInput & { role: 'footage' | 'broll' },
    clipNumber: number
  ) => Promise<StoredClipAnalysis>;
  analyzeAssets: (
    job: AnalyzeJob,
    inputs: readonly StoredVideoAiInput[]
  ) => Promise<StoredAssetAnalysis[]>;
  decideCut: (input: CutInput) => Promise<CutDecision>;
  decideDesign: (input: DesignInput) => Promise<DesignDecision>;
  findHighlights: (input: Parameters<typeof findHighlights>[0]) => Promise<HighlightCandidate[]>;
  notify: (row: NotifiedProject, outcome: 'ready' | 'failed') => Promise<void>;
  releaseTrees: (userId: string, units: number, day: string) => Promise<void>;
}

const ACTIVE_LIST = `'${VIDEO_AI_ACTIVE_STATUSES.join("', '")}'`;

export const CLAIM_SQL = `UPDATE video_ai_projects p
    SET claim_at = now(), attempts = p.attempts + 1
  WHERE p.id = (
    SELECT id FROM video_ai_projects
     WHERE status IN (${ACTIVE_LIST})
       AND deleted_at IS NULL
       AND attempts < $1
       AND (claim_at IS NULL OR claim_at < now() - ($2::text || ' milliseconds')::interval)
     ORDER BY created_at
       FOR UPDATE SKIP LOCKED
     LIMIT 1
  )
  RETURNING p.id, p.user_id, p.slug_suffix, p.title, p.locale, p.brief, p.inputs, p.analysis,
            p.attempts, p.tree_units, p.tree_day`;

/**
 * Out of attempts after a crash (the claim went stale without an outcome).
 * Zeroes `tree_units` like FAIL_SQL, so nothing hands the trees back twice;
 * RETURNING reads the booked amount from `before`, not the zeroed column.
 */
export const GIVE_UP_SQL = `WITH before AS (
    SELECT id, tree_units FROM video_ai_projects
     WHERE status IN (${ACTIVE_LIST})
       AND deleted_at IS NULL
       AND attempts >= $1
       AND (claim_at IS NULL OR claim_at < now() - ($2::text || ' milliseconds')::interval)
       FOR UPDATE SKIP LOCKED
  )
  UPDATE video_ai_projects p
    SET status = 'failed', error = $3, tree_units = 0, claim_at = NULL, updated_at = now()
   FROM before
  WHERE p.id = before.id
  RETURNING p.id, p.user_id, p.slug_suffix, p.title, p.brief, before.tree_units, p.tree_day`;

/**
 * Keeps a running job's claim fresh; nothing but the claim changes, so a cancel
 * in between is not revived. A cancelled row keeps it too: while the old run's
 * step is running, `retry` must not start a second one.
 */
export const HEARTBEAT_SQL = `UPDATE video_ai_projects SET claim_at = now()
  WHERE id = $1 AND status IN (${ACTIVE_LIST}, 'cancelled') AND deleted_at IS NULL`;

/** The old run of a cancelled project has stopped; `retry` may take it. */
const RELEASE_CANCELLED_SQL = `UPDATE video_ai_projects SET claim_at = NULL
  WHERE id = $1 AND status = 'cancelled' AND deleted_at IS NULL`;

/** Only while still wanted: a cancel or a trash in between wins. */
const SET_STATUS_SQL = `UPDATE video_ai_projects
    SET status = $2, claim_at = now(), updated_at = now()
  WHERE id = $1 AND status IN (${ACTIVE_LIST}) AND deleted_at IS NULL
  RETURNING id`;

const SAVE_ANALYSIS_SQL = `UPDATE video_ai_projects
    SET analysis = $2, claim_at = now(), updated_at = now()
  WHERE id = $1 AND status IN (${ACTIVE_LIST}) AND deleted_at IS NULL
  RETURNING id`;

/**
 * $4 replaces the title only while it is still the file name ($5): a name the
 * person set and a highlight child's title stay.
 */
const FINISH_SQL = `UPDATE video_ai_projects
    SET status = 'ready', versions = $2, current_version = 1, warnings = $3, error = NULL,
        claim_at = NULL, updated_at = now(),
        title = CASE WHEN $4::text IS NOT NULL AND title = $5 AND parent_project_id IS NULL
                     THEN $4::text ELSE title END
  WHERE id = $1 AND status IN (${ACTIVE_LIST}) AND deleted_at IS NULL
  RETURNING id, title`;

/** Highlights end `ready` with proposals and no edit version; Task 5 creates one per chosen clip. */
const FINISH_HIGHLIGHTS_SQL = `UPDATE video_ai_projects
    SET status = 'ready', highlights = $2, warnings = $3, error = NULL,
        claim_at = NULL, updated_at = now()
  WHERE id = $1 AND status IN (${ACTIVE_LIST}) AND deleted_at IS NULL
  RETURNING id`;

const FAIL_SQL = `UPDATE video_ai_projects
    SET status = 'failed', error = $2, tree_units = 0, claim_at = NULL, updated_at = now()
  WHERE id = $1 AND status IN (${ACTIVE_LIST})
  RETURNING id`;

/** Claimable again after RETRY_DELAY_MS, not at once: $2 = STALE_CLAIM_MS - RETRY_DELAY_MS. */
const RELEASE_SQL = `UPDATE video_ai_projects
    SET claim_at = now() - ($2::text || ' milliseconds')::interval, updated_at = now()
  WHERE id = $1`;

/** The person cancelled or trashed the project; nothing more to do. */
export class NoLongerWantedError extends Error {
  constructor() {
    super('KI-Schnitt was cancelled or trashed');
    this.name = 'NoLongerWantedError';
  }
}

async function guarded(deps: VideoAiWorkerDeps, sql: string, params: unknown[]): Promise<void> {
  const rows = await deps.db.query<{ id: string }>(sql, params);
  if (rows.length === 0) throw new NoLongerWantedError();
}

function isClip(i: StoredVideoAiInput): i is StoredVideoAiInput & { role: 'footage' | 'broll' } {
  return i.role === 'footage' || i.role === 'broll';
}

/** Missing clips one by one, each saved before the next starts. */
export async function completeAnalysis(
  row: ClaimedProject,
  deps: VideoAiWorkerDeps
): Promise<StoredVideoAiAnalysis> {
  const job: AnalyzeJob = {
    userId: row.user_id,
    title: row.title,
    brief: row.brief,
    inputs: row.inputs,
  };
  let analysis = row.analysis;
  if (!analysis) {
    analysis = { clips: [], assets: await deps.analyzeAssets(job, row.inputs) };
    await guarded(deps, SAVE_ANALYSIS_SQL, [row.id, JSON.stringify(analysis)]);
  }
  const clips = row.inputs.filter(isClip);
  for (const [i, input] of clips.entries()) {
    if (analysis.clips.some((c) => c.clipId === input.id)) continue;
    const clip = await deps.analyzeClip(job, input, i + 1);
    analysis = { ...analysis, clips: [...analysis.clips, clip] };
    await guarded(deps, SAVE_ANALYSIS_SQL, [row.id, JSON.stringify(analysis)]);
  }
  return analysis;
}

/** The model's proposals, checked; the speech-density fallback when the model fails. */
export async function decideHighlights(
  row: ClaimedProject,
  analysis: StoredVideoAiAnalysis,
  deps: VideoAiWorkerDeps
): Promise<VideoAiHighlight[]> {
  const ctx = planContext(row, analysis);
  let checked: VideoAiHighlight[] = [];
  try {
    const candidates = await deps.findHighlights({
      units: ctx.ordered,
      brief: ctx.cutInput.brief,
      locale: row.locale,
    });
    checked = checkHighlights(candidates, ctx.ordered, { source: 'ki' });
    if (checked.length === 0) {
      log.warn(`KI-Schnitt ${row.id}: model found no usable highlights, using the fallback`);
    }
  } catch (error) {
    log.warn(`KI-Schnitt ${row.id}: highlights fell back (${(error as Error).message})`);
  }
  let total = 0;
  for (const u of ctx.ordered) if (u.end > total) total = u.end;
  const { minCount } = profileFor(total);
  if (checked.length >= minCount) return checked;

  // Too few suggestions: fill up with speech-dense sections that do not repeat a KI clip.
  const picked = [...checked];
  for (const f of fallbackHighlights(ctx.ordered)) {
    if (picked.length >= minCount) break;
    if (!picked.some((k) => overlapsMostOfShorter(f, k))) picked.push(f);
  }
  if (checked.length > 0 && picked.length > checked.length) {
    log.info(
      `KI-Schnitt ${row.id}: ${checked.length} KI highlights below the minimum of ${minCount}, topped up with ${picked.length - checked.length} from the fallback`
    );
  }
  return picked;
}

/** More than half of the shorter range is shared. */
function overlapsMostOfShorter(a: VideoAiHighlight, b: VideoAiHighlight): boolean {
  const shared = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  const shorter = Math.min(a.end - a.start, b.end - b.start);
  return shorter > 0 && shared / shorter > 0.5;
}

/** Gemma first, the fallback plan when a stage gives up. */
export async function decidePlan(
  row: ClaimedProject,
  analysis: StoredVideoAiAnalysis,
  deps: VideoAiWorkerDeps
): Promise<StoredVideoAiVersion> {
  const ctx = planContext(row, analysis);
  const fallback = (unitIds: readonly string[]): VideoAiEdl =>
    fallbackDesign({
      unitIds,
      units: ctx.units,
      framing: ctx.designBase.framing,
      style: row.brief.style,
      format: row.brief.format,
      person: row.brief.person ?? null,
      burnedInCaptions: ctx.designBase.burnedInCaptions,
    });
  const version = (edl: VideoAiEdl, omitted: Record<string, string>, rationale: string | null) => ({
    version: 1,
    edl,
    summary: 'Erster Schnitt',
    omitted,
    rationale,
    createdAt: new Date().toISOString(),
  });

  await guarded(deps, SET_STATUS_SQL, [row.id, 'cutting']);
  let cut: CutDecision;
  try {
    cut = await deps.decideCut(ctx.cutInput);
  } catch (error) {
    log.warn(`KI-Schnitt ${row.id}: cut fell back (${(error as Error).message})`);
    const plan = fallbackCut(ctx.ordered, ctx.cutInput.takes);
    return version(fallback(plan.unitIds), plan.omitted, plan.rationale);
  }

  await guarded(deps, SET_STATUS_SQL, [row.id, 'designing']);
  try {
    const design = await deps.decideDesign({ ...ctx.designBase, cut });
    return version(design.edl, cut.omitted, cut.rationale || null);
  } catch (error) {
    log.warn(`KI-Schnitt ${row.id}: design fell back (${(error as Error).message})`);
    return version(fallback(cut.unitIds), cut.omitted, cut.rationale || null);
  }
}

/** The headline on screen is the best short name the cut has. */
function hookTitle(edl: VideoAiEdl): string | null {
  for (const overlay of edl.overlays) {
    if (overlay.kind === 'titel' && overlay.preset === 'hook') {
      return overlay.text.replace(/\s+/g, ' ').trim() || null;
    }
  }
  return null;
}

export async function processClaimed(row: ClaimedProject, deps: VideoAiWorkerDeps): Promise<void> {
  await guarded(deps, SET_STATUS_SQL, [row.id, 'analyzing']);
  const raw = await completeAnalysis(row, deps);
  const analysis = withAutoRoles(raw);
  if (analysis !== raw) await guarded(deps, SAVE_ANALYSIS_SQL, [row.id, JSON.stringify(analysis)]);
  const footageWords = analysis.clips
    .filter((c) => c.role === 'footage')
    .reduce((n, c) => n + c.words.length, 0);
  const warnings = materialWarnings(
    analysis.clips,
    new Map(row.inputs.map((i) => [i.id, i.title]))
  );
  if (footageWords === 0) {
    throw new VideoAiFinalError(
      'In den Videos wird nichts gesprochen. Der KI-Schnitt braucht mindestens ein Video mit Sprache.'
    );
  }
  if (row.brief.mode === 'highlights') {
    const highlights = await decideHighlights(row, analysis, deps);
    await guarded(deps, FINISH_HIGHLIGHTS_SQL, [
      row.id,
      JSON.stringify(highlights),
      JSON.stringify(warnings),
    ]);
    await deps.notify(row, 'ready');
    return;
  }
  const version = await decidePlan(row, analysis, deps);
  const [finished] = await deps.db.query<{ title?: string }>(FINISH_SQL, [
    row.id,
    JSON.stringify([version]),
    JSON.stringify(warnings),
    hookTitle(version.edl),
    completeBrief(row.inputs).title,
  ]);
  if (!finished) throw new NoLongerWantedError();
  await deps.notify({ ...row, title: finished.title ?? row.title }, 'ready');
}

async function fail(row: ClaimedProject, message: string, deps: VideoAiWorkerDeps): Promise<void> {
  const rows = await deps.db.query<{ id: string }>(FAIL_SQL, [row.id, message]);
  if (rows.length === 0) return;
  if (row.tree_units > 0 && row.tree_day) {
    await deps.releaseTrees(row.user_id, row.tree_units, row.tree_day);
  }
  await deps.notify(row, 'failed');
}

/** Decides what a failed attempt means for the row: final, or another try. */
export async function handleFailure(
  row: ClaimedProject,
  error: unknown,
  deps: VideoAiWorkerDeps
): Promise<void> {
  if (error instanceof NoLongerWantedError) return;
  if (error instanceof VideoAiFinalError) {
    await fail(row, error.message, deps);
    return;
  }
  reportBackgroundError(error, { job: 'video_ai', projectId: row.id, attempt: row.attempts });
  if (row.attempts >= MAX_ATTEMPTS) {
    await fail(row, GENERIC_FAILURE, deps);
    return;
  }
  await deps.db.query(RELEASE_SQL, [row.id, String(STALE_CLAIM_MS - RETRY_DELAY_MS)]);
}

export async function drainVideoAiProjects(
  deps: VideoAiWorkerDeps = defaultDeps()
): Promise<boolean> {
  const givenUp = await deps.db.query<
    Pick<
      ClaimedProject,
      'id' | 'user_id' | 'slug_suffix' | 'title' | 'brief' | 'tree_units' | 'tree_day'
    >
  >(GIVE_UP_SQL, [MAX_ATTEMPTS, String(STALE_CLAIM_MS), GENERIC_FAILURE]);
  for (const row of givenUp) {
    if (row.tree_units > 0 && row.tree_day) {
      await deps.releaseTrees(row.user_id, row.tree_units, row.tree_day);
    }
    await deps.notify(row, 'failed');
  }

  const rows = await deps.db.query<ClaimedProject>(CLAIM_SQL, [
    MAX_ATTEMPTS,
    String(STALE_CLAIM_MS),
  ]);
  const row = rows[0];
  if (!row) return false;
  const startedAt = Date.now();
  const heartbeat = setInterval(() => {
    if (Date.now() - startedAt >= JOB_BUDGET_MS) {
      log.warn(`KI-Schnitt ${row.id}: over its budget, claim no longer renewed`);
      clearInterval(heartbeat);
      return;
    }
    deps.db.query(HEARTBEAT_SQL, [row.id]).catch((error: unknown) => {
      log.warn(`KI-Schnitt ${row.id}: heartbeat failed: ${(error as Error).message}`);
    });
  }, HEARTBEAT_MS);
  try {
    await runWorkerWithUserContexts(row.user_id, 'video_ai', () => processClaimed(row, deps));
  } catch (error) {
    // Before the release: a tick during it would set claim_at back to now().
    clearInterval(heartbeat);
    log.warn(`KI-Schnitt ${row.id} attempt ${row.attempts} failed: ${(error as Error).message}`);
    await handleFailure(row, error, deps);
    await deps.db.query(RELEASE_CANCELLED_SQL, [row.id]);
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}

function projectUrl(row: NotifiedProject): string {
  return `/studio/ki-schnitt/${row.slug_suffix}`;
}

export function defaultDeps(): VideoAiWorkerDeps {
  const db = getPostgresInstance();
  return {
    db: { query: <T>(sql: string, params?: unknown[]) => db.query<T>(sql, params) },
    analyzeClip: analyzeOneClip,
    analyzeAssets,
    decideCut: (input) => decideCut(input),
    decideDesign: (input) => decideDesign(input),
    findHighlights: (input) => findHighlights(input),
    notify: async (row, outcome) => {
      await createNotification({
        userId: row.user_id,
        type: outcome === 'ready' ? 'video_ai_ready' : 'video_ai_failed',
        title: outcome === 'ready' ? 'Dein KI-Schnitt ist fertig' : 'KI-Schnitt fehlgeschlagen',
        body:
          outcome === 'ready'
            ? row.brief.mode === 'highlights'
              ? `Die Clip-Vorschläge für „${row.title}“ sind fertig.`
              : `„${row.title}“ wartet in der Vorschau auf dich.`
            : `„${row.title}“ konnte nicht erstellt werden.`,
        metadata: { videoAiProjectId: row.id },
        actionUrl: projectUrl(row),
      }).catch((error: unknown) => {
        log.warn(`Notification for ${row.id} failed: ${(error as Error).message}`);
        return null;
      });
    },
    releaseTrees: async (userId, units, day) => {
      await getTreeBudget().release(userId, units, day);
    },
  };
}

const worker = createIntervalWorker({
  name: 'VideoAi',
  intervalMs: TICK_INTERVAL_MS,
  initialDelayMs: 25_000,
  tick: async () => {
    await drainVideoAiProjects();
  },
});

export function startVideoAiWorker(): void {
  worker.start();
}

export function stopVideoAiWorker(): void {
  worker.stop();
}
