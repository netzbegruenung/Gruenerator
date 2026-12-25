/**
 * ts-rest contract for the memory history of the API workers.
 *
 * Mounted under `/api/auth/admin/server-memory`: `requireAuth` at the prefix
 * (routes.ts), the handler checks `requireInstanceAdmin` itself.
 */
import { initContract } from '@ts-rest/core';

import {
  serverMemoryErrorSchema,
  serverMemoryQuerySchema,
  serverMemoryResponseSchema,
} from '../schemas/adminServerMemory.js';

const c = initContract();

export const adminServerMemoryContract = c.router(
  {
    get: {
      method: 'GET',
      path: '/api/auth/admin/server-memory',
      query: serverMemoryQuerySchema,
      responses: {
        200: serverMemoryResponseSchema,
        401: serverMemoryErrorSchema,
        403: serverMemoryErrorSchema,
        500: serverMemoryErrorSchema,
      },
      summary: 'Speicherverlauf der API-Worker (Admin)',
    },
  },
  { pathPrefix: '' }
);
