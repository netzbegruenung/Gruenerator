/**
 * ts-rest contract for managing Terminumfragen: list, create, change, decide,
 * delete. Behind requireAuth and the feature switch
 * (apps/api/services/schedulePolls/adminOnlyGate.ts). Opening and answering a
 * poll is publicSchedulePollsContract.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  createSchedulePollBodySchema,
  schedulePollErrorSchema,
  schedulePollListItemSchema,
  updateSchedulePollBodySchema,
} from '../schemas/schedulePolls.js';

const c = initContract();

const idParams = z.object({ id: z.guid() });
const done = z.object({ success: z.literal(true) });
const refused = { 404: schedulePollErrorSchema, 409: schedulePollErrorSchema };

export const schedulePollsContract = c.router(
  {
    list: {
      method: 'GET',
      path: '/api/schedule-polls',
      responses: { 200: z.object({ polls: z.array(schedulePollListItemSchema) }) },
      summary: 'Own polls and those shared into my projects, newest first',
    },
    create: {
      method: 'POST',
      path: '/api/schedule-polls',
      body: createSchedulePollBodySchema,
      responses: {
        201: z.object({ id: z.string(), shareToken: z.string() }),
        409: schedulePollErrorSchema,
      },
      summary: 'Create a poll',
    },
    update: {
      method: 'PATCH',
      path: '/api/schedule-polls/:id',
      pathParams: idParams,
      body: updateSchedulePollBodySchema,
      responses: { 200: done, ...refused },
      summary: 'Change an own poll',
    },
    decide: {
      method: 'PUT',
      path: '/api/schedule-polls/:id/decision',
      pathParams: idParams,
      body: z.object({ optionId: z.guid().nullable() }),
      responses: { 200: done, ...refused },
      summary: 'Fix one date; null reopens the poll',
    },
    remove: {
      method: 'DELETE',
      path: '/api/schedule-polls/:id',
      pathParams: idParams,
      body: c.noBody(),
      responses: { 200: done, 404: schedulePollErrorSchema },
      summary: 'Move an own poll to the Papierkorb',
    },
    removeAnswer: {
      method: 'DELETE',
      path: '/api/schedule-polls/:id/answers/:answerId',
      pathParams: idParams.extend({ answerId: z.guid() }),
      body: c.noBody(),
      responses: { 200: done, 404: schedulePollErrorSchema },
      summary: 'Remove one answer from an own poll',
    },
  },
  { pathPrefix: '' }
);
