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
 *
 * Material with several topics ends `ready` without a version: the person
 * answers which reels to cut (themes/chooseThemes.ts), and that queues the job
 * again. A clip that cannot be read is left out and named, not fatal.
 */
import { type VideoAiEdl, type VideoAiHighlight } from '@gruenerator/contracts';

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
  MaterialGoneError,
  UnreadableClipError,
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
import { cutSeconds, planContext, withAutoRoles } from './projectContext.js';
import {
  type StoredAssetAnalysis,
  type StoredClipAnalysis,
  type StoredVideoAiAnalysis,
  type StoredVideoAiInput,
  type StoredVideoAiTheme,
  type StoredVideoAiVersion,
} from './projectTypes.js';
import { ensureScenes } from './scenes.js';
import { findSpeakers } from './speakers.js';
import { findThemes, MIN_THEME_WORDS, type ThemesInput } from './themes/findThemes.js';
import { reelScope } from './themes/reelScope.js';
import { ACTIVE_LIST, failReel } from './uploadPrice.js';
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

export const GENERIC_FAILURE = 'Der Schnitt konnte nicht erstellt werden.';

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
  | 'themes'
  | 'parent_project_id'
  | 'current_version'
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
  findSpeakers: typeof findSpeakers;
  decideCut: (input: CutInput) => Promise<CutDecision>;
  decideDesign: (input: DesignInput) => Promise<DesignDecision>;
  findHighlights: (input: Parameters<typeof findHighlights>[0]) => Promise<HighlightCandidate[]>;
  findThemes: (input: ThemesInput) => Promise<StoredVideoAiTheme[]>;
  notify: (row: NotifiedProject, outcome: 'ready' | 'question' | 'failed') => Promise<void>;
  failReel: typeof failReel;
  releaseTrees: (userId: string, units: number, day: string) => Promise<void>;
}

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
            p.themes, p.parent_project_id, p.current_version, p.attempts, p.tree_units, p.tree_day`;

/**
 * Jobs that used up their attempts and whose worker is gone. Only a list: `fail`
 * ends each one, so the trees go back by the same rule as after any other error.
 */
export const GIVE_UP_SQL = `SELECT id, user_id, slug_suffix, title, brief, current_version,
         tree_units, tree_day
    FROM video_ai_projects
   WHERE status IN (${ACTIVE_LIST})
     AND deleted_at IS NULL
     AND attempts >= $1
     AND (claim_at IS NULL OR claim_at < now() - ($2::text || ' milliseconds')::interval)`;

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

/** Several topics: `ready` without a version, waiting for the answer. */
export const ASK_SQL = `UPDATE video_ai_projects
    SET status = 'ready', themes = $2, warnings = $3, error = NULL,
        claim_at = NULL, updated_at = now()
  WHERE id = $1 AND status IN (${ACTIVE_LIST}) AND deleted_at IS NULL
  RETURNING id`;

/** Files added to a finished cut were looked at, or could not be: back to that cut. */
const RESUME_SQL = `UPDATE video_ai_projects
    SET status = 'ready', error = NULL, warnings = COALESCE($2::jsonb, warnings),
        tree_units = CASE WHEN $3::boolean THEN 0 ELSE tree_units END,
        claim_at = NULL, updated_at = now()
  WHERE id = $1 AND status IN (${ACTIVE_LIST}) AND deleted_at IS NULL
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

function skipped(
  analysis: StoredVideoAiAnalysis,
  clips: NonNullable<StoredVideoAiAnalysis['skipped']>
): StoredVideoAiAnalysis {
  return { ...analysis, skipped: [...(analysis.skipped ?? []), ...clips] };
}

function isClip(i: StoredVideoAiInput): i is StoredVideoAiInput & { role: 'footage' | 'broll' } {
  return i.role === 'footage' || i.role === 'broll';
}

/** Why a clip is left out for good, or null when another attempt may still work. */
function skipReason(error: unknown): string | null {
  if (error instanceof UnreadableClipError) return 'Die Datei lässt sich nicht lesen.';
  if (error instanceof MaterialGoneError) return 'Die Datei ist nicht mehr in der Mediathek.';
  return null;
}

