/**
 * ts-rest contract for the admin view of Sharepics zur Qualitätskontrolle.
 *
 * Mounted under `/api/auth/admin/sharepic-quality`: `requireAuth` at the
 * prefix (routes.ts), the handler checks `requireInstanceAdmin` itself.
 */
import { initContract } from '@ts-rest/core';

import {
  sharepicQualityErrorSchema,
  sharepicQualityListQuerySchema,
  sharepicQualityListResponseSchema,
} from '../schemas/adminSharepicQuality.js';

const c = initContract();

export const adminSharepicQualityContract = c.router(
  {
    list: {
      method: 'GET',
      path: '/api/auth/admin/sharepic-quality',
      query: sharepicQualityListQuerySchema,
      responses: {
        200: sharepicQualityListResponseSchema,
        401: sharepicQualityErrorSchema,
        403: sharepicQualityErrorSchema,
        500: sharepicQualityErrorSchema,
      },
      summary: 'Gespeicherte Sharepics zur Qualitätskontrolle, neueste zuerst (Admin)',
    },
  },
  { pathPrefix: '' }
);
