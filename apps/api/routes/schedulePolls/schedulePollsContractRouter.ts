/**
 * ts-rest router for managing Terminumfragen. requireAuth and the feature
 * switch sit at the `/api/schedule-polls` prefix in routes.ts; all rules live
 * in services/schedulePolls/pollService.ts.
 */
import { schedulePollsContract, type SchedulePollFit } from '@gruenerator/contracts';
import { isAllowed } from '@gruenerator/shared/products';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { hasEarlyAccess } from '../../services/earlyAccess/earlyAccess.js';
import { matchPollCalendar } from '../../services/schedulePolls/pollCalendar.js';
import { PollError } from '../../services/schedulePolls/pollError.js';
import {
  createPoll,
  decidePoll,
  listPolls,
  openPoll,
  removeAnswerOf,
  trashPoll,
  updatePoll,
} from '../../services/schedulePolls/pollService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import { toManageRefusal, toNotFound } from './pollErrors.js';

import type { SlotFit } from '../../services/schedulePolls/calendarMatch.js';
import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('schedulePollsContract');
const s = initServer();

const DONE = { status: 200 as const, body: { success: true as const } };

const FIT = {
  frei: 'free',
  knapp: 'tight',
  belegt: 'busy',
} as const satisfies Record<SlotFit, SchedulePollFit>;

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

  match: async ({ req, res, params }) => {
    // Titles from the person's calendars.
    res.setHeader('Cache-Control', 'no-store');
    const userId = userIdOf(req);
    try {
      // A product without calendars serves the polls, but reads nobody's calendar.
      if (!isAllowed(CURRENT_PRODUCT.apiPrefixes, '/api/calendar')) {
        throw new PollError('NOT_FOUND');
      }
      const poll = await openPoll(params.token, { userId, guestSecret: null });
      const { options, read, unreadable } = await matchPollCalendar(
        userId,
        { token: params.token, options: poll.options },
        { withOwn: await hasEarlyAccess(userId, 'kalender') }
      );
      return {
        status: 200 as const,
        body: {
          options: options.map((option) => ({ ...option, fit: FIT[option.fit] })),
          read,
          unreadable,
        },
      };
    } catch (error) {
      return toNotFound(error);
    }
  },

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
