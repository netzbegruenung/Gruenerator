/**
 * Turns queued renders (`video_ai_renders`) into a finished MP4 in the
 * Mediathek, with a cover image and post texts.
 *
 * Same queue pattern as videoAiWorker.ts: the table is the queue, claimed with
 * `FOR UPDATE SKIP LOCKED`, renewed by a heartbeat on `claim_at`, recovered
 * when the claim goes stale. One render per tick and API process; ffmpeg runs
 * through the shared pool with a 20 minute kill limit.
 *
 * Nothing reaches the Mediathek before the project was checked a last time:
 * a project in the trash at that point ends the render as `cancelled`.
 * Temp files (PNGs, ASS, MP4, cover frame) live in one mkdtemp folder that is
 * always removed.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  type VideoAiFormat,
  type VideoAiPostPlatform,
  type VideoAiTimeline,
} from '@gruenerator/contracts';
import sharp from 'sharp';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../../utils/intervalWorker.js';
import { createLogger } from '../../../utils/logger.js';
import { reportBackgroundError } from '../../../utils/reportBackgroundError.js';
import { runWorkerWithUserContexts } from '../../ai/modelCostPolicyResolver.js';
import { createNotification } from '../../notifications/NotificationService.js';
import { getSharedMediaService } from '../../sharedMediaService.js';
import { ffprobe } from '../../subtitler/ffmpegWrapper.js';
import { probeVideoMetadata } from '../../subtitler/videoMetadata.js';
import { FFMPEG_LIMITS_MS, runCapture } from '../ffmpegAnalysis.js';
import { loadOwnMedia, type MediaForInput, type ProjectRow } from '../projectRepository.js';
import { compileTimeline } from '../projectTimeline.js';
import { HEARTBEAT_MS, JOB_BUDGET_MS, STALE_CLAIM_MS } from '../videoAiWorker.js';

import {
  brandFontsPresent,
  buildCaptionsAss,
  captionFontsDir,
  DEFAULT_KI_CAPTION_TEMPLATE,
  KI_CAPTION_STYLES,
} from './captionsAss.js';
import { coverFrame, stillPiece } from './coverFrame.js';
import { buildOverlayImages, renderCoverTitle, type OverlayImages } from './overlayImages.js';
import { generatePostTexts } from './postTexts.js';
import { buildRenderGraph, fixedFramingKey, type RenderSource } from './renderGraph.js';

const log = createLogger('VideoAiRender');

export const RENDER_MAX_ATTEMPTS = 2;
export const RENDER_LIMIT_MS = 20 * 60 * 1000;
export const MAX_RENDER_SECONDS = 180;
const TICK_INTERVAL_MS = 10_000;

export const RENDER_FAILURE =
  'Das fertige Video konnte nicht erstellt werden. Bitte versuch es noch einmal.';
const TIMEOUT_FAILURE =
  'Das Erstellen des fertigen Videos hat zu lange gedauert und wurde abgebrochen. Bitte versuch es noch einmal.';

/** A failure whose German message is meant for the person. */
export class RenderUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RenderUserError';
  }
}

/** The project went to the trash (or the render was removed) while it ran. */
export class RenderCancelledError extends Error {
  constructor() {
    super('KI-Schnitt render cancelled: project trashed');
    this.name = 'RenderCancelledError';
  }
}

export interface ClaimedRender {
  id: string;
  project_id: string;
  user_id: string;
  version: number;
  attempts: number;
}

export interface SourceProbe {
  width: number;
  height: number;
  hasAudio: boolean;
}

