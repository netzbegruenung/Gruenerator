/**
 * ts-rest router for the calendar. requireAuth and requireInstanceAdmin sit at
 * the `/api/calendar` prefix in routes.ts.
 */
import { calendarContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { loadCalendarView } from '../../services/calendar/calendarView.js';
import { loadProjectCalendarView } from '../../services/calendar/projectCalendarView.js';
import { resolveGroupId } from '../../services/groups/resolveGroupId.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import { calendarEventHandlers, ownCalendarHandlers } from './calendarEventHandlers.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('calendarContract');
const s = initServer();

function userIdOf(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user.id;
}

export const calendarContractRouter = s.router(calendarContract, {
  events: calendarEventHandlers,
  calendars: ownCalendarHandlers,
  get: async ({ req, res, query }) => {
    res.setHeader('Cache-Control', 'no-store');
    return {
      status: 200 as const,
      body: await loadCalendarView({
        userId: userIdOf(req),
        from: query.from,
        to: query.to,
        external: true,
      }),
    };
  },
  project: async ({ req, res, params, query }) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = userIdOf(req);
    const groupId = await resolveGroupId(params.groupId);
    const view = groupId
      ? await loadProjectCalendarView({ userId, groupId, from: query.from, to: query.to })
      : null;
    // Unknown and foreign projects answer alike.
    return view
      ? { status: 200 as const, body: view }
      : { status: 404 as const, body: { error: 'Projekt nicht gefunden.' } };
  },
});

export function mountCalendarContractRouter(app: Application): void {
  createExpressEndpoints(calendarContract, calendarContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'calendarContract'),
  });
}
