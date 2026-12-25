/**
 * ts-rest contract for the Wrapped admin page (`/admin/wrapped`): which
 * stories are computed and published, and the run that checks, computes or
 * publishes them.
 *
 * Mounted under `/api/auth/admin/wrapped`: `requireAuth` at the prefix
 * (routes.ts), every handler checks `requireInstanceAdmin` itself.
 */
import { initContract } from '@ts-rest/core';

import {
  wrappedAdminStatusSchema,
  wrappedComputeBodySchema,
  wrappedComputeResponseSchema,
  wrappedErrorResponseSchema,
} from '../schemas/wrapped.js';

const c = initContract();

const ERRORS = {
  401: wrappedErrorResponseSchema,
  403: wrappedErrorResponseSchema,
  500: wrappedErrorResponseSchema,
} as const;

export const adminWrappedContract = c.router(
  {
    getStatus: {
      method: 'GET',
      path: '/api/auth/admin/wrapped',
      responses: { 200: wrappedAdminStatusSchema, ...ERRORS },
      summary: 'Wrapped stories of the current edition with their state (admin)',
    },
    /** `dry` reports coverage, `compute` writes drafts, `publish` releases them. */
    run: {
      method: 'POST',
      path: '/api/auth/admin/wrapped/run',
      body: wrappedComputeBodySchema,
      responses: { 200: wrappedComputeResponseSchema, 400: wrappedErrorResponseSchema, ...ERRORS },
      summary: 'Check, compute or publish the Wrapped stories (admin)',
    },
  },
  { pathPrefix: '' }
);