export interface RenderWorkerDeps {
  db: { query: <T>(sql: string, params?: unknown[]) => Promise<T[]> };
  /** The live (not trashed) project row, or null. */
  loadProject: (projectId: string, userId: string) => Promise<ProjectRow | null>;
  loadMedia: (userId: string, ids: readonly string[]) => Promise<MediaForInput[]>;
  /** Local file of a Mediathek item of this person, or null. */
  mediaFile: (userId: string, mediaId: string) => Promise<string | null>;
  /** Local file of a working copy by share token, or null. */
  proxyFile: (shareToken: string) => string | null;
  probe: (file: string) => Promise<SourceProbe>;
  /** Runs ffmpeg with a kill limit; rejects on non-zero exit and on timeout. */
  runFfmpeg: (args: string[], label: string, limitMs: number) => Promise<void>;
  buildOverlays: typeof buildOverlayImages;
  /** The cover JPEG: the frame with the hook title over it. */
  composeCover: (input: {
    framePath: string;
    title: string;
    face: VideoAiTimeline['pieces'][number]['faceBox'] | null;
    fontsAvailable: boolean;
  }) => Promise<Buffer>;
  postTexts: typeof generatePostTexts;
  createVideoShare: (
    userId: string,
    params: { videoPath: string; title: string; duration: number }
  ) => Promise<{ shareToken: string }>;
  createImageShare: (
    userId: string,
    params: { imageBase64: string; title: string }
  ) => Promise<{ shareToken: string }>;
  /** Removes a share created by this render (hard delete, it was never visible to anyone). */
  deleteShare: (userId: string, shareToken: string) => Promise<unknown>;
  notify: (
    render: ClaimedRender,
    project: Pick<ProjectRow, 'id' | 'user_id' | 'slug_suffix' | 'title'>,
    outcome: 'ready' | 'failed'
  ) => Promise<void>;
  tmpRoot: string;
}

export const CLAIM_SQL = `UPDATE video_ai_renders r
    SET status = 'rendering', claim_at = now(), attempts = r.attempts + 1, updated_at = now()
  WHERE r.id = (
    SELECT id FROM video_ai_renders
     WHERE status IN ('queued', 'rendering')
       AND deleted_at IS NULL
       AND attempts < $1
       AND (claim_at IS NULL OR claim_at < now() - ($2::text || ' milliseconds')::interval)
     ORDER BY created_at
       FOR UPDATE SKIP LOCKED
     LIMIT 1
  )
  RETURNING r.id, r.project_id, r.user_id, r.version, r.attempts`;

/** Out of attempts after crashes (the claim went stale each time): fail instead of looping. */
export const GIVE_UP_SQL = `UPDATE video_ai_renders
    SET status = 'failed', error = $3, claim_at = NULL, updated_at = now()
  WHERE id IN (
    SELECT id FROM video_ai_renders
     WHERE status IN ('queued', 'rendering')
       AND deleted_at IS NULL
       AND attempts >= $1
       AND (claim_at IS NULL OR claim_at < now() - ($2::text || ' milliseconds')::interval)
       FOR UPDATE SKIP LOCKED
  )
  RETURNING id, project_id, user_id, version, attempts`;

export const HEARTBEAT_SQL = `UPDATE video_ai_renders SET claim_at = now()
  WHERE id = $1 AND status = 'rendering' AND deleted_at IS NULL`;

const PROJECT_SQL = `SELECT id, user_id, slug_suffix, title, locale, status, error, brief, inputs,
    warnings, analysis, versions, current_version, handed_off_at, created_at
  FROM video_ai_projects
  WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`;

const READY_SQL = `UPDATE video_ai_renders
    SET status = 'ready', video_share_token = $2, cover_share_token = $3, post_texts = $4,
        error = NULL, claim_at = NULL, updated_at = now()
  WHERE id = $1 AND status = 'rendering' AND deleted_at IS NULL
  RETURNING id`;

const FAIL_SQL = `UPDATE video_ai_renders
    SET status = 'failed', error = $2, claim_at = NULL, updated_at = now()
  WHERE id = $1 AND status IN ('queued', 'rendering') AND deleted_at IS NULL
  RETURNING id`;

const CANCEL_SQL = `UPDATE video_ai_renders
    SET status = 'cancelled', claim_at = NULL, updated_at = now()
  WHERE id = $1 AND status IN ('queued', 'rendering')
  RETURNING id`;

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

const SHORT_SIDE = 1080;

