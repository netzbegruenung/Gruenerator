/**
 * ts-rest router for the KI-Schnitt. requireAuth sits at the `/api/video-ai`
 * prefix in routes.ts; `create` additionally behind aiGenerationLimiter +
 * requireAiConsent. The work happens in services/videoAi/videoAiWorker.ts.
 */
import {
  videoAiContract,
  videoAiHighlightTreeUnits,
  videoAiTreeUnits,
} from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { extractLocaleFromRequest } from '../../services/localization/index.js';
import { importUpload } from '../../services/media/uploadImport.js';
import { getSharedMediaService } from '../../services/sharedMediaService.js';
import { probeVideoMetadata } from '../../services/subtitler/videoMetadata.js';
import { getTreeBudget } from '../../services/trees/index.js';
import { completeBrief, reserveVideoAiTrees } from '../../services/videoAi/defaults.js';
import { cutHighlight } from '../../services/videoAi/highlights/cutHighlight.js';
import { dismissHighlight } from '../../services/videoAi/highlights/dismissHighlight.js';
import {
  extractStill,
  resolvePreviewToken,
  resolveStillSource,
} from '../../services/videoAi/highlights/highlightStill.js';
import { checkMaterial } from '../../services/videoAi/material.js';
import { applyDirectOps, reviseProject } from '../../services/videoAi/projectEditing.js';
import {
  cancelVideoAiProject,
  getOwnVideoAiProject,
  hasActiveProject,
  insertVideoAiProject,
  listOwnVideoAiProjects,
  loadOwnMedia,
  loadOwnProjectRow,
  HIGHLIGHTS_NO_CUT_MESSAGE,
  isHighlightsParent,
  markHandedOff,
  selectVersion,
  queueVideoAiRender,
  toProjectDtoWithRenders,
  trashVideoAiProject,
  type MediaForInput,
} from '../../services/videoAi/projectRepository.js';
import { compileTimeline } from '../../services/videoAi/projectTimeline.js';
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

/** Lengths for videos whose Mediathek row has none; unreadable ones stay missing. */
async function probeMissingDurations(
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

export const videoAiContractRouter = s.router(videoAiContract, {
  create: async ({ req, body }) => {
    const user = getUser(req);
    if (await hasActiveProject(user.id)) {
      return {
        status: 409 as const,
        body: { error: 'Ein KI-Schnitt läuft schon. Warte, bis er fertig ist, oder brich ihn ab.' },
      };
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
        brief: completeBrief(material.inputs, mode),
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

  remove: async ({ req, params }) => {
    // 'forbidden' answers like 'not_found': someone else's project does not exist for you.
    const result = await trashVideoAiProject(getUser(req).id, params.id);
    return result === 'ok' ? { status: 200 as const, body: { success: true as const } } : NOT_FOUND;
  },
});

/**
 * A still frame of one highlight proposal. Plain route, not in the contract:
 * the answer is an image for an <img>, not JSON. requireAuth sits at the prefix.
 */
async function sendHighlightStill(req: Request, res: Response): Promise<void> {
  const { id, highlightId } = req.params as { id: string; highlightId: string };
  try {
    const row = await loadOwnProjectRow(id, getUser(req).id);
    const source = row ? resolveStillSource(row, highlightId) : null;
    if (!source) {
      res.status(404).json({ error: 'Vorschlag nicht gefunden.' });
      return;
    }
    const jpeg = await extractStill(source.path, source.seconds, source.centerX);
    // A proposal's range never changes, so the frame does not either.
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(jpeg);
  } catch (error) {
    log.error('highlight still failed', error);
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

export function mountVideoAiContractRouter(app: Application): void {
  app.get('/api/video-ai/projects/:id/highlights/:highlightId/still', (req, res) => {
    void sendHighlightStill(req, res);
  });
  app.get('/api/video-ai/projects/:id/highlights/:highlightId/preview', (req, res) => {
    void redirectHighlightPreview(req, res);
  });
  createExpressEndpoints(videoAiContract, videoAiContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'videoAiContract'),
  });
}
