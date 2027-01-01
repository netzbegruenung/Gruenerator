/**
 * ts-rest contract for the offboarding admin tab.
 *
 * Mounted under `/api/auth/admin/offboarding`: `requireAuth` at the prefix
 * (routes.ts), every handler checks `requireInstanceAdmin` itself.
 */
import { initContract } from '@ts-rest/core';

import {
  adminOffboardingErrorSchema,
  offboardingPreviewSchema,
  offboardingRunSchema,
  offboardingRunsResponseSchema,
  offboardingStatusSchema,
} from '../schemas/adminOffboarding.js';

const c = initContract();

const ERRORS = {
  401: adminOffboardingErrorSchema,
  403: adminOffboardingErrorSchema,
  500: adminOffboardingErrorSchema,
} as const;

export const adminOffboardingContract = c.router(
  {
    getStatus: {
      method: 'GET',
      path: '/api/auth/admin/offboarding/status',
      responses: { 200: offboardingStatusSchema, ...ERRORS },
      summary: 'Zugang zur Grüne-API prüfen (Admin)',
    },
    getPreview: {
      method: 'GET',
      path: '/api/auth/admin/offboarding/preview',
      responses: { 200: offboardingPreviewSchema, 502: adminOffboardingErrorSchema, ...ERRORS },
      summary: 'Wer beim nächsten Lauf offboardet würde (Admin)',
    },
    listRuns: {
      method: 'GET',
      path: '/api/auth/admin/offboarding/runs',
      responses: { 200: offboardingRunsResponseSchema, ...ERRORS },
      summary: 'Letzte Offboarding-Läufe (Admin)',
    },
    startRun: {
      method: 'POST',
      path: '/api/auth/admin/offboarding/runs',
      body: c.noBody(),
      responses: {
        202: offboardingRunSchema,
        409: adminOffboardingErrorSchema,
        ...ERRORS,
      },
      summary: 'Offboarding-Lauf starten (Admin)',
    },
  },
  { pathPrefix: '' }
);