/** 1080 px on the short side. */
export function outputSize(format: VideoAiFormat): { width: number; height: number; fps: 30 } {
  switch (format) {
    case '9:16':
      return { width: SHORT_SIDE, height: 1920, fps: 30 };
    case '16:9':
      return { width: 1920, height: SHORT_SIDE, fps: 30 };
    case '4:5':
      return { width: SHORT_SIDE, height: 1350, fps: 30 };
    case '1:1':
      return { width: SHORT_SIDE, height: SHORT_SIDE, fps: 30 };
  }
}

/**
 * Width in source pixels of the smallest crop window the clip's pieces ask for.
 * Pieces that fit the whole frame (`fit`, portrait source on landscape output)
 * need no window and are skipped; null = no piece crops.
 */
export function smallestWindowWidth(
  pieces: readonly VideoAiTimeline['pieces'][number][],
  edl: Pick<VideoAiTimeline['edl'], 'segments'>,
  src: { width: number; height: number },
  out: { width: number; height: number }
): number | null {
  const outAspect = out.width / out.height;
  let smallest: number | null = null;
  for (const piece of pieces) {
    let scale: number;
    if (piece.crop?.mode === 'fit') continue;
    if (piece.crop && piece.crop.keys.length > 0) {
      scale = Math.min(...piece.crop.keys.map((k) => k.scale ?? 1));
    } else {
      if (src.width / src.height < 1 && outAspect > 1) continue;
      scale = fixedFramingKey(null, edl.segments[piece.segmentIndex]?.zoom ?? null, src, out).scale;
    }
    const height = Math.min(scale * src.height, src.width / outAspect);
    const width = height * outAspect;
    smallest = smallest === null ? width : Math.min(smallest, width);
  }
  return smallest;
}

/** The working copy is too small for the window when the window is under half the output width. */
export function needsOriginal(windowWidth: number | null, outputWidth: number): boolean {
  return windowWidth !== null && windowWidth < 0.5 * outputWidth;
}

