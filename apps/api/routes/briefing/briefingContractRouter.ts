/**
 * ts-rest contract router for the daily briefing (`/api/briefing`). Auth sits on
 * the prefix in routes.ts.
 */
import { briefingContract, FRIEND_RUN_HOURS } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { markBriefingOpened } from '../../services/briefing/oldBriefings.js';
import { berlinHour } from '../../services/briefing/time.js';
import { visitFriends } from '../../services/friends/friendVisit.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('briefingContractRouter');

const INTERNAL = { message: 'Das Tagesbriefing ist gerade nicht erreichbar.' };
const NOT_FOUND = { message: 'Briefing nicht gefunden.' };

const s = initServer();

export const briefingContractRouter = s.router(briefingContract, {
  // Alte Clients fragen beim App-Start noch: das zählt als Besuch, das Briefing
  // schreibt Groala im eigenen Chat. Nicht abgewartet, sonst hängt ihr Start.
  // `disabled` hakt dort den Tag ab; vor dem frühesten Beginn heißt es deshalb
  // `pending`, dann fragen sie wieder.
  today: async (args) => {
    void visitFriends(getAuthedUser(args.req));
    const tooEarly = berlinHour(new Date()) < FRIEND_RUN_HOURS.assistenz.first;
    return {
      status: 200 as const,
      body: {
        status: tooEarly ? ('pending' as const) : ('disabled' as const),
        threadId: null,
        slugSuffix: null,
      },
    };
  },

  opened: async (args) => {
    try {
      const found = await markBriefingOpened(getAuthedUser(args.req).id, args.params.threadId);
      if (!found) return { status: 404 as const, body: NOT_FOUND };
      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      log.error('[briefing.opened] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },
});

export function mountBriefingContractRouter(app: Application): void {
  createExpressEndpoints(briefingContract, briefingContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'briefingContract'),
  });
}
