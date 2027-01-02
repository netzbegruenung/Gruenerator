/**
 * ts-rest contract for the admin view of the Friends-Community: shared sharepics
 * and social posts.
 *
 * Mounted under `/api/auth/admin/sharepic-quality`: `requireAuth` at the
 * prefix (routes.ts), the handler checks `requireInstanceAdmin` itself.
 */
import { initContract } from '@ts-rest/core';

import {
  communityPostListResponseSchema,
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
    listPosts: {
      method: 'GET',
      path: '/api/auth/admin/sharepic-quality/posts',
      query: sharepicQualityListQuerySchema,
      responses: {
        200: communityPostListResponseSchema,
        401: sharepicQualityErrorSchema,
        403: sharepicQualityErrorSchema,
        500: sharepicQualityErrorSchema,
      },
      summary: 'Geteilte Social-Posts, neueste zuerst (Admin)',
    },
  },
  { pathPrefix: '' }
);
