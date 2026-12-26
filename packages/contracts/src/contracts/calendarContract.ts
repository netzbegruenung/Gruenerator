/**
 * ts-rest contract for the calendar. Mounted behind requireAuth and, for now,
 * requireInstanceAdmin.
 */
import { initContract } from '@ts-rest/core';

import { calendarRangeSchema, calendarViewSchema } from '../schemas/calendar.js';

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
  },
  { pathPrefix: '' }
);
