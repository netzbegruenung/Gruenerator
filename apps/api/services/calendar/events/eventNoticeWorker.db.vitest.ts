/**
 * Reminders and what projects are told, against Postgres. Runs only with
 * `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests"), in a database of its own.
 */
import { randomUUID } from 'node:crypto';

import { type CalendarEventCreate, type CalendarEventWhenInput } from '@gruenerator/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { eventTestDatabase, join } from './eventTestDatabase.js';

vi.mock('../../../database/services/PostgresService/PostgresService.js', async (original) => ({
  ...(await original<object>()),
  getPostgresInstance: () => ({
    query: (text: string, params?: unknown[]) => db.query(text, params),
    queryOne: async (text: string, params?: unknown[]) => (await db.query(text, params))[0] ?? null,
  }),
}));
vi.mock('../../notifications/notificationPubSub.js', () => ({
  publishNotification: async () => {},
}));
const push = vi.hoisted(() => vi.fn(async (_rows: unknown[]) => {}));
vi.mock('../../push/pushDelivery.js', () => ({ deliverPush: push }));
const mail = vi.hoisted(() => vi.fn(async (_mail: { recipientEmail: string }) => {}));
vi.mock('../../email/index.js', () => ({
  sendNotificationEmail: mail,
  sendBoardNotificationEmail: mail,
  sendDocumentNotificationEmail: mail,
}));

const db = eventTestDatabase('calendar_notices');

const { createEvent, getEvent, removeEvent, setEventReminder, updateEvent } =
  await import('./eventRepository.js');
const { defaultReminder, setDefaultReminder } = await import('./reminderRepository.js');
const { sendDueNotices, sendDueReminders } = await import('./eventNoticeWorker.js');
const { TRASH_KINDS } = await import('../../trash/trashRegistry.js');

const [AUTHOR, MEMBER, OUTSIDER, NO_CALENDAR] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const PROJECT = randomUUID();
const IN_PROJECT = { kind: 'project', groupId: PROJECT } as const;
const MINE = { kind: 'own', calendarId: null } as const;

const at = (day: string, from: string, to: string): CalendarEventWhenInput => ({
  allDay: false,
  startsAt: `${day}T${from}`,
  endsAt: `${day}T${to}`,
});
const EVENING = at('2030-01-15', '18:00', '19:00');
/** 18:00 in Berlin is 17:00 UTC. */
const utc = (time: string, day = '2030-01-15') => new Date(`${day}T${time}:00Z`);

const input = (patch: Partial<CalendarEventCreate> = {}): CalendarEventCreate => ({
  title: 'Vorstand',
  location: 'Rathaus',
  description: null,
  place: MINE,
  when: EVENING,
  ...patch,
});

const told = (user: string) =>
  db.query<{ type: string; title: string; body: string; action_url: string }>(
    'SELECT type, title, body, action_url FROM notifications WHERE user_id = $1 ORDER BY created_at',
    [user]
  );
/** Two minutes and more after the last change. */
const later = () => new Date(Date.now() + 3 * 60_000);

beforeAll(async () => {
  await db.setUp([AUTHOR, MEMBER, OUTSIDER, NO_CALENDAR]);
  if (!db.url) return;
  await db.query('UPDATE profiles SET is_admin = TRUE WHERE id <> ALL($1::uuid[])', [
    [MEMBER, NO_CALENDAR],
  ]);
  // Not an admin: the calendar was unlocked on „Next“.
  await db.query(
    `INSERT INTO early_access_requests (user_id, feature, granted_at) VALUES ($1, 'kalender', NOW())`,
    [MEMBER]
  );
  await db.query(
    `INSERT INTO groups (id, name, created_by, join_token, slug_suffix)
     VALUES ($1, 'Fraktion', $2, $3, 'Ab3xK9')`,
    [PROJECT, AUTHOR, PROJECT]
  );
}, 120_000);

afterAll(() => db.tearDown());

beforeEach(async () => {
  if (!db.url) return;
  await db.query('DELETE FROM calendar_events');
  await db.query('DELETE FROM notifications');
  await db.query(`UPDATE profiles SET user_defaults = '{}'::jsonb`);
  for (const user of [AUTHOR, MEMBER, NO_CALENDAR]) await join(db, user, PROJECT);
  push.mockClear();
  mail.mockClear();
});

