/**
 * Behaviour of own appointments and calendars in Postgres. Runs only with
 * `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests"), in a database of its own.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import {
  CALENDAR_MAX_OWN,
  type CalendarEventCreate,
  calendarEventCreateSchema,
  calendarEventUpdateSchema,
  type CalendarEventWhenInput,
} from '@gruenerator/contracts';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { eventTestDatabase, join } from './eventTestDatabase.js';

const db = eventTestDatabase('calendar_events');

const { CALENDAR_MAX_EVENTS, createEvent, getEvent, listEventEntries, removeEvent, updateEvent } =
  await import('./eventRepository.js');
const { createCalendar, deleteCalendar, listCalendars, updateCalendar } =
  await import('./calendarRepository.js');
const { buildCalendarFile, CALENDAR_FEED_MAX_EVENTS } = await import('../ics/calendarFeed.js');
const { getFeed, upsertFeed } = await import('../ics/feedRepository.js');
const { loadCalendarView } = await import('../calendarView.js');
const { loadProjectCalendarView } = await import('../projectCalendarView.js');
const { TRASH_KINDS } = await import('../../trash/trashRegistry.js');
const { mountTrashContractRouter } = await import('../../../routes/trash/trashContractRouter.js');

const [OWNER, MEMBER] = [randomUUID(), randomUUID()];
const PROJECT = randomUUID();

const timed = (startsAt: string, endsAt: string): CalendarEventWhenInput => ({
  allDay: false,
  startsAt,
  endsAt,
});
const days = (firstDay: string, lastDay = firstDay): CalendarEventWhenInput => ({
  allDay: true,
  firstDay,
  lastDay,
});
const input = (
  title: string,
  when = timed('2027-01-12T18:00', '2027-01-12T19:00'),
  place: CalendarEventCreate['place'] = { kind: 'own', calendarId: null }
): CalendarEventCreate => ({ title, location: null, description: null, place, when });

const entries = async (from: string, to: string, user = OWNER) =>
  (await listEventEntries(user, from, to, null)).entries;

beforeAll(async () => {
  await db.setUp([OWNER, MEMBER]);
  if (!db.url) return;
  await db.query(
    `INSERT INTO groups (id, name, created_by, join_token, slug_suffix)
     VALUES ($1, 'Fraktion', $2, $3, 'Ab3xK9')`,
    [PROJECT, OWNER, PROJECT]
  );
  await join(db, OWNER, PROJECT);
  await join(db, MEMBER, PROJECT);
}, 120_000);

afterAll(() => db.tearDown());

beforeEach(async () => {
  if (!db.url) return;
  await db.query('DELETE FROM calendar_events');
  await db.query('DELETE FROM calendars');
});

describe.skipIf(!db.url)('appointments', () => {
  it('reads Berlin wall time, also in the nights the clocks change', async () => {
    const instants = async (startsAt: string, endsAt: string) => {
      const event = await createEvent(OWNER, input('x', timed(startsAt, endsAt)));
      return event.allDay ? null : [event.startsAt, event.endsAt];
    };

    expect(await instants('2027-01-12T18:00', '2027-01-12T19:00')).toEqual([
      '2027-01-12T17:00:00.000Z',
      '2027-01-12T18:00:00.000Z',
    ]);
    // 02:30 does not exist on 28 March: it is read as 03:30, the typed end stays.
    expect(await instants('2027-03-28T02:30', '2027-03-28T04:00')).toEqual([
      '2027-03-28T01:30:00.000Z',
      '2027-03-28T02:00:00.000Z',
    ]);
    expect(await instants('2027-03-28T02:30', '2027-03-30T10:00')).toEqual([
      '2027-03-28T01:30:00.000Z',
      '2027-03-30T08:00:00.000Z',
    ]);
    // An end before the shifted beginning: the length stays instead.
    expect(await instants('2027-03-28T02:30', '2027-03-28T03:00')).toEqual([
      '2027-03-28T01:30:00.000Z',
      '2027-03-28T02:00:00.000Z',
    ]);
    // Saved again as shown, nothing moves.
    expect(await instants('2027-03-28T03:30', '2027-03-28T04:00')).toEqual([
      '2027-03-28T01:30:00.000Z',
      '2027-03-28T02:00:00.000Z',
    ]);
    await expect(
      createEvent(OWNER, input('x', timed('2027-03-28T02:30', '2027-03-28T02:15')))
    ).rejects.toMatchObject({ status: 400 });
    // 02:30 exists twice on 31 October: the first one counts.
    expect(await instants('2027-10-31T02:30', '2027-10-31T03:30')).toEqual([
      '2027-10-31T00:30:00.000Z',
      '2027-10-31T02:30:00.000Z',
    ]);
  });

  it('refuses an end before the beginning and more than 366 days', async () => {
    for (const when of [
      timed('2027-01-12T18:00', '2027-01-12T17:59'),
      days('2027-01-12', '2027-01-11'),
      days('2027-01-01', '2028-01-02'),
      timed('2027-01-01T00:00', '2028-01-02T01:00'),
    ]) {
      await expect(createEvent(OWNER, input('x', when))).rejects.toMatchObject({ status: 400 });
    }
    await expect(createEvent(OWNER, input('x', days('2027-01-01', '2028-01-01')))).resolves.toEqual(
      expect.anything()
    );
  });

  it('gives all-day entries an exclusive end and finds what reaches into the range', async () => {
    await createEvent(OWNER, input('Klausur', days('2027-01-10', '2027-01-11')));
    await createEvent(OWNER, input('davor', days('2027-01-10')));
    await createEvent(OWNER, input('letzter Tag', days('2027-01-17', '2027-01-19')));
    await createEvent(OWNER, input('danach', days('2027-01-18')));
    await createEvent(OWNER, input('ragt hinein', timed('2027-01-10T23:00', '2027-01-11T01:00')));
    await createEvent(
      OWNER,
      input('endet zum Start', timed('2027-01-10T23:00', '2027-01-11T00:00'))
    );
    await createEvent(OWNER, input('ab Start', timed('2027-01-11T00:00', '2027-01-11T00:00')));

    const found = await entries('2027-01-11', '2027-01-18');
    expect(found.map((e) => e.title).sort()).toEqual([
      'Klausur',
      'ab Start',
      'letzter Tag',
      'ragt hinein',
    ]);
    expect(found.find((e) => e.title === 'Klausur')).toMatchObject({
      source: 'event',
      allDay: true,
      start: '2027-01-10',
      end: '2027-01-12',
      calendarId: null,
      editable: true,
    });
  });

  it('links each entry to its dialog', async () => {
    const own = await createEvent(OWNER, input('eigen'));
    const shared = await createEvent(
      OWNER,
      input('geteilt', undefined, { kind: 'project', groupId: PROJECT })
    );

    const found = await entries('2027-01-11', '2027-01-18', MEMBER);
    expect(found).toEqual([
      expect.objectContaining({
        id: `event:${shared.id}`,
        path: `/meetings/kalender/fraktion-Ab3xK9?termin=${shared.id}`,
        editable: false,
      }),
    ]);
    expect((await entries('2027-01-11', '2027-01-18')).map((e) => e.path)).toContain(
      `/meetings/kalender/mein?termin=${own.id}`
    );
  });

  it('leaves fields alone that an update does not send', async () => {
    const event = await createEvent(OWNER, {
      ...input('Sitzung'),
      location: 'Büro',
      description: 'Unterlagen mitbringen',
    });

    await updateEvent(OWNER, event.id, { title: 'Klausur' });
    const moved = await updateEvent(OWNER, event.id, {
      when: timed('2027-01-13T10:00', '2027-01-13T11:00'),
    });
    expect(moved).toMatchObject({
      title: 'Klausur',
      location: 'Büro',
      description: 'Unterlagen mitbringen',
      startsAt: '2027-01-13T09:00:00.000Z',
    });
    expect(await updateEvent(OWNER, event.id, { location: null })).toMatchObject({
      location: null,
      title: 'Klausur',
      startsAt: '2027-01-13T09:00:00.000Z',
    });

    const whole = await updateEvent(OWNER, event.id, { when: days('2027-01-14') });
    expect(whole).toMatchObject({ allDay: true, firstDay: '2027-01-14', lastDay: '2027-01-14' });
    expect(whole).not.toHaveProperty('startsAt');
  });

  it('limits and trims what a request may hold', () => {
    const parsed = calendarEventCreateSchema.parse({
      title: '  Sitzung  ',
      location: '   ',
      place: { kind: 'own', calendarId: null },
      when: days('2027-01-12'),
    });
    expect(parsed).toMatchObject({ title: 'Sitzung', location: null, description: null });
    for (const bad of [
      { title: ' ' },
      { title: 'x'.repeat(201) },
      { location: 'x'.repeat(301) },
      { description: 'x'.repeat(5001) },
      { when: days('2027-02-30') },
      { when: timed('2027-01-12T18:00Z', '2027-01-12T19:00') },
      { when: timed('2027-01-12T24:00', '2027-01-12T24:00') },
    ]) {
      expect(calendarEventUpdateSchema.safeParse(bad).success).toBe(false);
    }
    expect(calendarEventUpdateSchema.parse({ title: 'x' })).toEqual({ title: 'x' });
  });
});

describe.skipIf(!db.url)('changes between the check and the write', () => {
  const shared = () =>
    createEvent(MEMBER, input('Sitzung', undefined, { kind: 'project', groupId: PROJECT }));
  const stored = () =>
    db.query<{ title: string; deleted_at: Date | null }>(
      'SELECT title, deleted_at FROM calendar_events'
    );
  const takeHome = (id: string) => () =>
    updateEvent(MEMBER, id, { place: { kind: 'own', calendarId: null } });

  it('writes nothing once the author took the appointment out of the project', async () => {
    const event = await shared();
    db.before(/UPDATE calendar_events/, takeHome(event.id));
    await expect(updateEvent(OWNER, event.id, { title: 'fremd' })).rejects.toMatchObject({
      status: 404,
    });

    await db.query('UPDATE calendar_events SET group_id = $1', [PROJECT]);
    db.before(/UPDATE calendar_events/, takeHome(event.id));
    await expect(removeEvent(OWNER, event.id)).rejects.toMatchObject({ status: 404 });
    expect(await stored()).toEqual([{ title: 'Sitzung', deleted_at: null }]);
  });

  it('writes nothing once the author left the project', async () => {
    const event = await shared();
    db.before(/UPDATE calendar_events/, () =>
      db.query('UPDATE group_memberships SET is_active = FALSE WHERE user_id = $1', [MEMBER])
    );
    try {
      await expect(updateEvent(OWNER, event.id, { title: 'fremd' })).rejects.toMatchObject({
        status: 404,
      });
    } finally {
      await join(db, MEMBER, PROJECT);
    }
    expect(await stored()).toEqual([{ title: 'Sitzung', deleted_at: null }]);
  });

  it('says so when the appointment moved under its author', async () => {
    const event = await shared();
    db.before(/UPDATE calendar_events/, takeHome(event.id));
    await expect(updateEvent(MEMBER, event.id, { title: 'neu' })).rejects.toMatchObject({
      status: 409,
    });
  });

  it('answers a calendar deleted meanwhile like an unknown one', async () => {
    const gone = async () => {
      const calendar = await createCalendar(OWNER, { name: 'K', color: 'red' });
      return {
        place: { kind: 'own' as const, calendarId: calendar.id },
        drop: () => deleteCalendar(OWNER, calendar.id),
      };
    };

    const first = await gone();
    db.before(/INSERT INTO calendar_events/, first.drop);
    await expect(createEvent(OWNER, input('x', undefined, first.place))).rejects.toMatchObject({
      status: 404,
    });

    const event = await createEvent(OWNER, input('x'));
    const second = await gone();
    db.before(/UPDATE calendar_events/, second.drop);
    await expect(updateEvent(OWNER, event.id, { place: second.place })).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe.skipIf(!db.url)('own calendars', () => {
  it('lists, renames and keeps them to their owner', async () => {
    const calendar = await createCalendar(OWNER, { name: 'Partei', color: 'green' });
    expect(await listCalendars(MEMBER)).toEqual([]);
    await expect(updateCalendar(MEMBER, calendar.id, { name: 'x' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(deleteCalendar(MEMBER, calendar.id)).rejects.toMatchObject({ status: 404 });
    expect(await updateCalendar(OWNER, calendar.id, { color: 'pink' })).toEqual({
      id: calendar.id,
      name: 'Partei',
      color: 'pink',
    });
    expect(await listCalendars(OWNER)).toEqual([
      { id: calendar.id, name: 'Partei', color: 'pink' },
    ]);
  });

  it('refuses the calendar too many without failing the transaction', async () => {
    for (let i = 0; i < CALENDAR_MAX_OWN; i += 1) {
      await createCalendar(OWNER, { name: `K${i}`, color: 'green' });
    }
    const before = db.rollbacks();

    await expect(createCalendar(OWNER, { name: 'zu viel', color: 'green' })).rejects.toMatchObject({
      status: 409,
    });
    // A rollback is what the database service logs as an error.
    expect(db.rollbacks()).toBe(before);
  });

  it('allows twenty per person, also when asked at once', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: CALENDAR_MAX_OWN + 3 }, (_, i) =>
        createCalendar(OWNER, { name: `K${i}`, color: 'blue' })
      )
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(CALENDAR_MAX_OWN);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { status: 409 },
    });
  });

  it('moves its appointments to „Termine" when it is deleted', async () => {
    const calendar = await createCalendar(OWNER, { name: 'Partei', color: 'green' });
    const event = await createEvent(
      OWNER,
      input('Sitzung', undefined, { kind: 'own', calendarId: calendar.id })
    );
    await deleteCalendar(OWNER, calendar.id);
    expect((await getEvent(OWNER, event.id)).place).toEqual({ kind: 'own', calendarId: null });
  });
});

describe.skipIf(!db.url)('appointments in the Papierkorb', () => {
  const handler = TRASH_KINDS.calendar_event;
  const rows = () => db.query('SELECT id FROM calendar_events');

  it('hides, restores and purges a removed appointment', async () => {
    const event = await createEvent(
      OWNER,
      input('Sitzung', undefined, { kind: 'project', groupId: PROJECT })
    );
    await removeEvent(OWNER, event.id);

    await expect(getEvent(OWNER, event.id)).rejects.toMatchObject({ status: 404 });
    expect(await entries('2027-01-11', '2027-01-18')).toEqual([]);
    expect(await handler.listTrashed(OWNER, { limit: 10, before: null })).toEqual([
      expect.objectContaining({ kind: 'calendar_event', id: event.id, title: 'Sitzung' }),
    ]);
    expect(await handler.listTrashed(MEMBER, { limit: 10, before: null })).toEqual([]);
    expect(await handler.getTrashed(MEMBER, event.id)).toBe('forbidden');
    expect(await handler.restore(MEMBER, event.id)).toBe('forbidden');
    // Whoever cannot read it learns nothing about it.
    const stranger = randomUUID();
    expect(await handler.getTrashed(stranger, event.id)).toBe('not_found');
    expect(await handler.restore(stranger, event.id)).toBe('not_found');

    expect(await handler.restore(OWNER, event.id)).toBe('ok');
    expect(await getEvent(MEMBER, event.id)).toMatchObject({ title: 'Sitzung' });

    expect(await handler.trash(OWNER, event.id)).toBe('ok');
    const later = new Date(Date.now() + 60_000);
    expect(await handler.listExpired(later, 10)).toEqual([{ id: event.id, userId: OWNER }]);
    expect(await handler.purge(event.id, later)).toBe(true);
    expect(await rows()).toEqual([]);
  });

  it('lets a project admin undo their removal', async () => {
    const event = await createEvent(
      MEMBER,
      input('Sitzung', undefined, { kind: 'project', groupId: PROJECT })
    );
    await removeEvent(OWNER, event.id); // OWNER created the project
    expect(await handler.restore(OWNER, event.id)).toBe('ok');
  });

  it('goes with the account', async () => {
    const leaver = randomUUID();
    await db.query(`INSERT INTO profiles (id, display_name, email) VALUES ($1, 'P', $2)`, [
      leaver,
      `${leaver}@example.org`,
    ]);
    await createCalendar(leaver, { name: 'K', color: 'red' });
    await createEvent(leaver, input('x'));
    await db.query('DELETE FROM profiles WHERE id = $1', [leaver]);
    expect(await rows()).toEqual([]);
    expect(await db.query('SELECT id FROM calendars')).toEqual([]);
  });
});

describe.skipIf(!db.url)('appointments through /api/trash', () => {
  let server: Server;
  let base = '';
  let actor = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as unknown as { user: { id: string } }).user = { id: actor };
      next();
    });
    mountTrashContractRouter(app);
    server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/trash`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const call = async (user: string, method: string, path: string) => {
    actor = user;
    const res = await fetch(`${base}${path}`, { method });
    return { status: res.status, body: (await res.json()) as unknown };
  };
  /** MEMBER's appointment, removed by OWNER, who is the project's admin. */
  async function removedByAdmin() {
    const event = await createEvent(
      MEMBER,
      input('Sitzung', undefined, { kind: 'project', groupId: PROJECT })
    );
    await removeEvent(OWNER, event.id);
    return `/calendar_event/${event.id}`;
  }
  const left = async () => (await db.query('SELECT id FROM calendar_events')).length;

  it('lets an admin restore but never destroy the appointment of somebody else', async () => {
    const path = await removedByAdmin();
    expect((await call(OWNER, 'DELETE', path)).status).toBe(404);
    expect(await left()).toBe(1);
    expect((await call(OWNER, 'POST', `${path}/restore`)).status).toBe(200);
  });

  it('lets the author destroy it, also in an archived project', async () => {
    const path = await removedByAdmin();
    await db.query('UPDATE groups SET archived_at = now() WHERE id = $1', [PROJECT]);
    try {
      expect((await call(MEMBER, 'POST', `${path}/restore`)).status).toBe(403);
      expect(await call(MEMBER, 'DELETE', path)).toEqual({ status: 200, body: { purged: 1 } });
      expect(await left()).toBe(0);
    } finally {
      await db.query('UPDATE groups SET archived_at = NULL WHERE id = $1', [PROJECT]);
    }
  });
});

