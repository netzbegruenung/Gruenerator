/**
 * ts-rest contract for the start-page suggestions (`/api/start-suggestions`).
 *
 * Mirrors apps/api/routes/startSuggestions/startSuggestionsContractRouter.ts.
 * Auth sits on the prefix in routes.ts; the user is always the authenticated one.
 */
import { initContract } from '@ts-rest/core';

import {
  startSuggestionsErrorResponseSchema,
  startSuggestionsResponseSchema,
} from '../schemas/startSuggestions.js';

const c = initContract();

export const startSuggestionsContract = c.router(
  {
    /** Cached suggestions for the person; starts a background refresh when stale. */
    list: {
      method: 'GET',
      path: '/api/start-suggestions',
      responses: {
        200: startSuggestionsResponseSchema,
        401: startSuggestionsErrorResponseSchema,
        500: startSuggestionsErrorResponseSchema,
      },
      summary: 'Personalized suggestions for the start composer',
    },
  },
  { pathPrefix: '' }
);
