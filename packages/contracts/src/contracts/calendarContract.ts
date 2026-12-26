/**
 * ts-rest contract for the calendar. Mounted behind requireAuth and, for now,
 * requireInstanceAdmin.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  calendarErrorSchema,
  calendarRangeSchema,
  calendarViewSchema,
} from '../schemas/calendar.js';

import { calendarEventsContract, ownCalendarsContract } from './calendarEventContract.js';

const c = initContract();

export const calendarContract = c.router(
  {
    get: {
      method: 'GET',
      path: '/api/calendar',
      query: calendarRangeSchema,
      responses: { 200: calendarViewSchema },
      summary: 'Recordings, decided polls, due cards and external events of a range',
    },
    /** `groupId` is the project's slug or uuid. */
    project: {
      method: 'GET',
      path: '/api/calendar/projects/:groupId',
      pathParams: z.object({ groupId: z.string().min(1).max(200) }),
      query: calendarRangeSchema,
      responses: { 200: calendarViewSchema, 404: calendarErrorSchema },
      summary: 'What the members of a project share in its calendar',
    },
    events: calendarEventsContract,
    calendars: ownCalendarsContract,
  },
  { pathPrefix: '' }
);