describe.skipIf(!db.url)('appointments in the calendar views', () => {
  const range = { from: '2027-01-11', to: '2027-01-18' };

  it('shows own and project appointments, per project only the latter', async () => {
    await createEvent(OWNER, input('eigen'));
    await createEvent(OWNER, input('geteilt', undefined, { kind: 'project', groupId: PROJECT }));

    const mine = await loadCalendarView({ userId: OWNER, ...range, external: false });
    expect(mine.entries.map((e) => e.title).sort()).toEqual(['eigen', 'geteilt']);
    expect(mine.unavailable).not.toContain('event');

    const project = await loadProjectCalendarView({ userId: MEMBER, groupId: PROJECT, ...range });
    expect(project?.entries.map((e) => e.title)).toEqual(['geteilt']);
  });

  it('names the source when the appointments cannot be read', async () => {
    await db.query('ALTER TABLE calendar_events RENAME TO calendar_events_gone');
    try {
      const mine = await loadCalendarView({ userId: OWNER, ...range, external: false });
      expect(mine.unavailable).toContain('event');
      const project = await loadProjectCalendarView({ userId: OWNER, groupId: PROJECT, ...range });
      expect(project?.unavailable).toContain('event');
    } finally {
      await db.query('ALTER TABLE calendar_events_gone RENAME TO calendar_events');
    }
  });
});

