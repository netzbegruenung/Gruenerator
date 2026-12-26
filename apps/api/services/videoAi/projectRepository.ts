/**
 * Rows of `video_ai_projects`: create, read as DTO, cancel, Papierkorb.
 * The worker has its own statements (videoAiWorker.ts).
 */
import {
  VIDEO_AI_ACTIVE_STATUSES,
  VIDEO_AI_MAX_VERSIONS,
  videoAiBriefSchema,
  videoAiHighlightSchema,
  type VideoAiBrief,
  type VideoAiInputRole,
  type VideoAiProjectDto,
  type VideoAiProjectListItem,
  type VideoAiRenderDto,
  type VideoAiSentence,
} from '@gruenerator/contracts';
import { generateSlugSuffix } from '@gruenerator/shared/utils';

import { type VideoAiProjectRow, type VideoAiRenderRow } from '../../database/schema/index.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { getSharedMediaService } from '../sharedMediaService.js';
import { probeVideoMetadata } from '../subtitler/videoMetadata.js';
import {
  deleteTrashedRow,
  isRowId,
  trashOwnedRow,
  type OwnedTrashResult,
  type OwnedTrashTable,
} from '../trash/ownedRowTrash.js';

import { captionText } from './captionMatch.js';
import { withoutUnitIds } from './footageBrief.js';
import { highlightFocusX } from './highlights/highlightStill.js';
import { conversationOf } from './history.js';
import {
  clipUnits,
  type StoredVideoAiAnalysis,
  type StoredVideoAiInput,
  type StoredVideoAiVersion,
} from './projectTypes.js';
import { ensureScenes, type PlanWithScenes } from './scenes.js';
import { findTakeGroups } from './takeGroups.js';
import { reelScope } from './themes/reelScope.js';
import { buildTimeline } from './timeline.js';
import { type TranscriptUnit } from './transcriptUnits.js';
import { isRetryPaid, otherReelStands } from './uploadPrice.js';

export interface MediaForInput {
  id: string;
  media_type: string;
  title: string | null;
  original_filename: string | null;
  duration: number | null;
  status: string | null;
  file_path: string | null;
  share_token: string;
}

/** The person's own live Mediathek rows among `ids`; missing ones are not returned. */
export async function loadOwnMedia(
  userId: string,
  ids: readonly string[]
): Promise<MediaForInput[]> {
  const valid = ids.filter(isRowId);
  if (valid.length === 0) return [];
  const rows = await getPostgresInstance().query<
    Omit<MediaForInput, 'duration'> & { duration: string | number | null }
  >(
    `SELECT id, media_type, title, original_filename, duration, status, file_path, share_token
       FROM shared_media
      WHERE id = ANY($1::uuid[]) AND user_id = $2 AND deleted_at IS NULL`,
    [valid, userId]
  );
  // `duration` is NUMERIC: pg hands it over as a string.
  return rows.map((r) => {
    const duration = r.duration === null ? null : Number(r.duration);
    return { ...r, duration: duration !== null && Number.isFinite(duration) ? duration : null };
  });
}

const MEDIA_TYPE_FOR_ROLE: Record<VideoAiInputRole, string> = {
  footage: 'video',
  broll: 'video',
  image: 'image',
  logo: 'image',
  audio: 'audio',
};

export function mediaTypeFits(role: VideoAiInputRole, mediaType: string): boolean {
  return MEDIA_TYPE_FOR_ROLE[role] === mediaType;
}

/** Lengths for videos whose Mediathek row has none; unreadable ones stay missing. */
export async function probeMissingDurations(
  media: readonly MediaForInput[]
): Promise<Map<string, number>> {
  const durations = new Map<string, number>();
  const service = getSharedMediaService();
  for (const row of media) {
    if (row.media_type !== 'video' || row.duration !== null) continue;
    const file = service.getMediaFilePath(row.file_path);
    if (!file) continue;
    try {
      const duration = Number((await probeVideoMetadata(file)).duration);
      if (Number.isFinite(duration) && duration > 0) durations.set(row.id, duration);
    } catch (error) {
      log.warn(`Probe of media ${row.id} failed: ${(error as Error).message}`);
    }
  }
  return durations;
}