describe.skipIf(!db.url)('the reminder of an appointment', () => {
  it('starts with the default for an own one, and with none in a project', async () => {
    expect((await createEvent(AUTHOR, input())).reminder).toBe('30m');
    expect((await createEvent(AUTHOR, input({ reminder: null }))).reminder).toBeNull();
    expect((await createEvent(AUTHOR, input({ place: IN_PROJECT }))).reminder).toBeNull();

    await db.query(`UPDATE profiles SET user_defaults = '{"theme":"dark"}'::jsonb`);
    await setDefaultReminder(AUTHOR, '1h');
    expect((await createEvent(AUTHOR, input())).reminder).toBe('1h');
    await setDefaultReminder(AUTHOR, null);
    expect(await defaultReminder(AUTHOR)).toBeNull();
    expect((await createEvent(AUTHOR, input())).reminder).toBeNull();
    const [profile] = await db.query<{ user_defaults: unknown }>(
      'SELECT user_defaults FROM profiles WHERE id = $1',
      [AUTHOR]
    );
    expect(profile.user_defaults).toMatchObject({ theme: 'dark' });
  });

  it('is set by a member who may not edit, for themselves only', async () => {
    const { id } = await createEvent(AUTHOR, input({ place: IN_PROJECT }));
    expect(await setEventReminder(MEMBER, id, '1h')).toMatchObject({
      canEdit: false,
      reminder: '1h',
    });
    expect((await getEvent(AUTHOR, id)).reminder).toBeNull();
    await expect(setEventReminder(OUTSIDER, id, '1h')).rejects.toMatchObject({ status: 404 });
    expect((await setEventReminder(MEMBER, id, null)).reminder).toBeNull();
    expect((await updateEvent(AUTHOR, id, { reminder: '10m' })).reminder).toBe('10m');
    expect((await updateEvent(AUTHOR, id, { title: 'Sitzung' })).reminder).toBe('10m');
  });

  it('comes once, at its time, also with two workers', async () => {
    await createEvent(AUTHOR, input());
    expect(await sendDueReminders(utc('16:29'))).toBe(0);
    const sent = await Promise.all([
      sendDueReminders(utc('16:30')),
      sendDueReminders(utc('16:30')),
    ]);
    expect(sent.sort()).toEqual([0, 1]);
    expect(await sendDueReminders(utc('16:31'))).toBe(0);
    expect(await told(AUTHOR)).toEqual([
      {
        type: 'calendar_event_reminder',
        title: '18:00 Uhr: Vorstand',
        body: 'Rathaus',
        action_url: expect.stringContaining('/meetings/kalender/mein?termin='),
      },
    ]);
    expect(push).toHaveBeenCalledOnce();
    expect(mail).not.toHaveBeenCalled();
  });

  it('comes again after a move, and after another lead was chosen', async () => {
    const { id } = await createEvent(AUTHOR, input());
    expect(await sendDueReminders(utc('16:30'))).toBe(1);
    await updateEvent(AUTHOR, id, { when: at('2030-01-15', '20:00', '21:00') });
    expect(await sendDueReminders(utc('16:40'))).toBe(0);
    expect(await sendDueReminders(utc('18:30'))).toBe(1);
    await setEventReminder(AUTHOR, id, '10m');
    expect(await sendDueReminders(utc('18:40'))).toBe(0);
    expect(await sendDueReminders(utc('18:50'))).toBe(1);
  });

  it('is not made up for when it had passed as it was set, or the appointment began', async () => {
    const { id } = await createEvent(AUTHOR, input());
    expect(await sendDueReminders(utc('17:00'))).toBe(0);
    await db.query('UPDATE calendar_event_reminders SET set_at = $1', [utc('16:45')]);
    expect(await sendDueReminders(utc('16:46'))).toBe(0);
    expect((await getEvent(AUTHOR, id)).reminder).toBe('30m');
  });

  it('stays away in the Papierkorb, after leaving the project and without the calendar', async () => {
    const own = await createEvent(AUTHOR, input());
    await removeEvent(AUTHOR, own.id);
    const shared = await createEvent(AUTHOR, input({ place: IN_PROJECT }));
    await setEventReminder(MEMBER, shared.id, '30m');
    await setEventReminder(NO_CALENDAR, shared.id, '30m');
    await db.query('UPDATE group_memberships SET is_active = FALSE WHERE user_id = $1', [MEMBER]);
    expect(await sendDueReminders(utc('16:30'))).toBe(0);
    expect(await db.query('SELECT 1 FROM notifications')).toEqual([]);
  });

  it('of a whole day comes at 18:00 on the evening before', async () => {
    await createEvent(
      AUTHOR,
      input({ when: { allDay: true, firstDay: '2030-01-15', lastDay: '2030-01-16' } })
    );
    expect(await sendDueReminders(utc('16:59', '2030-01-14'))).toBe(0);
    expect(await sendDueReminders(utc('17:00', '2030-01-14'))).toBe(1);
    expect((await told(AUTHOR))[0].title).toBe('Morgen: Vorstand');
  });

  it('a day before keeps the time of day when the clocks change', async () => {
    // Summer time begins on 31 March 2030: 10:00 is 08:00 UTC, the day before 09:00 UTC.
    await createEvent(AUTHOR, input({ when: at('2030-03-31', '10:00', '11:00'), reminder: '1d' }));
    expect(await sendDueReminders(utc('08:30', '2030-03-30'))).toBe(0);
    expect(await sendDueReminders(utc('09:00', '2030-03-30'))).toBe(1);
    expect((await told(AUTHOR))[0].title).toBe('Morgen, 10:00 Uhr: Vorstand');
  });
});

