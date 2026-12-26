/**
 * ts-rest router for the KI-Schnitt. requireAuth sits at the `/api/video-ai`
 * prefix in routes.ts; `create` additionally behind aiGenerationLimiter +
 * requireAiConsent. The work happens in services/videoAi/videoAiWorker.ts.
 */
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import {
  videoAiContract,
  videoAiHighlightTreeUnits,
  videoAiTreeUnits,
} from '@gruenerator/contracts';
import { slugifyName } from '@gruenerator/shared/utils';
import { createExpressEndpoints, initServer } from '@ts-rest/express';
import { z } from 'zod';

import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { importUpload } from '../../services/media/uploadImport.js';
import { getSharedMediaService } from '../../services/sharedMediaService.js';
import { probeVideoMetadata } from '../../services/subtitler/videoMetadata.js';
import { getTreeBudget } from '../../services/trees/index.js';
import { addMaterial } from '../../services/videoAi/addMaterial.js';
import { completeBrief, reserveVideoAiTrees } from '../../services/videoAi/defaults.js';
import { cutHighlight } from '../../services/videoAi/highlights/cutHighlight.js';
import { dismissHighlight } from '../../services/videoAi/highlights/dismissHighlight.js';
import {
  extractStill,
  resolveMaterialStill,
  resolvePreviewToken,
  resolveStillSource,
} from '../../services/videoAi/highlights/highlightStill.js';
import { checkMaterial } from '../../services/videoAi/material.js';
import { applyDirectOps, reviseProject, setChange } from '../../services/videoAi/projectEditing.js';
import {
  cancelVideoAiProject,
  getOwnVideoAiProject,
  hasActiveProject,
  insertVideoAiProject,
  listOwnVideoAiProjects,
  loadOwnMedia,
  loadOwnProjectRow,
  probeMissingDurations,
  HIGHLIGHTS_NO_CUT_MESSAGE,
  isHighlightsParent,
  markHandedOff,
  selectVersion,
  queueVideoAiRender,
  renameVideoAiProject,
  requeueVideoAiProject,
  toProjectDtoWithRenders,
  toRenderDto,
  trashVideoAiProject,
  type MediaForInput,
  type ProjectRow,
} from '../../services/videoAi/projectRepository.js';
import { compileTimeline } from '../../services/videoAi/projectTimeline.js';
import { loadOwnRender, updateRender } from '../../services/videoAi/render/renderSettings.js';
import { postTextsFile, zipChunks } from '../../services/videoAi/render/renderZip.js';
import { chooseThemes } from '../../services/videoAi/themes/chooseThemes.js';
import { isRetryPaid } from '../../services/videoAi/uploadPrice.js';
import { STALE_CLAIM_MS } from '../../services/videoAi/videoAiWorker.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request, Response } from 'express';

const log = createLogger('videoAiContract');
const s = initServer();

const NOT_FOUND = { status: 404 as const, body: { error: 'KI-Schnitt nicht gefunden.' } };

/** Takes any request shape: coerced numeric params do not fit Express's own `Request`. */
function getUser(req: Pick<Request, 'user'>): UserProfile {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user;
}

const ALREADY_RUNNING = 'Ein KI-Schnitt läuft schon. Warte, bis er fertig ist, oder brich ihn ab.';

/** What a retry books: the same price as the first run, or nothing while that one still counts. */
async function retryUnits(
  userId: string,
  row: ProjectRow
): Promise<{ ok: true; units: number | null } | { ok: false; error: string }> {
  const mode = row.brief.mode ?? 'statement';
  if (await isRetryPaid(row.id)) return { ok: true, units: null };
  if (row.parent_project_id !== null) {
    // A highlight child is its saved selection; the long source is not read again.
    const words = row.analysis?.clips.flatMap((c) => c.words) ?? [];
    if (words.length === 0) {
      return { ok: false, error: 'Dieser Clip lässt sich nicht erneut starten.' };
    }
    return { ok: true, units: videoAiTreeUnits(words[words.length - 1].end - words[0].start) };
  }
  const media = await loadOwnMedia(
    userId,
    row.inputs.map((i) => i.mediaId)
  );
  const material = checkMaterial(row.inputs, media, await probeMissingDurations(media), mode);
  if (!material.ok) return material;
  return {
    ok: true,
    units:
      mode === 'highlights'
        ? videoAiHighlightTreeUnits(material.clipSeconds)
        : videoAiTreeUnits(material.clipSeconds),
  };
}