function hookTitle(timeline: Pick<VideoAiTimeline, 'edl'>, fallback: string): string {
  for (const o of timeline.edl.overlays) {
    if (o.kind === 'titel' && o.preset === 'hook' && o.text.trim()) return o.text.trim();
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// One render
// ---------------------------------------------------------------------------

async function assertWanted(deps: RenderWorkerDeps, render: ClaimedRender): Promise<ProjectRow> {
  const row = await deps.loadProject(render.project_id, render.user_id);
  if (!row) throw new RenderCancelledError();
  return row;
}

export async function processRender(render: ClaimedRender, deps: RenderWorkerDeps): Promise<void> {
  const project = await assertWanted(deps, render);
  const version = project.versions.find((v) => v.version === render.version);
  if (!project.analysis || !version) {
    throw new RenderUserError('Diese Version gibt es nicht mehr.');
  }
  const analysis = project.analysis;

  const media = await deps.loadMedia(
    render.user_id,
    project.inputs.map((i) => i.mediaId)
  );
  const tokens = new Map(media.map((m) => [m.id, m.share_token]));
  let timeline: VideoAiTimeline;
  try {
    timeline = compileTimeline(project, analysis, version, tokens);
  } catch (error) {
    log.warn(`render ${render.id}: timeline does not compile: ${(error as Error).message}`);
    throw new RenderUserError(
      'Dieser Schnitt lässt sich nicht mehr rendern. Bitte erstelle eine neue Version.'
    );
  }
  if (timeline.duration > MAX_RENDER_SECONDS) {
    throw new RenderUserError(
      `Das Video ist länger als ${MAX_RENDER_SECONDS} Sekunden. Kürze den Schnitt und versuch es noch einmal.`
    );
  }
  const output = outputSize(timeline.edl.format);

  const dir = await fs.mkdtemp(path.join(deps.tmpRoot, `video-ai-render-${randomUUID()}-`));
  try {
    // --- sources -----------------------------------------------------------
    const inputById = new Map(project.inputs.map((i) => [i.id, i]));
    const sources = new Map<string, RenderSource>();
    const usedClips = [...new Set(timeline.pieces.map((p) => p.clipId))];
    for (const clipId of usedClips) {
      const clip = analysis.clips.find((c) => c.clipId === clipId);
      const proxy = clip ? deps.proxyFile(clip.proxyShareToken) : null;
      if (!clip || !proxy) {
        throw new RenderUserError('Eine Arbeitskopie fehlt. Leg den KI-Schnitt neu an.');
      }
      let file = proxy;
      let audioPath: string | null = null;
      let probed = await deps.probe(proxy);
      const window = smallestWindowWidth(
        timeline.pieces.filter((p) => p.clipId === clipId),
        timeline.edl,
        probed,
        output
      );
      if (needsOriginal(window, output.width)) {
        const input = inputById.get(clipId);
        const original = input ? await deps.mediaFile(render.user_id, input.mediaId) : null;
        if (original) {
          // Picture from the original, sound from the levelled working copy (same timeline).
          file = original;
          audioPath = proxy;
          probed = { ...(await deps.probe(original)), hasAudio: probed.hasAudio };
        } else {
          log.warn(`render ${render.id}: original of ${clipId} not found, using the working copy`);
        }
      }
      sources.set(clipId, { path: file, ...probed, audioPath });
    }

    // --- overlays, music, b-roll, captions ---------------------------------
    const assetPaths = new Map<string, string>();
    for (const asset of timeline.assets) {
      const input = inputById.get(asset.id);
      const file = input ? await deps.mediaFile(render.user_id, input.mediaId) : null;
      if (file) assetPaths.set(asset.id, file);
    }
    const brollPaths = new Map<string, string>();
    for (const clip of analysis.clips) {
      if (clip.role !== 'broll') continue;
      const file = deps.proxyFile(clip.proxyShareToken);
      if (file) brollPaths.set(clip.clipId, file);
    }
    const fontsAvailable = brandFontsPresent();
    const images: OverlayImages = await deps.buildOverlays(timeline, output, {
      assetPaths,
      brollPaths,
      fontsAvailable,
      tmpDir: dir,
    });

    let assPath: string | null = null;
    if (timeline.edl.captions.enabled && timeline.words.length > 0) {
      const style =
        KI_CAPTION_STYLES[timeline.edl.captions.template ?? DEFAULT_KI_CAPTION_TEMPLATE];
      assPath = path.join(dir, 'captions.ass');
      await fs.writeFile(assPath, buildCaptionsAss(timeline, output, style, { fontsAvailable }));
    }

    // --- ffmpeg ------------------------------------------------------------
    const outputPath = path.join(dir, 'render.mp4');
    const args = buildRenderGraph({
      timeline,
      sources,
      overlays: images.overlays,
      broll: images.broll,
      music: images.music,
      assPath,
      fontsDir: captionFontsDir(),
      output,
      outputPath,
    });
    await assertWanted(deps, render);
    try {
      await deps.runFfmpeg(args, 'video-ai-render', RENDER_LIMIT_MS);
    } catch (error) {
      if (/took longer than/.test((error as Error).message)) {
        throw new RenderUserError(TIMEOUT_FAILURE);
      }
      throw error;
    }

    // --- cover and texts, before anything is created -----------------------
    await assertWanted(deps, render);
    const coverAt = coverFrame(analysis, timeline);
    const coverPiece = stillPiece(timeline.pieces, coverAt, output.fps);
    const framePath = path.join(dir, 'frame.jpg');
    // From the sources, not from render.mp4: no captions, b-roll, logo or titles on the cover.
    await deps.runFfmpeg(
      buildRenderGraph({
        timeline: { pieces: coverPiece ? [coverPiece] : [], edl: timeline.edl },
        sources,
        overlays: [],
        assPath: null,
        output,
        outputPath: framePath,
        still: true,
      }),
      'video-ai-render-cover',
      FFMPEG_LIMITS_MS.frame
    );
    const title = hookTitle(timeline, project.title);
    const cover = await deps.composeCover({
      framePath,
      title,
      face: coverPiece?.faceBox ?? null,
      fontsAvailable,
    });
    const words = timeline.words.map((w) => w.text);
    const postTexts = await runWorkerWithUserContexts(render.user_id, 'video_ai', () =>
      deps.postTexts({
        hookTitle: title,
        transcriptText: words.join(' '),
        transcriptWords: words,
        brief: {
          topic: project.brief.topic ?? null,
          format: timeline.edl.format,
          target: null,
          hints: null,
          locale: timeline.locale,
        },
        locale: timeline.locale,
      })
    );

    // --- Mediathek: the last check, then the two items ---------------------
    await assertWanted(deps, render);
    const label = `KI-Schnitt: ${project.title} – Version ${render.version}`;
    const video = await deps.createVideoShare(render.user_id, {
      videoPath: outputPath,
      title: label,
      duration: timeline.duration,
    });
    const image = await deps.createImageShare(render.user_id, {
      imageBase64: `data:image/jpeg;base64,${cover.toString('base64')}`,
      title: `${label} (Cover)`,
    });
    const rows = await deps.db.query<{ id: string }>(READY_SQL, [
      render.id,
      video.shareToken,
      image.shareToken,
      JSON.stringify(postTexts satisfies Record<VideoAiPostPlatform, string>),
    ]);
    if (rows.length === 0) {
      // Cancelled or trashed after all: take the two new Mediathek items back.
      for (const token of [video.shareToken, image.shareToken]) {
        await deps.deleteShare(render.user_id, token).catch((error: unknown) => {
          log.warn(`render ${render.id}: share ${token} not removed: ${(error as Error).message}`);
        });
      }
      throw new RenderCancelledError();
    }
    await deps.notify(render, project, 'ready');
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function fail(
  render: ClaimedRender,
  message: string,
  deps: RenderWorkerDeps,
  project: Pick<ProjectRow, 'id' | 'user_id' | 'slug_suffix' | 'title'> | null
): Promise<void> {
  const rows = await deps.db.query<{ id: string }>(FAIL_SQL, [render.id, message]);
  if (rows.length === 0 || !project) return;
  await deps.notify(render, project, 'failed');
}

export async function handleRenderFailure(
  render: ClaimedRender,
  error: unknown,
  deps: RenderWorkerDeps
): Promise<void> {
  if (error instanceof RenderCancelledError) {
    await deps.db.query(CANCEL_SQL, [render.id]);
    return;
  }
  const project = await deps.loadProject(render.project_id, render.user_id).catch(() => null);
  if (error instanceof RenderUserError) {
    await fail(render, error.message, deps, project);
    return;
  }
  reportBackgroundError(error, {
    job: 'video_ai_render',
    renderId: render.id,
    attempt: render.attempts,
  });
  // ffmpeg and model failures repeat themselves; the one retry is for crashes (stale claim).
  await fail(render, RENDER_FAILURE, deps, project);
}

export async function drainVideoAiRenders(
  deps: RenderWorkerDeps = defaultDeps()
): Promise<boolean> {
  const givenUp = await deps.db.query<ClaimedRender>(GIVE_UP_SQL, [
    RENDER_MAX_ATTEMPTS,
    String(STALE_CLAIM_MS),
    RENDER_FAILURE,
  ]);
  for (const render of givenUp) {
    const project = await deps.loadProject(render.project_id, render.user_id).catch(() => null);
    if (project) await deps.notify(render, project, 'failed');
  }

  const rows = await deps.db.query<ClaimedRender>(CLAIM_SQL, [
    RENDER_MAX_ATTEMPTS,
    String(STALE_CLAIM_MS),
  ]);
  const render = rows[0];
  if (!render) return false;

  const startedAt = Date.now();
  const heartbeat = setInterval(() => {
    if (Date.now() - startedAt >= JOB_BUDGET_MS) {
      log.warn(`render ${render.id}: over its budget, claim no longer renewed`);
      clearInterval(heartbeat);
      return;
    }
    deps.db.query(HEARTBEAT_SQL, [render.id]).catch((error: unknown) => {
      log.warn(`render ${render.id}: heartbeat failed: ${(error as Error).message}`);
    });
  }, HEARTBEAT_MS);
  try {
    await processRender(render, deps);
  } catch (error) {
    clearInterval(heartbeat);
    log.warn(`render ${render.id} failed: ${(error as Error).message}`);
    await handleRenderFailure(render, error, deps);
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

async function probeSource(file: string): Promise<SourceProbe> {
  const [meta, streams] = await Promise.all([probeVideoMetadata(file), ffprobe(file)]);
  return {
    width: meta.width,
    height: meta.height,
    hasAudio: streams.streams.some((s) => s.codec_type === 'audio'),
  };
}

async function composeCover(input: {
  framePath: string;
  title: string;
  face: VideoAiTimeline['pieces'][number]['faceBox'] | null;
  fontsAvailable: boolean;
}): Promise<Buffer> {
  const frame = sharp(input.framePath);
  const meta = await frame.metadata();
  const canvas = { width: meta.width ?? 1080, height: meta.height ?? 1920 };
  const title = await renderCoverTitle(
    input.title,
    canvas,
    input.face ?? null,
    input.fontsAvailable
  );
  return frame
    .composite([{ input: title.png, left: title.left, top: title.top }])
    .jpeg({ quality: 90 })
    .toBuffer();
}

export function defaultDeps(): RenderWorkerDeps {
  const db = getPostgresInstance();
  return {
    db: { query: <T>(sql: string, params?: unknown[]) => db.query<T>(sql, params) },
    loadProject: async (projectId, userId) =>
      (await db.query<ProjectRow>(PROJECT_SQL, [projectId, userId]))[0] ?? null,
    loadMedia: loadOwnMedia,
    mediaFile: async (userId, mediaId) => {
      const service = getSharedMediaService();
      const row = await service.getMediaById(userId, mediaId);
      return row ? service.getMediaFilePath(row.file_path) : null;
    },
    proxyFile: (shareToken) => getSharedMediaService().getMediaFilePath(`${shareToken}/media.mp4`),
    probe: probeSource,
    runFfmpeg: async (args, label, limitMs) => {
      await runCapture(args, label, limitMs);
    },
    buildOverlays: buildOverlayImages,
    composeCover,
    postTexts: generatePostTexts,
    createVideoShare: (userId, params) => getSharedMediaService().createVideoShare(userId, params),
    createImageShare: (userId, params) =>
      getSharedMediaService().createImageShare(userId, { ...params, contentOrigin: 'ki' }),
    deleteShare: async (userId, shareToken) => {
      const service = getSharedMediaService();
      // Library items go through the trash, then are purged at once.
      if ((await service.trashShare(userId, shareToken)) === 'ok') {
        await service.purgeShare(shareToken, null);
      }
    },
    notify: async (render, project, outcome) => {
      await createNotification({
        userId: project.user_id,
        type: outcome === 'ready' ? 'video_ai_ready' : 'video_ai_failed',
        title:
          outcome === 'ready' ? 'Dein fertiges Video ist bereit' : 'Fertiges Video fehlgeschlagen',
        body:
          outcome === 'ready'
            ? `„${project.title}“ (Version ${render.version}) liegt in deiner Mediathek.`
            : `Das fertige Video zu „${project.title}“ konnte nicht erstellt werden.`,
        metadata: { videoAiProjectId: project.id, videoAiRenderId: render.id },
        actionUrl: `/studio/ki-schnitt/${project.slug_suffix}`,
      }).catch((error: unknown) => {
        log.warn(`Notification for render ${render.id} failed: ${(error as Error).message}`);
        return null;
      });
    },
    tmpRoot: os.tmpdir(),
  };
}

const worker = createIntervalWorker({
  name: 'VideoAiRender',
  intervalMs: TICK_INTERVAL_MS,
  initialDelayMs: 30_000,
  tick: async () => {
    await drainVideoAiRenders();
  },
});

export function startVideoAiRenderWorker(): void {
  worker.start();
}

export function stopVideoAiRenderWorker(): void {
  worker.stop();
}
