/**
 * HTTP-level tests for own appointments and calendars: a real Express app and
 * the real contract validation; the repositories are mocked.
 */
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { CalendarError } from '../../services/calendar/events/calendarError.js';

const events = {
  getEvent: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  removeEvent: vi.fn(),
  setEventReminder: vi.fn(),
};
const reminders = { defaultReminder: vi.fn(), setDefaultReminder: vi.fn() };
const calendars = {
  listCalendars: vi.fn(),
  createCalendar: vi.fn(),
  updateCalendar: vi.fn(),
  deleteCalendar: vi.fn(),
};
vi.mock('../../services/calendar/events/eventRepository.js', () => events);
vi.mock('../../services/calendar/events/reminderRepository.js', () => reminders);
vi.mock('../../services/calendar/events/calendarRepository.js', () => calendars);
vi.mock('../../services/calendar/projectCalendarView.js', () => ({
  loadProjectCalendarView: vi.fn(),
}));
vi.mock('../../services/calendar/calendarView.js', () => ({ loadCalendarView: vi.fn() }));
vi.mock('../../services/groups/resolveGroupId.js', () => ({ resolveGroupId: vi.fn() }));

const { mountCalendarContractRouter } = await import('./calendarContractRouter.js');

const ID = '8be989c3-4d25-4c60-a1a8-8b3d32537497';
let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: 'user-1' };
    next();
  });
  mountCalendarContractRouter(app);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/calendar`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve()))
  );
});

const event = {
  id: ID,
  title: 'Sitzung',
  location: null,
  description: null,
  place: { kind: 'own' as const, calendarId: null },
  canEdit: true,
  reminder: null,
  allDay: true as const,
  firstDay: '2027-01-12',
  lastDay: '2027-01-12',
};
const calendar = { id: ID, name: 'Partei', color: 'green' as const };

beforeEach(() => {
  for (const mock of [...Object.values(events), ...Object.values(calendars)]) mock.mockReset();
  events.getEvent.mockResolvedValue(event);
  events.createEvent.mockResolvedValue(event);
  events.updateEvent.mockResolvedValue(event);
  calendars.listCalendars.mockResolvedValue([calendar]);
  calendars.createCalendar.mockResolvedValue(calendar);
  calendars.updateCalendar.mockResolvedValue(calendar);
});

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: res.status, cache: res.headers.get('cache-control'), body: await res.json() };
}

describe('/api/calendar/events', () => {
  it('reads, creates, changes and removes', async () => {
    expect(await call('GET', `/events/${ID}`)).toEqual({
      status: 200,
      cache: 'no-store',
      body: event,
    });

    const input = {
      title: ' Sitzung ',
      place: { kind: 'own', calendarId: null },
      when: { allDay: true, firstDay: '2027-01-12', lastDay: '2027-01-12' },
    };
    expect((await call('POST', '/events', input)).status).toBe(201);
    expect(events.createEvent).toHaveBeenCalledWith('user-1', {
      ...input,
      title: 'Sitzung',
      location: null,
      description: null,
    });

    expect((await call('PATCH', `/events/${ID}`, { title: 'Klausur' })).status).toBe(200);
    // Nothing but what was sent reaches the repository.
    expect(events.updateEvent).toHaveBeenCalledWith('user-1', ID, { title: 'Klausur' });

    expect(await call('DELETE', `/events/${ID}`)).toMatchObject({
      status: 200,
      body: { trashed: true },
    });
    expect(events.removeEvent).toHaveBeenCalledWith('user-1', ID);
  });

  it('sets the own reminder, and the default for new ones', async () => {
    events.setEventReminder.mockResolvedValue({ ...event, reminder: '1h' });
    const set = await call('PUT', `/events/${ID}/reminder`, { reminder: '1h' });
    expect(set).toMatchObject({ status: 200, cache: 'no-store', body: { reminder: '1h' } });
    expect(events.setEventReminder).toHaveBeenCalledWith('user-1', ID, '1h');
    expect((await call('PUT', `/events/${ID}/reminder`, { reminder: '2h' })).status).toBe(400);

    reminders.defaultReminder.mockResolvedValue('30m');
    expect(await call('GET', '/settings')).toMatchObject({ body: { defaultReminder: '30m' } });
    expect((await call('PUT', '/settings', { defaultReminder: null })).status).toBe(200);
    expect(reminders.setDefaultReminder).toHaveBeenCalledWith('user-1', null);
  });

  it('refuses a request that is not an appointment', async () => {
    expect((await call('POST', '/events', { title: '' })).status).toBe(400);
    expect((await call('PATCH', `/events/${ID}`, { title: '' })).status).toBe(400);
    expect(events.createEvent).not.toHaveBeenCalled();
    expect(events.updateEvent).not.toHaveBeenCalled();
  });

  it.each([400, 403, 404] as const)('answers a refusal with %i and its message', async (status) => {
    events.updateEvent.mockRejectedValue(new CalendarError(status, 'Nein.'));
    expect(await call('PATCH', `/events/${ID}`, { title: 'x' })).toEqual({
      status,
      cache: 'no-store',
      body: { error: 'Nein.' },
    });
  });
});

describe('/api/calendar/calendars', () => {
  it('lists, creates, renames and removes', async () => {
    expect(await call('GET', '/calendars')).toMatchObject({
      status: 200,
      body: { calendars: [calendar] },
    });
    expect(await call('POST', '/calendars', { name: 'Partei', color: 'green' })).toMatchObject({
      status: 201,
      body: calendar,
    });
    expect((await call('PATCH', `/calendars/${ID}`, { color: 'red' })).status).toBe(200);
    expect(calendars.updateCalendar).toHaveBeenCalledWith('user-1', ID, { color: 'red' });
    expect(await call('DELETE', `/calendars/${ID}`)).toMatchObject({
      status: 200,
      body: { deleted: true },
    });
    expect(calendars.deleteCalendar).toHaveBeenCalledWith('user-1', ID);
  });

  it('takes only the eight colours and passes the limit on', async () => {
    expect((await call('POST', '/calendars', { name: 'x', color: '#ff0000' })).status).toBe(400);
    calendars.createCalendar.mockRejectedValue(new CalendarError(409, 'Zu viele.'));
    expect(await call('POST', '/calendars', { name: 'x', color: 'red' })).toMatchObject({
      status: 409,
      body: { error: 'Zu viele.' },
    });
  });
});
