/**
 * ts-rest contract for the calendar. Mounted behind requireAuth and, for now,
 * requireInstanceAdmin.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  calendarFeedCreateSchema,
  calendarFeedQuerySchema,
  calendarFeedSchema,
  calendarFileQuerySchema,
  calendarRangeSchema,
  calendarSubscriptionCreateSchema,
  calendarSubscriptionRenameSchema,
  calendarSubscriptionSchema,
  calendarViewSchema,
} from '../schemas/calendar.js';

const c = initContract();

const error = z.object({ error: z.string() });
const done = z.object({ success: z.literal(true) });
const byId = z.object({ id: z.string() });

export const calendarContract = c.router(
  {
    get: {
      method: 'GET',
      path: '/api/calendar',
      query: calendarRangeSchema,
      responses: { 200: calendarViewSchema },
      summary: 'Recordings, decided polls, due cards and external events of a range',
    },
    subscriptions: c.router({
      create: {
        method: 'POST',
        path: '/api/calendar/subscriptions',
        body: calendarSubscriptionCreateSchema,
        responses: {
          201: calendarSubscriptionSchema.omit({ status: true }),
          400: error,
          409: error,
        },
        summary: 'Subscribe to a calendar by link or import an .ics file',
      },
      rename: {
        method: 'PATCH',
        path: '/api/calendar/subscriptions/:id',
        pathParams: byId,
        body: calendarSubscriptionRenameSchema,
        responses: { 200: done, 404: error },
      },
      remove: {
        method: 'DELETE',
        path: '/api/calendar/subscriptions/:id',
        pathParams: byId,
        body: c.noBody(),
        responses: { 200: done, 404: error },
      },
    }),
    file: {
      method: 'GET',
      path: '/api/calendar/file.ics',
      query: calendarFileQuerySchema,
      responses: {
        200: c.otherResponse({ contentType: 'text/calendar', body: z.string() }),
        400: error,
        404: error,
        503: error,
      },
      summary: 'A calendar as an .ics file',
    },
    feed: c.router({
      get: {
        method: 'GET',
        path: '/api/calendar/feed',
        query: calendarFeedQuerySchema,
        responses: { 200: z.object({ feed: calendarFeedSchema.nullable() }) },
        summary: 'The own subscription link of a calendar, if there is one',
      },
      create: {
        method: 'POST',
        path: '/api/calendar/feed',
        body: calendarFeedCreateSchema,
        responses: { 201: calendarFeedSchema, 400: error, 404: error },
        summary: 'Create a subscription link; an existing one stops working',
      },
      remove: {
        method: 'DELETE',
        path: '/api/calendar/feed',
        query: calendarFeedQuerySchema,
        body: c.noBody(),
        responses: { 200: done },
        summary: 'Turn the subscription link off',
      },
    }),
  },
  { pathPrefix: '' }
);
