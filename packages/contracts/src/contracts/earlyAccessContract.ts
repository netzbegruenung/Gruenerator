/**
 * ts-rest contract for „Next“ (early access). The person's own requests are
 * mounted under `/api/early-access`, the admin list under
 * `/api/admin/early-access`: `requireAuth` at both prefixes (routes.ts), the
 * admin handlers check `requireInstanceAdmin` themselves.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  earlyAccessAdminListSchema,
  earlyAccessErrorSchema,
  earlyAccessFeatureSchema,
  earlyAccessGrantBodySchema,
  earlyAccessGrantResponseSchema,
  earlyAccessResponseSchema,
  earlyAccessStageBodySchema,
  earlyAccessStageResponseSchema,
  earlyAccessUpdateBodySchema,
} from '../schemas/earlyAccess.js';

const c = initContract();

const ERRORS = { 401: earlyAccessErrorSchema, 500: earlyAccessErrorSchema } as const;

export const earlyAccessContract = c.router(
  {
    list: {
      method: 'GET',
      path: '/api/early-access',
      responses: { 200: earlyAccessResponseSchema, ...ERRORS },
      summary: 'Own early-access requests and grants',
    },
    update: {
      method: 'PUT',
      path: '/api/early-access',
      body: earlyAccessUpdateBodySchema,
      responses: {
        200: earlyAccessResponseSchema,
        400: earlyAccessErrorSchema,
        403: earlyAccessErrorSchema,
        ...ERRORS,
      },
      summary: 'Replace the own selection; granted features always stay (admin for now)',
    },
    adminList: {
      method: 'GET',
      path: '/api/admin/early-access',
      responses: { 200: earlyAccessAdminListSchema, 403: earlyAccessErrorSchema, ...ERRORS },
      summary: 'Stages of all features, and all requests with person, date and status (admin)',
    },
    adminSetStage: {
      method: 'PATCH',
      path: '/api/admin/early-access/stages/:feature',
      pathParams: z.object({ feature: earlyAccessFeatureSchema }),
      body: earlyAccessStageBodySchema,
      responses: {
        200: earlyAccessStageResponseSchema,
        400: earlyAccessErrorSchema,
        403: earlyAccessErrorSchema,
        ...ERRORS,
      },
      summary: 'Set who may use a feature in one country (admin)',
    },
    adminSetGranted: {
      method: 'PUT',
      path: '/api/admin/early-access/:userId/:feature',
      pathParams: z.object({ userId: z.string().guid(), feature: earlyAccessFeatureSchema }),
      body: earlyAccessGrantBodySchema,
      responses: {
        200: earlyAccessGrantResponseSchema,
        400: earlyAccessErrorSchema,
        403: earlyAccessErrorSchema,
        404: earlyAccessErrorSchema,
        ...ERRORS,
      },
      summary: 'Unlock a requested feature for a person, or take it back (admin)',
    },
  },
  { pathPrefix: '' }
);
