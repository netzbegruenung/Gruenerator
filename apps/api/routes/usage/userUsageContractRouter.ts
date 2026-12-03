/**
 * ts-rest router for /api/usage (read-only).
 *
 * Serves the authenticated user their own consumption aggregate for the
 * profile "Nutzung" tab; the aggregate itself is `computeUserUsage`.
 */

import { userUsageContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { getUserActivity } from '../../services/usage/userActivityStats.js';
import { computeUserUsage } from '../../services/usage/userUsageStats.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('userUsageContract');

const s = initServer();

export const userUsageContractRouter = s.router(userUsageContract, {
  getMyUsage: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const days = args.query.days ?? 30;

      const since = new Date();
      since.setUTCHours(0, 0, 0, 0);
      since.setUTCDate(since.getUTCDate() - (days - 1));
      const sinceDay = since.toISOString().slice(0, 10);

      const aggregate = await computeUserUsage(userId, { from: sinceDay });
      return {
        status: 200 as const,
        body: { success: true as const, days, since: sinceDay, ...aggregate },
      };
    } catch (error) {
      log.error('[UserUsage Contract] Error retrieving usage:', error);
      return {
        status: 500 as const,
        body: { error: (error as Error).message || 'Failed to retrieve usage' },
      };
    }
  },

  getMyActivity: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      return { status: 200 as const, body: await getUserActivity(userId) };
    } catch (error) {
      log.error('[UserUsage Contract] Error retrieving activity:', error);
      return {
        status: 500 as const,
        body: { error: (error as Error).message || 'Failed to retrieve activity' },
      };
    }
  },
});

/** Mount the ts-rest contract router onto an Express app instance. */
export function mountUserUsageContractRouter(app: Application): void {
  createExpressEndpoints(userUsageContract, userUsageContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'userUsageContract'),
  });
}
