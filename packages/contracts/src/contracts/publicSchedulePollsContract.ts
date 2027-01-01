/**
 * ts-rest contract for opening and answering a Terminumfrage by its link.
 * Mounted BEFORE the requireAuth gate with optionalAuth: `public` polls work
 * without an account, the others answer 401. A guest's answer is tied to an
 * httpOnly cookie, so it can be changed in the same browser.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  answerSchedulePollBodySchema,
  schedulePollErrorSchema,
  schedulePollSchema,
} from '../schemas/schedulePolls.js';

const c = initContract();

const pathParams = z.object({ token: z.string().regex(/^[a-f0-9]{32}$/) });
const noAccess = { 401: schedulePollErrorSchema, 404: schedulePollErrorSchema };

export const publicSchedulePollsContract = c.router(
  {
    get: {
      method: 'GET',
      path: '/api/schedule-polls/shared/:token',
      pathParams,
      responses: { 200: schedulePollSchema, ...noAccess },
      summary: 'Open a poll',
    },
    answer: {
      method: 'PUT',
      path: '/api/schedule-polls/shared/:token/answer',
      pathParams,
      body: answerSchedulePollBodySchema,
      responses: { 200: schedulePollSchema, 409: schedulePollErrorSchema, ...noAccess },
      summary: 'Set my answer',
    },
    removeAnswer: {
      method: 'DELETE',
      path: '/api/schedule-polls/shared/:token/answer',
      pathParams,
      body: c.noBody(),
      responses: { 200: schedulePollSchema, 409: schedulePollErrorSchema, ...noAccess },
      summary: 'Withdraw my answer',
    },
  },
  { pathPrefix: '' }
);
