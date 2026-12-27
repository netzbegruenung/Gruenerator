/** Handlers for own appointments and calendars, mounted by `calendarContractRouter.ts`. */
import { calendarContract } from '@gruenerator/contracts';
import { initServer } from '@ts-rest/express';

import { CalendarError } from '../../services/calendar/events/calendarError.js';
import {
  createCalendar,
  deleteCalendar,
  listCalendars,
  updateCalendar,
} from '../../services/calendar/events/calendarRepository.js';
import {
  createEvent,
  getEvent,
  removeEvent,
  setEventReminder,
  updateEvent,
} from '../../services/calendar/events/eventRepository.js';
import {
  defaultReminder,
  setDefaultReminder,
} from '../../services/calendar/events/reminderRepository.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Request, Response } from 'express';

const s = initServer();

function userIdOf(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user.id;
}

/** Runs a handler as the person; a `CalendarError` becomes its status and message. */
async function answer<S extends 200 | 201, T>(
  req: Request,
  res: Response,
  status: S,
  run: (userId: string) => Promise<T>
) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    return { status, body: await run(userIdOf(req)) };
  } catch (error) {
    if (!(error instanceof CalendarError)) throw error;
    return { status: error.status, body: { error: error.userMessage } };
  }
}

export const calendarEventHandlers = s.router(calendarContract.events, {
  get: async ({ req, res, params }) => answer(req, res, 200, (u) => getEvent(u, params.eventId)),
  create: async ({ req, res, body }) => answer(req, res, 201, (u) => createEvent(u, body)),
  update: async ({ req, res, params, body }) =>
    answer(req, res, 200, (u) => updateEvent(u, params.eventId, body)),
  remove: async ({ req, res, params }) =>
    answer(req, res, 200, async (u) => {
      await removeEvent(u, params.eventId);
      return { trashed: true as const };
    }),
  setReminder: async ({ req, res, params, body }) =>
    answer(req, res, 200, (u) => setEventReminder(u, params.eventId, body.reminder)),
});

export const calendarSettingsHandlers = s.router(calendarContract.settings, {
  get: async ({ req, res }) =>
    answer(req, res, 200, async (u) => ({ defaultReminder: await defaultReminder(u) })),
  save: async ({ req, res, body }) =>
    answer(req, res, 200, async (u) => {
      await setDefaultReminder(u, body.defaultReminder);
      return body;
    }),
});

export const ownCalendarHandlers = s.router(calendarContract.calendars, {
  list: async ({ req, res }) =>
    answer(req, res, 200, async (u) => ({ calendars: await listCalendars(u) })),
  create: async ({ req, res, body }) => answer(req, res, 201, (u) => createCalendar(u, body)),
  rename: async ({ req, res, params, body }) =>
    answer(req, res, 200, (u) => updateCalendar(u, params.calendarId, body)),
  remove: async ({ req, res, params }) =>
    answer(req, res, 200, async (u) => {
      await deleteCalendar(u, params.calendarId);
      return { deleted: true as const };
    }),
});
