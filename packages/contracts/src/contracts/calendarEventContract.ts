/**
 * Own appointments and calendars, part of `calendarContract`. Appointments are
 * restored through `/api/trash` (kind `calendar_event`).
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  calendarErrorSchema,
  calendarEventCreateSchema,
  calendarEventReminderSchema,
  calendarEventSchema,
  calendarEventUpdateSchema,
  calendarSettingsSchema,
  ownCalendarCreateSchema,
  ownCalendarSchema,
  ownCalendarUpdateSchema,
} from '../schemas/calendar.js';

const c = initContract();

const eventParams = z.object({ eventId: z.string().min(1).max(100) });
const calendarParams = z.object({ calendarId: z.string().min(1).max(100) });
const refused = {
  400: calendarErrorSchema,
  403: calendarErrorSchema,
  404: calendarErrorSchema,
  409: calendarErrorSchema,
};

export const calendarEventsContract = c.router({
  get: {
    method: 'GET',
    path: '/api/calendar/events/:eventId',
    pathParams: eventParams,
    responses: { 200: calendarEventSchema, ...refused },
    summary: 'One appointment',
  },
  create: {
    method: 'POST',
    path: '/api/calendar/events',
    body: calendarEventCreateSchema,
    responses: { 201: calendarEventSchema, ...refused },
    summary: 'Enter an appointment',
  },
  update: {
    method: 'PATCH',
    path: '/api/calendar/events/:eventId',
    pathParams: eventParams,
    body: calendarEventUpdateSchema,
    responses: { 200: calendarEventSchema, ...refused },
    summary: 'Change or move an appointment; only what is sent',
  },
  remove: {
    method: 'DELETE',
    path: '/api/calendar/events/:eventId',
    pathParams: eventParams,
    body: c.noBody(),
    responses: { 200: z.object({ trashed: z.literal(true) }), ...refused },
    summary: 'Move an appointment to the Papierkorb',
  },
  setReminder: {
    method: 'PUT',
    path: '/api/calendar/events/:eventId/reminder',
    pathParams: eventParams,
    body: calendarEventReminderSchema,
    responses: { 200: calendarEventSchema, ...refused },
    summary: 'Be reminded of an appointment one can read; only for oneself',
  },
});

export const calendarSettingsContract = c.router({
  get: {
    method: 'GET',
    path: '/api/calendar/settings',
    responses: { 200: calendarSettingsSchema, ...refused },
    summary: 'The own calendar settings',
  },
  save: {
    method: 'PUT',
    path: '/api/calendar/settings',
    body: calendarSettingsSchema,
    responses: { 200: calendarSettingsSchema, ...refused },
    summary: 'Change the own calendar settings',
  },
});

export const ownCalendarsContract = c.router({
  list: {
    method: 'GET',
    path: '/api/calendar/calendars',
    responses: { 200: z.object({ calendars: z.array(ownCalendarSchema) }), ...refused },
    summary: 'The own calendars, without „Termine“',
  },
  create: {
    method: 'POST',
    path: '/api/calendar/calendars',
    body: ownCalendarCreateSchema,
    responses: { 201: ownCalendarSchema, ...refused },
    summary: 'Add a calendar',
  },
  rename: {
    method: 'PATCH',
    path: '/api/calendar/calendars/:calendarId',
    pathParams: calendarParams,
    body: ownCalendarUpdateSchema,
    responses: { 200: ownCalendarSchema, ...refused },
    summary: 'Change name or colour',
  },
  remove: {
    method: 'DELETE',
    path: '/api/calendar/calendars/:calendarId',
    pathParams: calendarParams,
    body: c.noBody(),
    responses: { 200: z.object({ deleted: z.literal(true) }), ...refused },
    summary: 'Delete a calendar; its appointments move to „Termine“',
  },
});