/**
 * Missing clips one by one, each saved before the next starts. One that fails
 * does not hold up the others: a broken file is left out at once, a passing
 * error gets its retries first.
 */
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
  const known = analysis?.assets.map((a) => a.id) ?? [];
  const assets = row.inputs.filter((i) => !isClip(i) && !known.includes(i.id));
  if (!analysis || assets.length > 0) {
    analysis = {
      ...analysis,
      clips: analysis?.clips ?? [],
      assets: [...(analysis?.assets ?? []), ...(await deps.analyzeAssets(job, assets))],
    };
    await guarded(deps, SAVE_ANALYSIS_SQL, [row.id, JSON.stringify(analysis)]);
  }
  const clips = row.inputs.filter(isClip);
  const failures: { clipId: string; error: unknown }[] = [];
  for (const [i, input] of clips.entries()) {
    if (analysis.clips.some((c) => c.clipId === input.id)) continue;
    if (analysis.skipped?.some((s) => s.clipId === input.id)) continue;
    try {
      const clip = await deps.analyzeClip(job, input, i + 1);
      analysis = { ...analysis, clips: [...analysis.clips, clip] };
    } catch (error) {
      const reason = skipReason(error);
      if (reason === null || clips.length === 1) {
        failures.push({ clipId: input.id, error });
        continue;
      }
      analysis = skipped(analysis, [{ clipId: input.id, reason }]);
    }
    await guarded(deps, SAVE_ANALYSIS_SQL, [row.id, JSON.stringify(analysis)]);
  }
  if (failures.length > 0) {
    // The last attempt makes do with the clips it has.
    if (row.attempts < MAX_ATTEMPTS || analysis.clips.length === 0) throw failures[0].error;
    log.warn(`KI-Schnitt ${row.id}: going on without ${failures.map((f) => f.clipId).join(', ')}`);
    analysis = skipped(
      analysis,
      failures.map(({ clipId }) => ({ clipId, reason: 'Das Ansehen hat nicht geklappt.' }))
    );
    await guarded(deps, SAVE_ANALYSIS_SQL, [row.id, JSON.stringify(analysis)]);
  }
  return analysis;
}

/**
 * Numbers the people as soon as two clips speak, and again when one was added:
 * the numbers only mean something next to each other. Without an answer the
 * cut goes on, and similar sentences count as attempts as before.
 */
