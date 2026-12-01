/**
 * ts-rest contract for canvas-document CRUD (`/api/canvas`).
 *
 * Covers the routes from apps/api/routes/canvas/canvasContractRouter.ts.
 * All routes require authentication (requireAuth is applied at the /api/canvas
 * prefix in routes.ts).
 *
 * Route ordering: `resize` and `clone` are literal sub-paths under `:id`
 * (POST /:id/resize, POST /:id/clone), distinct from `get`/`update`/`remove`
 * which share the `:id` param.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  canvasCloneResponseSchema,
  canvasDocumentSchema,
  canvasErrorResponseSchema,
  canvasListResponseSchema,
  canvasMessageResponseSchema,
  canvasResizeResponseSchema,
  canvasRestoreResponseSchema,
  canvasSharepicOpsBodySchema,
  canvasStateQuerySchema,
  canvasStateResponseSchema,
  canvasFromVariantBodySchema,
  canvasFromVariantResponseSchema,
  generateCanvasDeckBodySchema,
  canvasVersionListResponseSchema,
  canvasVersionResponseSchema,
  createCanvasBodySchema,
  replaceCanvasPagesBodySchema,
  resizeCanvasBodySchema,
  updateCanvasBodySchema,
} from '../schemas/canvas.js';
import { canvasAiCheckBodySchema, canvasAiCheckResponseSchema } from '../schemas/canvasAi.js';
import { sharepicUpdatedEventSchema } from '../schemas/chatStreamEvents.js';

const c = initContract();

export const canvasContract = c.router(
  {
    /** GET /api/canvas — canvases owned by, shared with, or group-shared to the caller. */
    list: {
      method: 'GET',
      path: '/api/canvas',
      responses: {
        200: canvasListResponseSchema,
        401: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'List the current user canvases',
    },

    /** POST /api/canvas — create a canvas (collaborative_documents + sidecar). */
    create: {
      method: 'POST',
      path: '/api/canvas',
      body: createCanvasBodySchema,
      responses: {
        201: canvasDocumentSchema,
        400: canvasErrorResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Create a canvas',
    },

    /** POST /api/canvas/from-variant — server-authoritative mint of a chat sharepic variant. */
    fromVariant: {
      method: 'POST',
      path: '/api/canvas/from-variant',
      body: canvasFromVariantBodySchema,
      responses: {
        201: canvasFromVariantResponseSchema,
        400: canvasErrorResponseSchema,
        401: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Mint a canvas from an unminted chat sharepic variant',
    },

    /** POST /api/canvas/generate-deck — AI presentation as a canvas deck. */
    generateDeck: {
      method: 'POST',
      path: '/api/canvas/generate-deck',
      body: generateCanvasDeckBodySchema,
      responses: {
        201: canvasDocumentSchema,
        400: canvasErrorResponseSchema,
        401: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Generate a presentation from a prompt as a canvas deck',
    },

    /** POST /api/canvas/ai-check — vision check of a page after an AI edit (fail-soft). */
    aiCheck: {
      method: 'POST',
      path: '/api/canvas/ai-check',
      body: canvasAiCheckBodySchema,
      responses: {
        200: canvasAiCheckResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        429: canvasErrorResponseSchema,
      },
      summary: 'Vision check of a canvas page after an AI edit',
    },

    /** POST /api/canvas/:id/resize — duplicate into a new format. */
    resize: {
      method: 'POST',
      path: '/api/canvas/:id/resize',
      pathParams: z.object({ id: z.string() }),
      body: resizeCanvasBodySchema,
      responses: {
        201: canvasResizeResponseSchema,
        400: canvasErrorResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Duplicate a canvas with a new output format',
    },

    /** POST /api/canvas/:id/clone — deep-copy a canvas the caller can read. */
    clone: {
      method: 'POST',
      path: '/api/canvas/:id/clone',
      pathParams: z.object({ id: z.string() }),
      body: z.object({}).optional(),
      responses: {
        201: canvasCloneResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        409: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Clone a canvas',
    },

    /** GET /api/canvas/:id/state — current merged state (Yjs-aware). */
    getState: {
      method: 'GET',
      path: '/api/canvas/:id/state',
      pathParams: z.object({ id: z.string() }),
      query: canvasStateQuerySchema,
      responses: {
        200: canvasStateResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        409: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Get the current canvas state (live Yjs or initial_state fallback)',
    },

    /** GET /api/canvas/:id/versions — chat-edit version history (newest first). */
    listVersions: {
      method: 'GET',
      path: '/api/canvas/:id/versions',
      pathParams: z.object({ id: z.string() }),
      responses: {
        200: canvasVersionListResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'List chat-edit state versions of a canvas',
    },

    /** GET /api/canvas/:id/versions/:version — one version snapshot. */
    getVersion: {
      method: 'GET',
      path: '/api/canvas/:id/versions/:version',
      pathParams: z.object({ id: z.string(), version: z.coerce.number().int() }),
      responses: {
        200: canvasVersionResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Get a single canvas state version',
    },

    /** POST /api/canvas/:id/versions/:version/restore — re-apply as new version. */
    restoreVersion: {
      method: 'POST',
      path: '/api/canvas/:id/versions/:version/restore',
      pathParams: z.object({ id: z.string(), version: z.coerce.number().int() }),
      body: z.object({}).optional(),
      responses: {
        200: canvasRestoreResponseSchema,
        400: canvasErrorResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        409: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Restore a canvas state version (applied as a new version)',
    },

    /** GET /api/canvas/:id — a single canvas the caller can access. */
    get: {
      method: 'GET',
      path: '/api/canvas/:id',
      pathParams: z.object({ id: z.string() }),
      responses: {
        200: canvasDocumentSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Get a single canvas',
    },

    /** PATCH /api/canvas/:id — update title / thumbnail / page_count / format. */
    update: {
      method: 'PATCH',
      path: '/api/canvas/:id',
      pathParams: z.object({ id: z.string() }),
      body: updateCanvasBodySchema,
      responses: {
        200: canvasMessageResponseSchema,
        400: canvasErrorResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Update a canvas',
    },

    /** PUT /api/canvas/:id/pages — replace every page (the sharepic creator's autosave). */
    replacePages: {
      method: 'PUT',
      path: '/api/canvas/:id/pages',
      pathParams: z.object({ id: z.string() }),
      body: replaceCanvasPagesBodySchema,
      responses: {
        200: canvasMessageResponseSchema,
        400: canvasErrorResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        409: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Replace the pages of a canvas',
    },

    /** POST /api/canvas/:id/sharepic-ops — quick edit: chat-edit operations applied as a new version. */
    sharepicOps: {
      method: 'POST',
      path: '/api/canvas/:id/sharepic-ops',
      pathParams: z.object({ id: z.string() }),
      body: canvasSharepicOpsBodySchema,
      responses: {
        200: sharepicUpdatedEventSchema,
        400: canvasErrorResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        409: canvasErrorResponseSchema,
        422: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Apply sharepic edit operations to a canvas (writes a version)',
    },

    /** DELETE /api/canvas/:id — soft-delete (owners only). */
    remove: {
      method: 'DELETE',
      path: '/api/canvas/:id',
      pathParams: z.object({ id: z.string() }),
      responses: {
        200: canvasMessageResponseSchema,
        401: canvasErrorResponseSchema,
        403: canvasErrorResponseSchema,
        404: canvasErrorResponseSchema,
        500: canvasErrorResponseSchema,
      },
      summary: 'Delete a canvas',
    },
  },
  { pathPrefix: '' }
);