/** `besides`: clips of that long video may be cut side by side. */
export async function hasActiveProject(
  userId: string,
  besides: string | null = null
): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ id: string }>(
    `SELECT id FROM video_ai_projects
      WHERE user_id = $1 AND status = ANY($2::text[]) AND deleted_at IS NULL
        AND ($3::uuid IS NULL OR parent_project_id IS DISTINCT FROM $3::uuid)
      LIMIT 1`,
    [userId, [...VIDEO_AI_ACTIVE_STATUSES], besides]
  );
  return rows.length > 0;
}

interface InsertInput {
  userId: string;
  brief: VideoAiBrief;
  inputs: StoredVideoAiInput[];
  locale: 'de-DE' | 'de-AT';
  treeUnits: number;
  treeDay: string | null;
}

/** Inserts with a fresh slug suffix; a collision with a live row draws a new one. */
export async function insertVideoAiProject(
  input: InsertInput
): Promise<{ id: string; slugSuffix: string }> {
  for (let attempt = 1; ; attempt++) {
    const slugSuffix = generateSlugSuffix();
    try {
      const rows = await getPostgresInstance().query<{ id: string }>(
        `INSERT INTO video_ai_projects
           (user_id, slug_suffix, title, locale, brief, inputs, tree_units, tree_day)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          input.userId,
          slugSuffix,
          input.brief.title,
          input.locale,
          JSON.stringify(input.brief),
          JSON.stringify(input.inputs),
          input.treeUnits,
          input.treeDay,
        ]
      );
      const id = rows[0]?.id;
      if (!id) throw new Error('KI-Schnitt row was not created');
      return { id, slugSuffix };
    } catch (error) {
      if (attempt >= 3 || !String((error as Error).message).includes('slug_suffix')) throw error;
    }
  }
}

export type ProjectRow = Pick<
  VideoAiProjectRow,
  | 'id'
  | 'user_id'
  | 'slug_suffix'
  | 'title'
  | 'locale'
  | 'status'
  | 'error'
  | 'brief'
  | 'inputs'
  | 'warnings'
  | 'analysis'
  | 'versions'
  | 'current_version'
  | 'handed_off_at'
  | 'highlights'
  | 'parent_project_id'
  | 'themes'
  | 'created_at'
>;

const PROJECT_COLUMNS = `id, user_id, slug_suffix, title, locale, status, error, brief, inputs,
  warnings, analysis, versions, current_version, handed_off_at, highlights, parent_project_id,
  themes, created_at`;

/** The full own row, for the steps that change it. */
export async function loadOwnProjectRow(ref: string, userId: string): Promise<ProjectRow | null> {
  const column = isRowId(ref) ? 'id' : 'slug_suffix';
  const rows = await getPostgresInstance().query<ProjectRow>(
    `SELECT ${PROJECT_COLUMNS}
       FROM video_ai_projects
      WHERE ${column} = $1 AND user_id = $2 AND deleted_at IS NULL`,
    [ref, userId]
  );
  return rows[0] ?? null;
}

/**
 * Stores a new version on top of `baseVersion`. Refused (null) when another
 * tab got there first or the project left `ready` — the page reloads and shows
 * what is current. Past VIDEO_AI_MAX_VERSIONS the oldest version goes. A cut
 * that was opened in the editor stays editable: the editor keeps its own copy
 * per version, so nothing there is overwritten.
 */
export async function appendVersion(
  id: string,
  userId: string,
  baseVersion: number,
  version: StoredVideoAiVersion
): Promise<ProjectRow | null> {
  const rows = await getPostgresInstance().query<ProjectRow>(
    `UPDATE video_ai_projects
        SET versions = CASE WHEN jsonb_array_length(versions) >= $6::int
                            THEN versions - 0 ELSE versions END || $4::jsonb,
            current_version = $5, updated_at = now()
      WHERE id = $1 AND user_id = $2 AND current_version = $3
        AND deleted_at IS NULL
      RETURNING ${PROJECT_COLUMNS}`,
    [id, userId, baseVersion, JSON.stringify([version]), version.version, VIDEO_AI_MAX_VERSIONS]
  );
  return rows[0] ?? null;
}

export async function selectVersion(
  id: string,
  userId: string,
  version: number
): Promise<ProjectRow | null> {
  const rows = await getPostgresInstance().query<ProjectRow>(
    `UPDATE video_ai_projects
        SET current_version = $3, updated_at = now()
      WHERE id = $1 AND user_id = $2 AND current_version IS NOT NULL AND deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(versions) v
                     WHERE (v ->> 'version')::int = $3)
      RETURNING ${PROJECT_COLUMNS}`,
    [id, userId, version]
  );
  return rows[0] ?? null;
}

const log = createLogger('videoAiProjects');

export const HIGHLIGHTS_NO_CUT_MESSAGE =
  'Ein Highlights-Projekt hat keinen eigenen Schnitt – wähle einen Vorschlag.';

/** A finished highlights parent: suggestions only, no version of its own. */
export function isHighlightsParent(row: Pick<ProjectRow, 'brief' | 'versions'>): boolean {
  return (
    row.versions.length === 0 && (row.brief as { mode?: string } | null)?.mode === 'highlights'
  );
}

export async function markHandedOff(id: string, userId: string): Promise<ProjectRow | null> {
  const rows = await getPostgresInstance().query<ProjectRow>(
    `UPDATE video_ai_projects
        SET handed_off_at = COALESCE(handed_off_at, now()), updated_at = now()
      WHERE id = $1 AND user_id = $2 AND current_version IS NOT NULL AND deleted_at IS NULL
        AND jsonb_array_length(versions) > 0
        AND COALESCE(brief ->> 'mode', '') <> 'highlights'
      RETURNING ${PROJECT_COLUMNS}`,
    [id, userId]
  );
  return rows[0] ?? null;
}

/** Owner-only read by slug suffix or raw uuid. */
export async function getOwnVideoAiProject(
  ref: string,
  userId: string
): Promise<VideoAiProjectDto | null> {
  const row = await loadOwnProjectRow(ref, userId);
  return row ? toProjectDtoWithRenders(row) : null;
}

export type RenderRow = Pick<
  VideoAiRenderRow,
  | 'id'
  | 'version'
  | 'status'
  | 'error'
  | 'video_share_token'
  | 'cover_share_token'
  | 'post_texts'
  | 'edited_texts'
  | 'cover_unit'
  | 'progress'
  | 'created_at'
>;

export const RENDER_COLUMNS = `id, version, status, error, video_share_token, cover_share_token,
  post_texts, edited_texts, cover_unit, progress, created_at`;

export function toRenderDto(row: RenderRow): VideoAiRenderDto {
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    error: row.error,
    videoShareToken: row.video_share_token,
    coverShareToken: row.cover_share_token,
    postTexts:
      row.post_texts || row.edited_texts ? { ...row.post_texts, ...row.edited_texts } : null,
    progress: row.progress,
    coverUnitId: row.cover_unit,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

/** The project's renders, newest first. */
export async function listProjectRenders(projectId: string): Promise<VideoAiRenderDto[]> {
  const rows = await getPostgresInstance().query<RenderRow>(
    `SELECT ${RENDER_COLUMNS}
       FROM video_ai_renders
      WHERE project_id = $1 AND deleted_at IS NULL
      ORDER BY created_at DESC`,
    [projectId]
  );
  return rows.map(toRenderDto);
}

/** `toProjectDto` plus the renders: every answer that carries a project should have them. */
export async function toProjectDtoWithRenders(row: ProjectRow): Promise<VideoAiProjectDto> {
  const ended = row.status === 'failed' || row.status === 'cancelled';
  return {
    ...toProjectDto(row),
    renders: await listProjectRenders(row.id),
    retryPaid: ended ? await isRetryPaid(row.id) : null,
  };
}

export type QueueRenderResult =
  { ok: true; render: VideoAiRenderDto } | { ok: false; status: 404 | 409; error: string };

/**
 * Queues a render of `version`. The partial unique index `uq_video_ai_renders_active`
 * is the lock: `ON CONFLICT DO NOTHING` makes a double click race-free without a
 * transaction, and the loser reads the running render instead.
 */
export async function queueVideoAiRender(
  projectId: string,
  userId: string,
  version: number
): Promise<QueueRenderResult> {
  const project = await loadOwnProjectRow(projectId, userId);
  if (!project) return { ok: false, status: 404, error: 'KI-Schnitt nicht gefunden.' };
  if (!project.versions.some((v) => v.version === version)) {
    return { ok: false, status: 409, error: 'Diese Version lässt sich (noch) nicht rendern.' };
  }
  const db = getPostgresInstance();
  const tryQueue = async (): Promise<RenderRow | undefined> => {
    const inserted = await db.query<RenderRow>(
      // Wording and cover of the last video carry over to the next one.
      `INSERT INTO video_ai_renders (project_id, user_id, version, edited_texts, cover_unit)
       SELECT $1::uuid, $2::uuid, $3::int, last.edited_texts, last.cover_unit
         FROM (SELECT 1) AS one
         LEFT JOIN LATERAL (
           SELECT edited_texts, cover_unit FROM video_ai_renders
            WHERE project_id = $1::uuid AND deleted_at IS NULL
            ORDER BY created_at DESC LIMIT 1
         ) AS last ON true
       ON CONFLICT (project_id, version) WHERE deleted_at IS NULL AND status IN ('queued', 'rendering')
       DO NOTHING
       RETURNING ${RENDER_COLUMNS}`,
      [project.id, userId, version]
    );
    if (inserted[0]) return inserted[0];
    return (
      await db.query<RenderRow>(
        `SELECT ${RENDER_COLUMNS}
           FROM video_ai_renders
          WHERE project_id = $1 AND version = $2 AND status IN ('queued', 'rendering')
            AND deleted_at IS NULL
          LIMIT 1`,
        [project.id, version]
      )
    )[0];
  };
  // The conflicting render can finish between INSERT and SELECT; one retry covers that.
  const row = (await tryQueue()) ?? (await tryQueue());
  if (!row) {
    return {
      ok: false,
      status: 409,
      error: 'Der Render lässt sich gerade nicht anlegen. Bitte erneut versuchen.',
    };
  }
  return { ok: true, render: toRenderDto(row) };
}

function footageUnits(analysis: StoredVideoAiAnalysis | null): Map<string, TranscriptUnit> {
  const units = new Map<string, TranscriptUnit>();
  for (const clip of analysis?.clips ?? []) {
    if (clip.role !== 'footage') continue;
    for (const unit of clipUnits(clip)) units.set(unit.id, unit);
  }
  return units;
}

/** Every sentence of the material with where it plays, or why it does not. */
function sentencesOf(
  edl: PlanWithScenes,
  omitted: Readonly<Record<string, string>>,
  units: ReadonlyMap<string, TranscriptUnit>,
  analysis: StoredVideoAiAnalysis
): VideoAiSentence[] {
  const timeline = buildTimeline({
    unitIds: edl.segments.map((s) => s.unitId),
    units,
    clipDurations: new Map(analysis.clips.map((c) => [c.clipId, c.duration])),
  });
  const shown = new Map<string, { start: number; end: number }>();
  for (const p of timeline.pieces) {
    shown.set(p.unitId, { start: shown.get(p.unitId)?.start ?? p.outStart, end: p.outEnd });
  }
  const inCut = new Set(edl.segments.map((s) => s.unitId));
  const takes = new Map<string, string[]>();
  for (const group of findTakeGroups([...units.values()])) {
    for (const id of group.unitIds)
      takes.set(
        id,
        group.unitIds.filter((other) => other !== id)
      );
  }
  return [...units.values()].map((unit) => ({
    unitId: unit.id,
    clipId: unit.clipId,
    text: unit.text,
    caption: captionText(unit, edl.captionFixes ?? []),
    outStart: shown.get(unit.id)?.start ?? null,
    outEnd: shown.get(unit.id)?.end ?? null,
    reason: inCut.has(unit.id) ? null : withoutUnitIds(omitted[unit.id] ?? ''),
    takes: takes.get(unit.id) ?? [],
  }));
}

/** Left out for a reason, or added later and never looked at because the job gave up. */
function skippedClips(row: ProjectRow): { clipId: string; reason: string }[] {
  const named = row.analysis?.skipped ?? [];
  if (row.status !== 'ready') return named;
  const known = new Set([...named, ...(row.analysis?.clips ?? [])].map((c) => c.clipId));
  return [
    ...named,
    ...row.inputs
      .filter((i) => (i.role === 'footage' || i.role === 'broll') && !known.has(i.id))
      .map((i) => ({ clipId: i.id, reason: 'Das Ansehen hat nicht geklappt.' })),
  ];
}

const reportedBadHighlights = new Set<string>();

export function toProjectDto(row: ProjectRow): VideoAiProjectDto {
  const version = row.versions.find((v) => v.version === row.current_version) ?? null;
  // A highlights parent has no cut, so nothing is omitted: skip the (large) text index.
  const units =
    row.versions.length > 0 ? footageUnits(row.analysis) : new Map<string, TranscriptUnit>();
  const scope = reelScope(row.themes);
  const reelUnitIds = [...units.keys()].filter((id) => scope === null || scope.units.has(id));
  const edl = version ? ensureScenes(version.edl, reelUnitIds) : null;
  const titles = new Map(row.inputs.map((i) => [i.id, i.title]));
  const parsed =
    row.highlights === null ? null : videoAiHighlightSchema.array().safeParse(row.highlights);
  if (parsed && !parsed.success && !reportedBadHighlights.has(row.id)) {
    // The page polls this DTO; one line per project and process is enough.
    reportedBadHighlights.add(row.id);
    log.error(`Project ${row.id}: stored highlights do not parse, sending none`);
  }
  return {
    id: row.id,
    slugSuffix: row.slug_suffix,
    title: row.title,
    status: row.status,
    error: row.error,
    // Written through the same schema on create; a row that no longer parses
    // is a bug worth a loud 500, not a silently emptied brief.
    brief: videoAiBriefSchema.parse(row.brief),
    inputs: row.inputs.map(({ id, mediaId, role, title, durationSeconds }) => ({
      id,
      mediaId,
      role,
      title,
      durationSeconds:
        durationSeconds ?? row.analysis?.clips.find((c) => c.clipId === id)?.duration ?? null,
    })),
    warnings: row.warnings,
    version: version?.version ?? null,
    edl,
    versions: row.versions.map((v) => ({
      version: v.version,
      summary: v.summary,
      createdAt: v.createdAt,
      base: v.base ?? null,
    })),
    sentences:
      version && edl && row.analysis
        ? sentencesOf(edl, version.omitted, units, row.analysis)
        : null,
    conversation: version ? conversationOf(row.versions, version) : null,
    omitted: Object.entries(version?.omitted ?? {}).map(([unitId, reason]) => {
      const unit = units.get(unitId);
      return {
        unitId,
        text: unit?.text ?? '',
        reason: withoutUnitIds(reason),
        clipTitle: unit ? (titles.get(unit.clipId) ?? null) : null,
        start: unit?.start ?? null,
      };
    }),
    rationale: version?.rationale ? withoutUnitIds(version.rationale) : null,
    handedOff: row.handed_off_at !== null,
    highlights: parsed?.success
      ? parsed.data.map((h) => ({ ...h, focusX: highlightFocusX(row.analysis, h) }))
      : null,
    parentProjectId: row.parent_project_id ?? null,
    themes: row.themes?.list.map(({ unitIds: _unitIds, ...theme }) => theme) ?? null,
    chosenThemeIds: row.themes?.chosen ?? null,
    analysedClipIds: row.analysis?.clips.map((c) => c.clipId) ?? [],
    skippedClips: skippedClips(row),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listOwnVideoAiProjects(userId: string): Promise<VideoAiProjectListItem[]> {
  const rows = await getPostgresInstance().query<
    Pick<
      VideoAiProjectRow,
      'id' | 'slug_suffix' | 'title' | 'status' | 'created_at' | 'parent_project_id'
    > & {
      needs_answer: boolean;
      seconds: number | null;
      first_unit: string | null;
      first_clip: string | null;
    }
  >(
    `SELECT id, slug_suffix, title, status, created_at, parent_project_id,
            (status = 'ready' AND themes IS NOT NULL
              AND jsonb_typeof(themes -> 'chosen') = 'null') AS needs_answer,
            (cut ->> 'seconds')::float8 AS seconds,
            cut #>> '{edl,segments,0,unitId}' AS first_unit,
            analysis #>> '{clips,0,clipId}' AS first_clip
       FROM video_ai_projects
       LEFT JOIN LATERAL (
         SELECT v AS cut FROM jsonb_array_elements(versions) v
          WHERE (v ->> 'version')::int = current_version
          LIMIT 1
       ) current ON true
      WHERE user_id = $1 AND deleted_at IS NULL
      ORDER BY created_at DESC
      LIMIT 100`,
    [userId]
  );
  return rows.map((row) => ({
    id: row.id,
    slugSuffix: row.slug_suffix,
    title: row.title,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    parentProjectId: row.parent_project_id,
    needsAnswer: row.needs_answer,
    seconds: row.seconds,
    stillRef: row.first_unit ?? row.first_clip,
  }));
}

/**
 * Marks a queued or running job as cancelled. The worker notices between
 * steps; a step already running finishes, nothing after it. The claim stays: it
 * is how `retry` knows that step is still running. Returns the trees
 * to give back: all of them while the job had not started, none once it had or
 * while another reel of the same upload stands on them.
 * Looking at files added to a finished cut cannot be cancelled: it takes a
 * minute, and the project has a cut to return to.
 */
export async function cancelVideoAiProject(
  id: string,
  userId: string
): Promise<{ refundUnits: number; treeDay: string | null } | null> {
  if (!isRowId(id)) return null;
  const rows = await getPostgresInstance().query<{ refund_units: number; tree_day: string | null }>(
    `WITH before AS (
       SELECT p.id, p.tree_units, p.status = 'queued' AND NOT ${otherReelStands('p')} AS refunded
         FROM video_ai_projects p
        WHERE id = $1 AND user_id = $2 AND status = ANY($3::text[]) AND deleted_at IS NULL
          AND current_version IS NULL
        FOR UPDATE
     )
     UPDATE video_ai_projects p
        SET status = 'cancelled', updated_at = now(),
            tree_units = CASE WHEN before.refunded THEN 0 ELSE p.tree_units END
       FROM before
      WHERE p.id = before.id
      RETURNING CASE WHEN before.refunded THEN before.tree_units ELSE 0 END AS refund_units,
                p.tree_day`,
    [id, userId, [...VIDEO_AI_ACTIVE_STATUSES]]
  );
  const row = rows[0];
  return row ? { refundUnits: row.refund_units, treeDay: row.tree_day } : null;
}

/**
 * A failed or cancelled project back into the queue, or null when it is not one
 * (any more), another KI-Schnitt of the person is active, or a step of the
 * cancelled run is still finishing. The saved analysis stays: it is the
 * checkpoint of the finished clips, and for a highlight child it is the
 * selection itself.
 */
export async function requeueVideoAiProject(input: {
  id: string;
  userId: string;
  /** Null: the retry runs on the price already paid, which stays where it is. */
  treeUnits: number | null;
  treeDay: string | null;
  staleClaimMs: number;
}): Promise<ProjectRow | null> {
  const rows = await getPostgresInstance().query<ProjectRow>(
    `UPDATE video_ai_projects
        SET status = 'queued', attempts = 0, error = NULL, claim_at = NULL, warnings = '[]'::jsonb,
            analysis = analysis - 'skipped',
            tree_units = COALESCE($3::int, tree_units), tree_day = COALESCE($4, tree_day), updated_at = now()
      WHERE id = $1 AND user_id = $2 AND status IN ('failed', 'cancelled') AND deleted_at IS NULL
        AND (claim_at IS NULL OR claim_at < now() - ($5::text || ' milliseconds')::interval)
        AND NOT EXISTS (SELECT 1 FROM video_ai_projects other
                         WHERE other.user_id = $2 AND other.status = ANY($6::text[])
                           AND other.deleted_at IS NULL)
      RETURNING ${PROJECT_COLUMNS}`,
    [
      input.id,
      input.userId,
      input.treeUnits,
      input.treeDay,
      String(input.staleClaimMs),
      [...VIDEO_AI_ACTIVE_STATUSES],
    ]
  );
  return rows[0] ?? null;
}

/** Only the title column: the brief keeps the file name it started with. */
export async function renameVideoAiProject(
  id: string,
  userId: string,
  title: string
): Promise<ProjectRow | null> {
  const rows = await getPostgresInstance().query<ProjectRow>(
    `UPDATE video_ai_projects
        SET title = $3, updated_at = now()
      WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
      RETURNING ${PROJECT_COLUMNS}`,
    [id, userId, title]
  );
  return rows[0] ?? null;
}

/**
 * Papierkorb. The working copies are Mediathek videos of their own (the
 * editor's autosave may point at them) and stay where they are.
 */
export const VIDEO_AI_PROJECT_TRASH: OwnedTrashTable = {
  table: 'video_ai_projects',
  columns: 'id, title',
};

export function trashVideoAiProject(userId: string, id: string): Promise<OwnedTrashResult> {
  return trashOwnedRow(VIDEO_AI_PROJECT_TRASH, userId, id);
}

/** Trashed rows count too: they can still be restored, and the purge that removes them decides. */
async function proxyShareStillReferenced(shareToken: string): Promise<boolean> {
  try {
    const rows = await getPostgresInstance().query<{ id: string }>(
      `SELECT id FROM video_ai_projects -- share-reference check, trashed rows included
        WHERE analysis @> $1::jsonb
        LIMIT 1`,
      [JSON.stringify({ clips: [{ proxyShareToken: shareToken }] })]
    );
    return rows.length > 0;
  } catch {
    // Unreadable: keep the file. A proxy left behind is disk, not data.
    return true;
  }
}

export async function purgeVideoAiProject(id: string, cutoff: Date | null): Promise<boolean> {
  const row = await deleteTrashedRow<{
    id: string;
    user_id: string;
    analysis: StoredVideoAiAnalysis | null;
  }>(VIDEO_AI_PROJECT_TRASH, id, cutoff, 'id, user_id, analysis');
  if (row === null) return false;
  // Best-effort, like every purge's files: a proxy left behind is disk, not data.
  for (const clip of row.analysis?.clips ?? []) {
    // A highlight child shares its parent's working copies (and the other way
    // round): the share goes with the last project that still references it.
    if (await proxyShareStillReferenced(clip.proxyShareToken)) continue;
    await getSharedMediaService()
      .purgeInternalShare(clip.proxyShareToken, row.user_id, ['video-ai-proxy'])
      .catch(() => false);
  }
  return true;
}