export const videoAiContractRouter = s.router(videoAiContract, {
  create: async ({ req, body }) => {
    const user = getUser(req);
    if (await hasActiveProject(user.id)) {
      return { status: 409 as const, body: { error: ALREADY_RUNNING } };
    }

    const media = await loadOwnMedia(
      user.id,
      body.inputs.map((i) => i.mediaId)
    );
    const mode = body.mode ?? 'statement';
    const material = checkMaterial(body.inputs, media, await probeMissingDurations(media), mode);
    if (!material.ok) return { status: 400 as const, body: { error: material.error } };

    const units =
      mode === 'highlights'
        ? videoAiHighlightTreeUnits(material.clipSeconds)
        : videoAiTreeUnits(material.clipSeconds);
    const reservation = await reserveVideoAiTrees(user.id, units);
    if (!reservation.ok) return { status: reservation.status, body: { error: reservation.error } };

    let created: { id: string; slugSuffix: string };
    try {
      created = await insertVideoAiProject({
        userId: user.id,
        brief: completeBrief(material.inputs, mode, body),
        inputs: material.inputs,
        locale: extractLocaleFromRequest(req) === 'de-AT' ? 'de-AT' : 'de-DE',
        treeUnits: units,
        treeDay: reservation.day,
      });
    } catch (error) {
      await getTreeBudget().release(user.id, units, reservation.day);
      throw error;
    }
    log.info(
      `KI-Schnitt ${created.id} queued (${material.clipSeconds.toFixed(0)} s, ${units} units)`
    );
    return { status: 202 as const, body: created };
  },

  importUpload: async ({ req, body }) => {
    const result = await importUpload(getUser(req).id, body.uploadId, body.title ?? null);
    if (!result.ok) return { status: result.status, body: { error: result.error } };
    return {
      status: 201 as const,
      body: {
        mediaId: result.mediaId,
        mediaType: result.mediaType,
        title: result.title,
        durationSeconds: result.durationSeconds,
      },
    };
  },

  list: async ({ req }) => ({
    status: 200 as const,
    body: { projects: await listOwnVideoAiProjects(getUser(req).id) },
  }),

  get: async ({ req, params }) => {
    const project = await getOwnVideoAiProject(params.ref, getUser(req).id);
    return project ? { status: 200 as const, body: project } : NOT_FOUND;
  },

  cancel: async ({ req, params }) => {
    const userId = getUser(req).id;
    const cancelled = await cancelVideoAiProject(params.id, userId);
    if (cancelled) {
      if (cancelled.refundUnits > 0 && cancelled.treeDay) {
        await getTreeBudget().release(userId, cancelled.refundUnits, cancelled.treeDay);
      }
      return { status: 200 as const, body: { success: true as const } };
    }
    return (await getOwnVideoAiProject(params.id, userId))
      ? { status: 409 as const, body: { error: 'Der KI-Schnitt läuft nicht mehr.' } }
      : NOT_FOUND;
  },

  retry: async ({ req, params }) => {
    const userId = getUser(req).id;
    const row = await loadOwnProjectRow(params.id, userId);
    if (!row) return NOT_FOUND;
    if (row.status !== 'failed' && row.status !== 'cancelled') {
      return {
        status: 409 as const,
        body: {
          error: 'Nur ein fehlgeschlagener oder abgebrochener KI-Schnitt lässt sich neu starten.',
        },
      };
    }
    if (await hasActiveProject(userId)) {
      return { status: 409 as const, body: { error: ALREADY_RUNNING } };
    }
    const price = await retryUnits(userId, row);
    if (!price.ok) return { status: 409 as const, body: { error: price.error } };
    const reservation =
      price.units !== null
        ? await reserveVideoAiTrees(userId, price.units)
        : ({ ok: true, day: null } as const);
    if (!reservation.ok) return { status: reservation.status, body: { error: reservation.error } };
    const release = async () => {
      if (price.units !== null && reservation.day) {
        await getTreeBudget().release(userId, price.units, reservation.day);
      }
    };

    let queued: ProjectRow | null;
    try {
      queued = await requeueVideoAiProject({
        id: row.id,
        userId,
        treeUnits: price.units,
        treeDay: reservation.day,
        staleClaimMs: STALE_CLAIM_MS,
      });
    } catch (error) {
      await release();
      throw error;
    }
    if (!queued) {
      await release();
      return {
        status: 409 as const,
        body: {
          error:
            'Der KI-Schnitt lässt sich gerade nicht neu starten. Warte ein paar Minuten und versuch es noch einmal.',
        },
      };
    }
    return { status: 202 as const, body: await toProjectDtoWithRenders(queued) };
  },

  addMaterial: async ({ req, params, body }) => {
    const userId = getUser(req).id;
    const result = await addMaterial(userId, params.id, body.inputs);
    if (!result.ok) return { status: result.status, body: { error: result.error } };
    const row = await loadOwnProjectRow(params.id, userId);
    return row ? { status: 202 as const, body: await toProjectDtoWithRenders(row) } : NOT_FOUND;
  },

  chooseThemes: async ({ req, params, body }) => {
    const result = await chooseThemes(getUser(req).id, params.id, body);
    return result.ok
      ? { status: 202 as const, body: { projects: result.projects } }
      : { status: result.status, body: { error: result.error } };
  },

  rename: async ({ req, params, body }) => {
    const row = await renameVideoAiProject(params.id, getUser(req).id, body.title);
    return row ? { status: 200 as const, body: await toProjectDtoWithRenders(row) } : NOT_FOUND;
  },

  cutHighlight: async ({ req, params }) => {
    const result = await cutHighlight(getUser(req).id, params.id, params.highlightId);
    return result.ok
      ? {
          status: 200 as const,
          body: { projectId: result.projectId, slugSuffix: result.slugSuffix },
        }
      : { status: result.status, body: { error: result.error } };
  },

  dismissHighlight: async ({ req, params, body }) =>
    (await dismissHighlight(getUser(req).id, params.id, params.highlightId, body.dismissed))
      ? { status: 200 as const, body: { success: true as const } }
      : { status: 404 as const, body: { error: 'Vorschlag nicht gefunden.' } },

  applyOps: async ({ req, params, body }) => {
    const result = await applyDirectOps(params.id, getUser(req).id, body);
    return result.ok
      ? { status: 200 as const, body: await toProjectDtoWithRenders(result.row) }
      : { status: result.status as 400 | 404 | 409, body: { error: result.error } };
  },

  revise: async ({ req, params, body }) => {
    const result = await reviseProject(params.id, getUser(req).id, body);
    return result.ok
      ? {
          status: 200 as const,
          body: { project: await toProjectDtoWithRenders(result.row), reply: result.reply },
        }
      : { status: result.status as 404 | 409 | 429 | 503, body: { error: result.error } };
  },

  setChange: async ({ req, params, body }) => {
    const result = await setChange(params.id, getUser(req).id, params.changeId, body);
    return result.ok
      ? { status: 200 as const, body: await toProjectDtoWithRenders(result.row) }
      : { status: result.status as 404 | 409, body: { error: result.error } };
  },

  selectVersion: async ({ req, params }) => {
    const userId = getUser(req).id;
    const row = await selectVersion(params.id, userId, params.version);
    if (row) return { status: 200 as const, body: await toProjectDtoWithRenders(row) };
    const existing = await loadOwnProjectRow(params.id, userId);
    if (!existing) return NOT_FOUND;
    return {
      status: 409 as const,
      body: {
        error: isHighlightsParent(existing)
          ? HIGHLIGHTS_NO_CUT_MESSAGE
          : 'Diese Version lässt sich nicht wählen.',
      },
    };
  },

  handOff: async ({ req, params }) => {
    const userId = getUser(req).id;
    const row = await markHandedOff(params.id, userId);
    if (row) return { status: 200 as const, body: await toProjectDtoWithRenders(row) };
    const existing = await loadOwnProjectRow(params.id, userId);
    if (!existing) return NOT_FOUND;
    return {
      status: 409 as const,
      body: {
        error:
          existing.status === 'ready' && isHighlightsParent(existing)
            ? HIGHLIGHTS_NO_CUT_MESSAGE
            : 'Der KI-Schnitt ist noch nicht fertig.',
      },
    };
  },

  timeline: async ({ req, params, query }) => {
    const userId = getUser(req).id;
    const row = await loadOwnProjectRow(params.id, userId);
    if (!row) return NOT_FOUND;
    const wanted = query.version ?? row.current_version;
    const version = row.versions.find((v) => v.version === wanted);
    if (!row.analysis || !version) {
      if (isHighlightsParent(row)) {
        return { status: 409 as const, body: { error: HIGHLIGHTS_NO_CUT_MESSAGE } };
      }
      return { status: 409 as const, body: { error: 'Diese Version gibt es (noch) nicht.' } };
    }
    const media = await loadOwnMedia(
      userId,
      row.inputs.map((i) => i.mediaId)
    );
    const tokens = new Map(media.map((m) => [m.id, m.share_token]));
    return { status: 200 as const, body: compileTimeline(row, row.analysis, version, tokens) };
  },

  createRender: async ({ req, params, body }) => {
    const result = await queueVideoAiRender(params.id, getUser(req).id, body.version);
    return result.ok
      ? { status: 202 as const, body: result.render }
      : { status: result.status, body: { error: result.error } };
  },

  updateRender: async ({ req, params, body }) => {
    const result = await updateRender(params.id, params.renderId, getUser(req).id, body);
    return result.ok
      ? { status: 200 as const, body: result.render }
      : { status: result.status, body: { error: result.error } };
  },

  remove: async ({ req, params }) => {
    // 'forbidden' answers like 'not_found': someone else's project does not exist for you.
    const result = await trashVideoAiProject(getUser(req).id, params.id);
    return result === 'ok' ? { status: 200 as const, body: { success: true as const } } : NOT_FOUND;
  },
});

