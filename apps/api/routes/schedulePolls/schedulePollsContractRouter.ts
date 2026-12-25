/**
 * ts-rest router for managing Terminumfragen. requireAuth and the feature
 * switch sit at the `/api/schedule-polls` prefix in routes.ts; all rules live
 * in services/schedulePolls/pollService.ts.
 */
import { schedulePollsContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  createPoll,
  decidePoll,
  listPolls,
  removeAnswerOf,
  trashPoll,
  updatePoll,
} from '../../services/schedulePolls/pollService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import { toManageRefusal, toNotFound } from './pollErrors.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('schedulePollsContract');
const s = initServer();

const DONE = { status: 200 as const, body: { success: true as const } };

function userIdOf(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user.id;
}

export const schedulePollsContractRouter = s.router(schedulePollsContract, {
  list: async ({ req }) => ({
    status: 200 as const,
    body: { polls: await listPolls(userIdOf(req)) },
  }),

  create: async ({ req, body }) => {
    try {
      return { status: 201 as const, body: await createPoll(userIdOf(req), body) };
    } catch (error) {
      const refusal = toManageRefusal(error);
      if (refusal.status === 409) return refusal;
      throw error;
    }
  },

  update: async ({ req, params, body }) => {
    try {
      await updatePoll(userIdOf(req), params.id, body);
      return DONE;
    } catch (error) {
      return toManageRefusal(error);
    }
  },

  decide: async ({ req, params, body }) => {
    try {
      await decidePoll(userIdOf(req), params.id, body.optionId);
      return DONE;
    } catch (error) {
      return toManageRefusal(error);
    }
  },

  remove: async ({ req, params }) => {
    try {
      await trashPoll(userIdOf(req), params.id);
      return DONE;
    } catch (error) {
      return toNotFound(error);
    }
  },

  removeAnswer: async ({ req, params }) => {
    try {
      await removeAnswerOf(userIdOf(req), params.id, params.answerId);
      return DONE;
    } catch (error) {
      return toNotFound(error);
    }
  },
});

export function mountSchedulePollsContractRouter(app: Application): void {
  createExpressEndpoints(schedulePollsContract, schedulePollsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'schedulePollsContract'),
  });
}
