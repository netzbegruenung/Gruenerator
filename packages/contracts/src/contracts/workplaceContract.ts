/**
 * ts-rest contract for GET /api/workplace: the sections and format tiles of
 * the Workplace for the signed-in person. See `schemas/workplace.ts`.
 */
import { initContract } from '@ts-rest/core';

import { workplaceErrorSchema, workplaceManifestSchema } from '../schemas/workplace.js';

const c = initContract();

export const workplaceContract = c.router(
  {
    getManifest: {
      method: 'GET',
      path: '/api/workplace',
      responses: {
        200: workplaceManifestSchema,
        500: workplaceErrorSchema,
      },
      summary: 'Sections and format tiles of the Workplace for the current user',
    },
  },
  { pathPrefix: '' }
);