/**
 * A still frame of the material, for an <img>. Plain routes, not in the
 * contract: the answer is no JSON. requireAuth sits at the prefix.
 */
async function sendStill(
  req: Request,
  res: Response,
  resolve: (row: ProjectRow) => ReturnType<typeof resolveStillSource>
): Promise<void> {
  try {
    const row = await loadOwnProjectRow(req.params.id as string, getUser(req).id);
    const source = row ? resolve(row) : null;
    if (!source) {
      res.status(404).json({ error: 'Vorschaubild nicht gefunden.' });
      return;
    }
    const jpeg = await extractStill(source.path, source.seconds, source.centerX);
    // Neither a proposal's range nor a sentence's ever changes, so the frame does not either.
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(jpeg);
  } catch (error) {
    log.error('still failed', error);
    if (!res.headersSent) res.status(500).json({ error: 'Vorschaubild nicht verfügbar.' });
  }
}

/**
 * The hover preview of a highlight card: a redirect to the clip's proxy stream,
 * which answers range requests, so the card loads only the part it plays.
 * Owner-checked here, so the proxy's share token never reaches the DTO.
 */
async function redirectHighlightPreview(req: Request, res: Response): Promise<void> {
  const { id, highlightId } = req.params as { id: string; highlightId: string };
  try {
    const row = await loadOwnProjectRow(id, getUser(req).id);
    const token = row ? resolvePreviewToken(row, highlightId) : null;
    if (!token) {
      res.status(404).json({ error: 'Vorschlag nicht gefunden.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.redirect(302, `/api/share/${encodeURIComponent(token)}/stream`);
  } catch (error) {
    log.error('highlight preview failed', error);
    if (!res.headersSent) res.status(500).json({ error: 'Vorschau nicht verfügbar.' });
  }
}

async function sendRenderZip(req: Request, res: Response): Promise<void> {
  const { id, renderId } = req.params as { id: string; renderId: string };
  const userId = getUser(req).id;
  try {
    const project = z.guid().safeParse(renderId).success
      ? await loadOwnProjectRow(id, userId)
      : null;
    const row = project && (await loadOwnRender(project.id, renderId, userId));
    const render = row ? toRenderDto(row) : null;
    const service = getSharedMediaService();
    const fileOf = async (token: string | null) => {
      const share = token ? await service.getShareByToken(token) : null;
      return share?.user_id === userId ? service.getMediaFilePath(share.file_path) : null;
    };
    const video = await fileOf(render?.videoShareToken ?? null);
    if (!project || !render || !video) {
      res.status(404).json({ error: 'Dieses Video gibt es nicht (mehr).' });
      return;
    }
    const cover = await fileOf(render.coverShareToken);
    const name = slugifyName(project.title, 'ki-schnitt');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${name}.zip"`);
    await pipeline(
      Readable.from(
        zipChunks([
          { name: `${name}.mp4`, path: video },
          ...(cover ? [{ name: 'titelbild.jpg', path: cover }] : []),
          ...(render.postTexts
            ? [{ name: 'post-texte.txt', text: postTextsFile(render.postTexts) }]
            : []),
        ])
      ),
      res
    );
  } catch (error) {
    // The person closed the page during the download.
    if ((error as NodeJS.ErrnoException).code === 'ERR_STREAM_PREMATURE_CLOSE') return;
    log.error('zip failed', error);
    if (!res.headersSent) res.status(500).json({ error: 'Das ZIP ließ sich nicht erstellen.' });
  }
}

export function mountVideoAiContractRouter(app: Application): void {
  app.get('/api/video-ai/projects/:id/renders/:renderId/zip', (req, res) => {
    void sendRenderZip(req, res);
  });
  app.get('/api/video-ai/projects/:id/highlights/:highlightId/still', (req, res) => {
    void sendStill(req, res, (row) => resolveStillSource(row, req.params.highlightId));
  });
  // `ref` is a sentence (`c1.s3`) or a clip (`c1`).
  app.get('/api/video-ai/projects/:id/stills/:ref', (req, res) => {
    void sendStill(req, res, (row) => resolveMaterialStill(row.analysis, req.params.ref));
  });
  app.get('/api/video-ai/projects/:id/highlights/:highlightId/preview', (req, res) => {
    void redirectHighlightPreview(req, res);
  });
  createExpressEndpoints(videoAiContract, videoAiContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'videoAiContract'),
  });
}
