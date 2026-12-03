/**
 * ts-rest contract for Grünerator Wrapped (`/api/wrapped`).
 *
 * Mirrors apps/api/routes/wrapped/wrappedContractRouter.ts. Middleware sits on
 * the prefix in routes.ts: `/api/wrapped/*` → requireAuth,
 * `/api/internal/*` → requireAdminToken.
 */
import { initContract } from '@ts-rest/core';

import {
  wrappedComputeBodySchema,
  wrappedComputeResponseSchema,
  wrappedErrorResponseSchema,
  wrappedIndexResponseSchema,
  wrappedLvParamsSchema,
  wrappedLvSchema,
  wrappedMeSchema,
  wrappedPreviewQuerySchema,
} from '../schemas/wrapped.js';

const c = initContract();

const errors = {
  401: wrappedErrorResponseSchema,
  500: wrappedErrorResponseSchema,
} as const;

export const wrappedContract = c.router(
  {
    /** The edition, the frozen platform story and the LV stories this instance offers. */
    getIndex: {
      method: 'GET',
      path: '/api/wrapped',
      query: wrappedPreviewQuerySchema,
      responses: { 200: wrappedIndexResponseSchema, ...errors },
      summary: 'Get the Wrapped edition and its platform story',
    },
    /** The personal chapter, computed live and never stored. */
    getMe: {
      method: 'GET',
      path: '/api/wrapped/me',
      responses: { 200: wrappedMeSchema, ...errors },
      summary: "Get the current user's year in numbers",
    },
    /** One Landesverband story; 404 until it is published (or, with preview, computed). */
    getLv: {
      method: 'GET',
      path: '/api/wrapped/lv/:lvId',
      pathParams: wrappedLvParamsSchema,
      query: wrappedPreviewQuerySchema,
      responses: { 200: wrappedLvSchema, 404: wrappedErrorResponseSchema, ...errors },
      summary: 'Get the Wrapped story of one Landesverband',
    },
    /** Admin token: `dry` reports coverage, `compute` writes drafts, `publish` releases them. */
    compute: {
      method: 'POST',
      path: '/api/internal/wrapped/compute',
      body: wrappedComputeBodySchema,
      responses: {
        200: wrappedComputeResponseSchema,
        400: wrappedErrorResponseSchema,
        ...errors,
      },
      summary: 'Compute, check or publish the Wrapped snapshots (admin token)',
    },
  },
  { pathPrefix: '' }
);
