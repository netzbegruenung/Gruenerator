/**
 * ts-rest contract for the KI-Schnitt. Mounted behind requireAuth; the work
 * happens in apps/api/services/videoAi/videoAiWorker.ts and the page polls `get`.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  importVideoAiUploadBodySchema,
  importVideoAiUploadResponseSchema,
  applyVideoAiOpsBodySchema,
  reviseVideoAiBodySchema,
  reviseVideoAiResponseSchema,
  setVideoAiChangeBodySchema,
  videoAiTimelineSchema,
  addVideoAiMaterialBodySchema,
  chooseVideoAiThemesBodySchema,
  chooseVideoAiThemesResponseSchema,
  createVideoAiProjectBodySchema,
  createVideoAiProjectResponseSchema,
  cutVideoAiHighlightResponseSchema,
  dismissVideoAiHighlightBodySchema,
  videoAiErrorSchema,
  createVideoAiRenderBodySchema,
  renameVideoAiProjectBodySchema,
  updateVideoAiRenderBodySchema,
  videoAiRenderDtoSchema,
  videoAiProjectDtoSchema,
  videoAiProjectListItemSchema,
} from '../schemas/videoAi.js';

const c = initContract();

export const videoAiContract = c.router(
  {
    /** Checks the material, books the trees and queues the job. */
    create: {
      method: 'POST',
      path: '/api/video-ai/projects',
      body: createVideoAiProjectBodySchema,
      responses: {
        202: createVideoAiProjectResponseSchema,
        400: videoAiErrorSchema,
        409: videoAiErrorSchema,
        429: videoAiErrorSchema,
        503: videoAiErrorSchema,
      },
      summary: 'Queue a KI-Schnitt from Mediathek items',
    },
    /** Videos over 50 MB and audio reach the Mediathek this way. */
    importUpload: {
      method: 'POST',
      path: '/api/video-ai/uploads',
      body: importVideoAiUploadBodySchema,
      responses: {
        201: importVideoAiUploadResponseSchema,
        400: videoAiErrorSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Take a finished resumable upload into the Mediathek',
    },
    list: {
      method: 'GET',
      path: '/api/video-ai/projects',
      responses: {
        200: z.object({ projects: z.array(videoAiProjectListItemSchema) }),
      },
      summary: 'List own KI-Schnitt projects',
    },
    /** :ref = slug suffix or raw uuid */
    get: {
      method: 'GET',
      path: '/api/video-ai/projects/:ref',
      pathParams: z.object({ ref: z.string().min(1).max(200) }),
      responses: {
        200: videoAiProjectDtoSchema,
        404: videoAiErrorSchema,
      },
      summary: 'Get an own KI-Schnitt project',
    },
    /** Stops a queued or running job; what was analysed so far stays. */
    cancel: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/cancel',
      pathParams: z.object({ id: z.string().guid() }),
      body: c.noBody(),
      responses: {
        200: z.object({ success: z.literal(true) }),
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Cancel a running KI-Schnitt',
    },
    /** Queues a failed or cancelled project again with the same files; books the trees anew. */
    retry: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/retry',
      pathParams: z.object({ id: z.string().guid() }),
      body: c.noBody(),
      responses: {
        202: videoAiProjectDtoSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
        429: videoAiErrorSchema,
        503: videoAiErrorSchema,
      },
      summary: 'Run a failed KI-Schnitt again',
    },
    /** More files for a finished cut; the job looks at them and leaves the cut as it is. */
    addMaterial: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/material',
      pathParams: z.object({ id: z.string().guid() }),
      body: addVideoAiMaterialBodySchema,
      responses: {
        202: videoAiProjectDtoSchema,
        400: videoAiErrorSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
        429: videoAiErrorSchema,
        503: videoAiErrorSchema,
      },
      summary: 'Add files to a finished cut',
    },
    /** Answers "which topic?": the project becomes the first reel, every further one is new. */
    chooseThemes: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/themes',
      pathParams: z.object({ id: z.string().guid() }),
      body: chooseVideoAiThemesBodySchema,
      responses: {
        202: chooseVideoAiThemesResponseSchema,
        400: videoAiErrorSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Cut one reel per chosen topic',
    },
    rename: {
      method: 'PATCH',
      path: '/api/video-ai/projects/:id',
      pathParams: z.object({ id: z.string().guid() }),
      body: renameVideoAiProjectBodySchema,
      responses: {
        200: videoAiProjectDtoSchema,
        404: videoAiErrorSchema,
      },
      summary: 'Rename a KI-Schnitt project',
    },
    /** Cuts one proposal of a highlights project into a normal KI-Schnitt child project. */
    cutHighlight: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/highlights/:highlightId/cut',
      pathParams: z.object({ id: z.string().guid(), highlightId: z.string().min(1).max(40) }),
      body: c.noBody(),
      responses: {
        200: cutVideoAiHighlightResponseSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
        429: videoAiErrorSchema,
        503: videoAiErrorSchema,
      },
      summary: 'Cut a highlight proposal into a KI-Schnitt project',
    },
    /** "Verwerfen" on a highlight card, and its undo. Free, no model. */
    dismissHighlight: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/highlights/:highlightId/dismiss',
      pathParams: z.object({ id: z.string().guid(), highlightId: z.string().min(1).max(40) }),
      body: dismissVideoAiHighlightBodySchema,
      responses: {
        200: z.object({ success: z.literal(true) }),
        404: videoAiErrorSchema,
      },
      summary: 'Hide or show a highlight proposal',
    },
    /** Direct changes from the preview; free, no model. Creates a new version. */
    applyOps: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/ops',
      pathParams: z.object({ id: z.string().guid() }),
      body: applyVideoAiOpsBodySchema,
      responses: {
        200: videoAiProjectDtoSchema,
        400: videoAiErrorSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Apply direct changes to a KI-Schnitt',
    },
    /** A correction round with Gemma; answers when the new version is stored. */
    revise: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/revise',
      pathParams: z.object({ id: z.string().guid() }),
      body: reviseVideoAiBodySchema,
      responses: {
        200: reviseVideoAiResponseSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
        429: videoAiErrorSchema,
        503: videoAiErrorSchema,
      },
      summary: 'Revise a KI-Schnitt from feedback',
    },
    /** One change of a round back or on again; free, no model. */
    setChange: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/changes/:changeId',
      pathParams: z.object({ id: z.string().guid(), changeId: z.string().min(1).max(40) }),
      body: setVideoAiChangeBodySchema,
      responses: {
        200: videoAiProjectDtoSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Take back or restore a single change of a KI-Schnitt',
    },
    selectVersion: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/versions/:version/select',
      pathParams: z.object({ id: z.string().guid(), version: z.coerce.number().int().min(1) }),
      body: c.noBody(),
      responses: {
        200: videoAiProjectDtoSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Go back to an earlier version',
    },
    /** "Im Editor weiterbearbeiten": ends the correction rounds. */
    handOff: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/hand-off',
      pathParams: z.object({ id: z.string().guid() }),
      body: c.noBody(),
      responses: {
        200: videoAiProjectDtoSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Hand a KI-Schnitt over to the editor',
    },
    /** The compiled plan for the editor; `version` defaults to the current one. */
    timeline: {
      method: 'GET',
      path: '/api/video-ai/projects/:id/timeline',
      pathParams: z.object({ id: z.string().guid() }),
      query: z.object({ version: z.coerce.number().int().min(1).optional() }),
      responses: {
        200: videoAiTimelineSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Get the compiled timeline of a KI-Schnitt version',
    },
    /** Queues a server render of one version; a running one for it is returned instead. */
    createRender: {
      method: 'POST',
      path: '/api/video-ai/projects/:id/renders',
      pathParams: z.object({ id: z.string().guid() }),
      body: createVideoAiRenderBodySchema,
      responses: {
        202: videoAiRenderDtoSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Render a KI-Schnitt version to a finished video',
    },
    updateRender: {
      method: 'PATCH',
      path: '/api/video-ai/projects/:id/renders/:renderId',
      pathParams: z.object({ id: z.string().guid(), renderId: z.string().guid() }),
      body: updateVideoAiRenderBodySchema,
      responses: {
        200: videoAiRenderDtoSchema,
        404: videoAiErrorSchema,
        409: videoAiErrorSchema,
      },
      summary: 'Change the post texts or the cover of a finished video',
    },
    remove: {
      method: 'DELETE',
      path: '/api/video-ai/projects/:id',
      pathParams: z.object({ id: z.string().guid() }),
      body: c.noBody(),
      responses: {
        200: z.object({ success: z.literal(true) }),
        404: videoAiErrorSchema,
      },
      summary: 'Move a KI-Schnitt project to the Papierkorb',
    },
  },
  { pathPrefix: '' }
);