async function withSpeakers(
  analysis: StoredVideoAiAnalysis,
  deps: VideoAiWorkerDeps
): Promise<StoredVideoAiAnalysis> {
  const speaking = analysis.clips.filter((c) => c.role === 'footage' && c.words.length > 0);
  if (speaking.length < 2 || speaking.every((c) => c.speaker !== undefined)) return analysis;
  try {
    const speakers = await deps.findSpeakers(speaking);
    return {
      ...analysis,
      clips: analysis.clips.map((c) =>
        speakers.has(c.clipId) ? { ...c, speaker: speakers.get(c.clipId) ?? null } : c
      ),
    };
  } catch (error) {
    log.warn(`Speakers not told apart: ${(error as Error).message}`);
    return analysis;
  }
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

/** The topics of the material; empty when the model cannot tell, and the cut goes on. */
async function decideThemes(
  row: ClaimedProject,
  analysis: StoredVideoAiAnalysis,
  deps: VideoAiWorkerDeps
): Promise<StoredVideoAiTheme[]> {
  const ctx = planContext(row, analysis, null);
  if (ctx.ordered.reduce((n, u) => n + u.words.length, 0) < 2 * MIN_THEME_WORDS) return [];
  const titles = new Map(row.inputs.map((i) => [i.id, i.title]));
  const summaries = new Map(ctx.designBase.clips.map((c) => [c.id, c.summary]));
  try {
    return await deps.findThemes({
      topic: row.brief.topic ?? null,
      clips: ctx.cutInput.clips.map((c) => ({
        ...c,
        title: titles.get(c.id) ?? c.id,
        summary: summaries.get(c.id) ?? '',
      })),
      units: ctx.ordered,
      takes: ctx.cutInput.takes,
    });
  } catch (error) {
    log.warn(`KI-Schnitt ${row.id}: no topics (${(error as Error).message})`);
    return [];
  }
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
  const unitIds = ctx.ordered.map((u) => u.id);
  const version = (edl: VideoAiEdl, omitted: Record<string, string>, rationale: string | null) => ({
    version: 1,
    edl: ensureScenes(edl, unitIds),
    seconds: cutSeconds(edl, ctx.units, analysis),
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
    return version({ ...design.edl, scenes: cut.scenes }, cut.omitted, cut.rationale || null);
  } catch (error) {
    log.warn(`KI-Schnitt ${row.id}: design fell back (${(error as Error).message})`);
    return version(
      { ...fallback(cut.unitIds), scenes: cut.scenes },
      cut.omitted,
      cut.rationale || null
    );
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
  // An answered question goes straight on to the cut.
  if (!row.themes?.chosen) await guarded(deps, SET_STATUS_SQL, [row.id, 'analyzing']);
  const raw = await completeAnalysis(row, deps);
  const analysis = await withSpeakers(withAutoRoles(raw), deps);
  if (analysis !== raw) await guarded(deps, SAVE_ANALYSIS_SQL, [row.id, JSON.stringify(analysis)]);
  const footageWords = analysis.clips
    .filter((c) => c.role === 'footage')
    .reduce((n, c) => n + c.words.length, 0);
  const titles = new Map(row.inputs.map((i) => [i.id, i.title]));
  // The other reel's clips are none of this one's business.
  const scope = reelScope(row.themes);
  const hints = [
    ...(analysis.skipped ?? []).map(
      (s) => `„${titles.get(s.clipId) ?? s.clipId}“ ist nicht dabei. ${s.reason}`
    ),
    ...materialWarnings(
      analysis.clips.filter((c) => scope?.clips.has(c.clipId) ?? true),
      row.inputs
    ),
  ];
  // Two files of the same name say the same thing.
  const warnings = [...new Set(hints)];
  if (row.current_version !== null) {
    // Added files that all turned out unreadable cost nothing.
    const unread = (analysis.skipped?.length ?? 0) > (row.analysis?.skipped?.length ?? 0);
    const free = unread && analysis.clips.length === row.analysis?.clips.length;
    await guarded(deps, RESUME_SQL, [row.id, JSON.stringify(warnings), free]);
    if (free) await refund(row, deps);
    return;
  }
  if (analysis.clips.length === 0) {
    throw new VideoAiFinalError('Keine der Dateien ließ sich lesen.');
  }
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
  let topic: string | null = null;
  if (!row.themes && row.parent_project_id === null) {
    const themes = await decideThemes(row, analysis, deps);
    if (themes.length > 1) {
      await guarded(deps, ASK_SQL, [
        row.id,
        JSON.stringify({ list: themes, chosen: null }),
        JSON.stringify(warnings),
      ]);
      await deps.notify(row, 'question');
      return;
    }
    topic = themes[0]?.title ?? null;
  }
  const version = await decidePlan(row, analysis, deps);
  const [finished] = await deps.db.query<{ title?: string }>(FINISH_SQL, [
    row.id,
    JSON.stringify([version]),
    JSON.stringify(warnings),
    topic ?? hookTitle(version.edl),
    completeBrief(row.inputs).title,
  ]);
  if (!finished) throw new NoLongerWantedError();
  await deps.notify({ ...row, title: finished.title ?? row.title }, 'ready');
}

type GivenUpProject = NotifiedProject &
  Pick<ClaimedProject, 'current_version' | 'tree_units' | 'tree_day'>;

/** Files added to a finished cut are booked on their own. */
async function refund(row: GivenUpProject, deps: VideoAiWorkerDeps): Promise<void> {
  if (row.tree_units > 0 && row.tree_day) {
    await deps.releaseTrees(row.user_id, row.tree_units, row.tree_day);
  }
}

async function fail(row: GivenUpProject, message: string, deps: VideoAiWorkerDeps): Promise<void> {
  if (row.current_version !== null) {
    const resumed = await deps.db.query<{ id: string }>(RESUME_SQL, [row.id, null, true]);
    if (resumed.length > 0) await refund(row, deps);
    return;
  }
  const refunds = await deps.failReel(row.id, message);
  if (!refunds) return;
  for (const { units, day } of refunds) await deps.releaseTrees(row.user_id, units, day);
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
  const givenUp = await deps.db.query<GivenUpProject>(GIVE_UP_SQL, [
    MAX_ATTEMPTS,
    String(STALE_CLAIM_MS),
  ]);
  for (const row of givenUp) await fail(row, GENERIC_FAILURE, deps);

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
    findSpeakers,
    decideCut: (input) => decideCut(input),
    decideDesign: (input) => decideDesign(input),
    findHighlights: (input) => findHighlights(input),
    findThemes: (input) => findThemes(input),
    failReel,
    notify: async (row, outcome) => {
      await createNotification({
        userId: row.user_id,
        type: outcome === 'failed' ? 'video_ai_failed' : 'video_ai_ready',
        title: {
          ready: 'Dein KI-Schnitt ist fertig',
          question: 'Eine Frage zu deinem KI-Schnitt',
          failed: 'KI-Schnitt fehlgeschlagen',
        }[outcome],
        body:
          outcome === 'question'
            ? 'In deinen Videos stecken mehrere Themen. Wähl aus, was ein Reel wird.'
            : outcome === 'ready'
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