describe.skipIf(!db.url)('the most one request returns', () => {
  const range = { from: '2027-01-11', to: '2027-01-18' };
  const fill = (count: number) =>
    db.query(
      `INSERT INTO calendar_events (user_id, group_id, title, starts_at, ends_at)
       SELECT $1, $2, 'viele', '2027-01-12T10:00Z', '2027-01-12T11:00Z'
         FROM generate_series(1, $3::int)`,
      [OWNER, PROJECT, count]
    );
  const view = () => loadProjectCalendarView({ userId: MEMBER, groupId: PROJECT, ...range });

  it('returns all of them up to the limit', async () => {
    await fill(CALENDAR_MAX_EVENTS);

    const project = await view();
    expect(project?.entries).toHaveLength(CALENDAR_MAX_EVENTS);
    expect(project?.unavailable).not.toContain('event');
  });

  it('says so beyond it, and still shows the own appointment', async () => {
    await fill(CALENDAR_MAX_EVENTS + 1);
    await createEvent(MEMBER, input('eigen', timed('2027-01-16T18:00', '2027-01-16T19:00')));

    const project = await view();
    expect(project?.entries).toHaveLength(CALENDAR_MAX_EVENTS);
    expect(project?.unavailable).toContain('event');

    const mine = await loadCalendarView({ userId: MEMBER, ...range, external: false });
    expect(mine.entries.map((e) => e.title)).toContain('eigen');
    expect(mine.unavailable).toContain('event');
  });
});

