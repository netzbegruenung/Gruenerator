/**
 * ts-rest contract for the render benchmark of animated reels.
 *
 * Mounted under `/api/auth/admin/render-benchmark`: `requireAuth` at the
 * prefix (routes.ts), every handler checks `requireInstanceAdmin` itself.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  renderBenchmarkErrorSchema,
  renderBenchmarkJobSchema,
  renderBenchmarkListResponseSchema,
  renderBenchmarkStartBodySchema,
  renderBenchmarkStartResponseSchema,
} from '../schemas/adminRenderBenchmark.js';

const c = initContract();

const ERRORS = {
  401: renderBenchmarkErrorSchema,
  403: renderBenchmarkErrorSchema,
  500: renderBenchmarkErrorSchema,
} as const;

export const adminRenderBenchmarkContract = c.router(
  {
    list: {
      method: 'GET',
      path: '/api/auth/admin/render-benchmark',
      responses: { 200: renderBenchmarkListResponseSchema, ...ERRORS },
      summary: 'Letzte Render-Benchmarks und Worker-Status (Admin)',
    },
    start: {
      method: 'POST',
      path: '/api/auth/admin/render-benchmark',
      body: renderBenchmarkStartBodySchema,
      responses: {
        200: renderBenchmarkStartResponseSchema,
        409: renderBenchmarkErrorSchema,
        503: renderBenchmarkErrorSchema,
        ...ERRORS,
      },
      summary: 'Render-Benchmark starten (Admin)',
    },
    get: {
      method: 'GET',
      path: '/api/auth/admin/render-benchmark/:id',
      pathParams: z.object({ id: z.string().uuid() }),
      responses: { 200: renderBenchmarkJobSchema, 404: renderBenchmarkErrorSchema, ...ERRORS },
      summary: 'Ein Render-Benchmark (Admin)',
    },
  },
  { pathPrefix: '' }
);
