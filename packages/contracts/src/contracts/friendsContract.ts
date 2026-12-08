/**
 * ts-rest contract for Grünerator Friends (`/api/friends`).
 *
 * Mirrors apps/api/routes/friends/friendsContractRouter.ts. Auth (and, while
 * `FRIENDS_ADMIN_ONLY` holds, the instance-admin gate) sits on the prefix in
 * routes.ts; the user is always the authenticated one.
 */
import { initContract } from '@ts-rest/core';

import {
  friendActivityResponseSchema,
  friendErrorResponseSchema,
  friendParamsSchema,
  friendRunBodySchema,
  friendRunResponseSchema,
  friendsListResponseSchema,
  friendThreadResponseSchema,
} from '../schemas/friends.js';

const c = initContract();

const errors = {
  401: friendErrorResponseSchema,
  403: friendErrorResponseSchema,
  500: friendErrorResponseSchema,
} as const;

export const friendsContract = c.router(
  {
    /** Every friend with the person's thread, if one exists yet. */
    list: {
      method: 'GET',
      path: '/api/friends',
      responses: { 200: friendsListResponseSchema, ...errors },
      summary: 'List friends',
    },
    /** The person's thread with this friend; created with a greeting on first open. */
    thread: {
      method: 'POST',
      path: '/api/friends/:friendId/thread',
      pathParams: friendParamsSchema,
      body: c.noBody(),
      responses: { 200: friendThreadResponseSchema, ...errors },
      summary: 'Ensure the friend thread',
    },
    /** The last proactive runs: what the friend looked at and why it wrote or stayed silent. */
    activity: {
      method: 'GET',
      path: '/api/friends/:friendId/activity',
      pathParams: friendParamsSchema,
      responses: { 200: friendActivityResponseSchema, ...errors },
      summary: 'Proactive run log',
    },
    /** Run the proactive check now ("Jetzt nachsehen"). */
    run: {
      method: 'POST',
      path: '/api/friends/:friendId/run',
      pathParams: friendParamsSchema,
      body: friendRunBodySchema,
      responses: { 200: friendRunResponseSchema, 409: friendErrorResponseSchema, ...errors },
      summary: 'Run the proactive check now',
    },
  },
  { pathPrefix: '' }
);
