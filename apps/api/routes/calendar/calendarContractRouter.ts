/**
 * ts-rest router for the calendar. requireAuth and requireInstanceAdmin sit at
 * the `/api/calendar` prefix in routes.ts.
 */
import { CALENDAR_MAX_DAYS, calendarContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { daysBetween } from '../../services/briefing/time.js';
import { loadCalendarView } from '../../services/calendar/calendarView.js';
import {
  buildCalendarFile,
  CALENDAR_FEED_MAX_EVENTS,
  createFeed,
  findFeed,
  removeFeed,
} from '../../services/calendar/ics/calendarFeed.js';
import {
  removeSubscription,
  renameSubscription,
} from '../../services/calendar/ics/subscriptionRepository.js';
import { addSubscription } from '../../services/calendar/ics/subscriptions.js';
import { loadProjectCalendarView } from '../../services/calendar/projectCalendarView.js';
import { resolveGroupId } from '../../services/groups/resolveGroupId.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import {
  calendarEventHandlers,
  calendarSettingsHandlers,
  ownCalendarHandlers,
} from './calendarEventHandlers.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('calendarContract');
const s = initServer();

function userIdOf(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user.id;
}

const DONE = { status: 200 as const, body: { success: true as const } };
const NOT_FOUND = { status: 404 as const, body: { error: 'Kalender nicht gefunden' } };

/** A year holds more appointments than the limit of a page is made for. */
const eventLimit = ({ from, to }: { from: string; to: string }) =>
  daysBetween(from, to) > CALENDAR_MAX_DAYS ? { maxEvents: CALENDAR_FEED_MAX_EVENTS } : {};

export const calendarContractRouter = s.router(calendarContract, {
  events: calendarEventHandlers,
  calendars: ownCalendarHandlers,
  settings: calendarSettingsHandlers,
  get: async ({ req, res, query }) => {
    res.setHeader('Cache-Control', 'no-store');
    return {
      status: 200 as const,
      body: await loadCalendarView({
        userId: userIdOf(req),
        from: query.from,
        to: query.to,
        external: true,
        ...eventLimit(query),
      }),
    };
  },
  subscriptions: {
    create: async ({ req, body }) => {
      const result = await addSubscription(userIdOf(req), body);
      return 'error' in result
        ? { status: result.status, body: { error: result.error } }
        : { status: 201 as const, body: result };
    },
    rename: async ({ req, params, body }) =>
      (await renameSubscription(userIdOf(req), params.id, body.name)) ? DONE : NOT_FOUND,
    remove: async ({ req, params }) =>
      (await removeSubscription(userIdOf(req), params.id)) ? DONE : NOT_FOUND,
  },
  file: async ({ req, res, query }) => {
    const result = await buildCalendarFile(userIdOf(req), query.calendar, query.sources);
    if ('error' in result) return { status: result.status, body: { error: result.error } };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', 'attachment; filename="kalender.ics"');
    return { status: 200 as const, body: result.ics };
  },
  feed: {
    get: async ({ req, res, query }) => {
      res.setHeader('Cache-Control', 'no-store');
      return {
        status: 200 as const,
        body: { feed: await findFeed(userIdOf(req), query.calendar) },
      };
    },
    create: async ({ req, res, body }) => {
      res.setHeader('Cache-Control', 'no-store');
      const result = await createFeed(userIdOf(req), body.calendar, body.sources);
      return 'error' in result
        ? { status: result.status, body: { error: result.error } }
        : { status: 201 as const, body: result };
    },
    remove: async ({ req, query }) => {
      await removeFeed(userIdOf(req), query.calendar);
      return DONE;
    },
  },
  project: async ({ req, res, params, query }) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = userIdOf(req);
    const groupId = await resolveGroupId(params.groupId);
    const view = groupId
      ? await loadProjectCalendarView({
          userId,
          groupId,
          from: query.from,
          to: query.to,
          ...eventLimit(query),
        })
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
