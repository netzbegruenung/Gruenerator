/**
 * ts-rest router for opening and answering a Terminumfrage by its link. Mounted
 * BEFORE the requireAuth gate with optionalAuth, so `req.user` may be absent.
 */
import { publicSchedulePollsContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  answerPoll,
  openPoll,
  type PollViewer,
  withdrawAnswer,
} from '../../services/schedulePolls/pollService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import { clearGuestSecret, readGuestSecret, setGuestSecret } from './guestCookie.js';
import { toAnswerRefusal, toOpenRefusal } from './pollErrors.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('publicSchedulePollsContract');
const s = initServer();

function viewerOf(req: Request): PollViewer {
  const userId = (req.user as UserProfile | undefined)?.id ?? null;
  return { userId, guestSecret: userId ? null : readGuestSecret(req) };
}

export const publicSchedulePollsContractRouter = s.router(publicSchedulePollsContract, {
  get: async ({ req, params }) => {
    try {
      return { status: 200 as const, body: await openPoll(params.token, viewerOf(req)) };
    } catch (error) {
      return toOpenRefusal(error);
    }
  },

  answer: async ({ req, res, params, body }) => {
    try {
      const { poll, guestSecret } = await answerPoll(params.token, viewerOf(req), body);
      if (guestSecret) setGuestSecret(res, params.token, guestSecret, poll.deletedAfter);
      return { status: 200 as const, body: poll };
    } catch (error) {
      return toAnswerRefusal(error);
    }
  },

  removeAnswer: async ({ req, res, params }) => {
    try {
      const poll = await withdrawAnswer(params.token, viewerOf(req));
      clearGuestSecret(res, params.token);
      return { status: 200 as const, body: poll };
    } catch (error) {
      return toAnswerRefusal(error);
    }
  },
});

export function mountPublicSchedulePollsContractRouter(app: Application): void {
  createExpressEndpoints(publicSchedulePollsContract, publicSchedulePollsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'publicSchedulePollsContract'),
  });
}
