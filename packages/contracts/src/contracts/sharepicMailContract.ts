/**
 * ts-rest contract for „Per Mail senden“ (chat sharepic card and studio).
 *
 * POST /api/sharepic-mail → renders the sharepic on the server and mails one
 * PNG per page to the signed-in person's own address. Auth and a per-person
 * limit sit at the prefix in routes.ts.
 */
import { initContract } from '@ts-rest/core';

import {
  sharepicMailBodySchema,
  sharepicMailErrorSchema,
  sharepicMailResponseSchema,
} from '../schemas/sharepicMail.js';

const c = initContract();

export const sharepicMailContract = c.router(
  {
    send: {
      method: 'POST',
      path: '/api/sharepic-mail',
      body: sharepicMailBodySchema,
      responses: {
        200: sharepicMailResponseSchema,
        400: sharepicMailErrorSchema,
        401: sharepicMailErrorSchema,
        404: sharepicMailErrorSchema,
        413: sharepicMailErrorSchema,
        429: sharepicMailErrorSchema,
        500: sharepicMailErrorSchema,
        502: sharepicMailErrorSchema,
        503: sharepicMailErrorSchema,
      },
      summary: 'Sharepic als PNG an die eigene Adresse mailen',
    },
  },
  { pathPrefix: '' }
);