describe.skipIf(!db.url)('what a project is told', () => {
  it('names a new appointment to the members with a calendar, not to its author', async () => {
    const { id } = await createEvent(AUTHOR, input({ place: IN_PROJECT }));
    await sendDueNotices();
    expect(await told(MEMBER)).toEqual([]);
    await sendDueNotices(later());
    expect(await told(MEMBER)).toEqual([
      {
        type: 'calendar_event_created',
        title: 'Neuer Termin: Vorstand',
        body: 'Di., 15.01., 18:00 Uhr',
        action_url: `/meetings/kalender/fraktion-Ab3xK9?termin=${id}`,
      },
    ]);
    expect(await told(AUTHOR)).toEqual([]);
    expect(await told(NO_CALENDAR)).toEqual([]);
    expect(mail).not.toHaveBeenCalled();
  });

  /** An appointment the project already knows. */
  async function known() {
    const { id } = await createEvent(AUTHOR, input({ place: IN_PROJECT }));
    await sendDueNotices(later());
    await db.query('DELETE FROM notifications');
    return id;
  }

  it('gives one notice for five moves, with the last and the known time, also by mail', async () => {
    const id = await known();
    for (const hour of [10, 11, 12, 13, 14]) {
      await updateEvent(AUTHOR, id, { when: at('2030-01-16', `${hour}:00`, `${hour}:30`) });
    }
    await sendDueNotices(later());
    expect(await told(MEMBER)).toMatchObject([
      {
        type: 'calendar_event_changed',
        title: 'Termin verschoben: Vorstand',
        body: 'Jetzt Mi., 16.01., 14:00 Uhr, bisher Di., 15.01., 18:00 Uhr',
      },
    ]);
    expect(mail).toHaveBeenCalledOnce();
  });

  it('says nothing about a new title or note, or once it is back where it was', async () => {
    const id = await known();
    await updateEvent(AUTHOR, id, { title: 'Vorstandssitzung', description: 'Bitte lesen' });
    await updateEvent(AUTHOR, id, { when: at('2030-01-16', '10:00', '11:00') });
    await updateEvent(AUTHOR, id, { when: EVENING });
    await sendDueNotices(later());
    expect(await told(MEMBER)).toEqual([]);
  });

  it('names a new place', async () => {
    await updateEvent(AUTHOR, await known(), { location: 'Bürgerhaus' });
    await sendDueNotices(later());
    expect(await told(MEMBER)).toMatchObject([
      { title: 'Neuer Ort: Vorstand', body: 'Bürgerhaus' },
    ]);
  });

  it('tells what was known, not what became private, when it leaves the project', async () => {
    const id = await known();
    await updateEvent(AUTHOR, id, { place: MINE, title: 'Zahnarzt' });
    await sendDueNotices(later());
    expect(await told(MEMBER)).toEqual([
      {
        type: 'calendar_event_changed',
        title: 'Termin entfällt im Projekt: Vorstand',
        body: 'Di., 15.01., 18:00 Uhr',
        action_url: `/meetings/kalender/${PROJECT}`,
      },
    ]);
  });

  it('names a deleted one, and one that came back later', async () => {
    const id = await known();
    await removeEvent(AUTHOR, id);
    await sendDueNotices(later());
    expect(await TRASH_KINDS.calendar_event.restore(AUTHOR, id)).toBe('ok');
    await sendDueNotices(later());
    expect((await told(MEMBER)).map(({ title }) => title)).toEqual([
      'Termin entfällt im Projekt: Vorstand',
      'Neuer Termin: Vorstand',
    ]);
  });

  it('says nothing about what was undone at once', async () => {
    const id = await known();
    await removeEvent(AUTHOR, id);
    await TRASH_KINDS.calendar_event.restore(AUTHOR, id);
    const short = await createEvent(AUTHOR, input({ place: IN_PROJECT, title: 'Versehen' }));
    await removeEvent(AUTHOR, short.id);
    await sendDueNotices(later());
    expect(await told(MEMBER)).toEqual([]);
  });

  it('says nothing about what is over', async () => {
    const past = at('2020-01-15', '18:00', '19:00');
    const { id } = await createEvent(AUTHOR, input({ place: IN_PROJECT, when: past }));
    await sendDueNotices(later());
    await updateEvent(AUTHOR, id, { when: at('2020-01-16', '18:00', '19:00') });
    await sendDueNotices(later());
    expect(await told(MEMBER)).toEqual([]);
  });

  it('keeps the change when noting it fails', async () => {
    const { id } = await createEvent(AUTHOR, input({ place: IN_PROJECT }));
    db.before(/INSERT INTO calendar_event_notices/, async () => {
      throw new Error('down');
    });
    const moved = await updateEvent(AUTHOR, id, { when: at('2030-01-16', '10:00', '11:00') });
    expect(moved).toMatchObject({ startsAt: '2030-01-16T09:00:00.000Z' });
  });
});