describe.skipIf(!db.url)('appointments in the calendar file and feed', () => {
  const now = new Date('2027-03-01T08:00:00Z');
  const file = async (user: string, calendar = 'mine') => {
    const result = await buildCalendarFile(user, calendar, ['event'], now);
    return 'ics' in result ? result.ics.replaceAll('\r\n ', '') : result.status;
  };
  const inProject = { kind: 'project' as const, groupId: PROJECT };

  it('writes times across the clock change, whole days, place, note and last change', async () => {
    const timedEvent = await createEvent(OWNER, {
      ...input('Sitzung', timed('2027-03-27T18:00', '2027-03-28T10:00')),
      location: 'Haus, Raum 1',
      description: 'eins\nzwei; drei',
    });
    await createEvent(OWNER, input('Klausur', days('2027-03-28', '2027-03-29')));

    const ics = await file(OWNER);
    expect(ics).toContain(`UID:event:${timedEvent.id}@gruenerator\r\n`);
    expect(ics).toContain('DTSTART:20270327T170000Z\r\nDTEND:20270328T080000Z\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270328\r\nDTEND;VALUE=DATE:20270330\r\n');
    expect(ics).toContain('LOCATION:Haus\\, Raum 1\r\n');
    expect(ics).toContain('DESCRIPTION:eins\\nzwei\\; drei\r\n');
    expect(ics).toMatch(/LAST-MODIFIED:\d{8}T\d{6}Z/);
  });

  it('moves the last change on, drops a trashed one and returns it under the same UID', async () => {
    const event = await createEvent(
      OWNER,
      input('Sitzung', timed('2027-03-02T18:00', '2027-03-02T19:00'))
    );
    await db.query(`UPDATE calendar_events SET updated_at = '2027-01-01T00:00:00Z'`);
    expect(await file(OWNER)).toContain('LAST-MODIFIED:20270101T000000Z');

    await updateEvent(OWNER, event.id, { location: 'Saal' });
    expect(await file(OWNER)).not.toContain('LAST-MODIFIED:20270101T000000Z');

    await removeEvent(OWNER, event.id);
    expect(await file(OWNER)).not.toContain(event.id);
    await db.query('UPDATE calendar_events SET deleted_at = NULL WHERE id = $1', [event.id]);
    expect(await file(OWNER)).toContain(`UID:event:${event.id}@gruenerator`);
  });

  it('does not say who entered a project appointment', async () => {
    await createEvent(OWNER, input('geteilt', undefined, inProject));

    const ics = await file(MEMBER, PROJECT);
    expect(ics).toContain('SUMMARY:geteilt');
    expect(ics).not.toContain(OWNER);
    expect(ics).not.toMatch(/ORGANIZER|ATTENDEE|Person|example\.org/);
  });

  const fill = (count: number) =>
    db.query(
      `INSERT INTO calendar_events (user_id, title, first_day, last_day)
       SELECT $1, 'viele', '2027-03-02', '2027-03-02' FROM generate_series(1, $2::int)`,
      [OWNER, count]
    );

  it('holds more than a page shows', async () => {
    await fill(CALENDAR_MAX_EVENTS + 1);
    const ics = await file(OWNER);
    expect(String(ics).match(/BEGIN:VEVENT/g)).toHaveLength(CALENDAR_MAX_EVENTS + 1);
  });

  it('writes no half calendar beyond the limit or when the appointments are unreadable', async () => {
    await fill(CALENDAR_FEED_MAX_EVENTS + 1);
    expect(await file(OWNER)).toBe(503);

    await db.query('DELETE FROM calendar_events');
    await db.query('ALTER TABLE calendar_events RENAME TO calendar_events_gone');
    try {
      expect(await file(OWNER)).toBe(503);
    } finally {
      await db.query('ALTER TABLE calendar_events_gone RENAME TO calendar_events');
    }
  });

  it('lets a feed hold appointments', async () => {
    await upsertFeed(
      { userId: OWNER, groupId: null },
      { sources: ['event'], token_hash: 'h', token_encrypted: 't' }
    );
    expect((await getFeed({ userId: OWNER, groupId: null }))?.sources).toEqual(['event']);
  });
});
