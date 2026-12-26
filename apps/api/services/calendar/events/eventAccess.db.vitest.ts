/**
 * Who may see, change and move an appointment: the rules live in SQL. Runs only
 * with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests"), in a database of its own.
 */
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { type CalendarEventCreate } from '@gruenerator/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { eventTestDatabase, join } from './eventTestDatabase.js';

const db = eventTestDatabase('calendar_access');

const { createEvent, getEvent, listEventEntries, removeEvent, updateEvent } =
  await import('./eventRepository.js');
const { createCalendar } = await import('./calendarRepository.js');
const { mayEditEvent } = await import('./eventAccess.js');

const [OWNER, MEMBER, ADMIN, STRANGER] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const [PROJECT, OTHER, SYSTEM] = [randomUUID(), randomUUID(), randomUUID()];
const RANGE = { from: '2027-01-11', to: '2027-01-18' };

const when = {
  allDay: false as const,
  startsAt: '2027-01-12T18:00',
  endsAt: '2027-01-12T19:00',
};
const input = (title: string, place?: CalendarEventCreate['place']): CalendarEventCreate => ({
  title,
  location: null,
  description: null,
  place: place ?? { kind: 'own', calendarId: null },
  when,
});
const inProject = (groupId = PROJECT) => ({ kind: 'project' as const, groupId });

const titles = async (user: string, groupId: string | null = null) =>
  (await listEventEntries(user, RANGE.from, RANGE.to, groupId)).map((e) => e.title);

beforeAll(async () => {
  await db.setUp([OWNER, MEMBER, ADMIN, STRANGER]);
  for (const [id, name, system] of [
    [PROJECT, 'Fraktion', false],
    [OTHER, 'Ortsgruppe', false],
    [SYSTEM, 'Grünerator', true],
  ] as const) {
    await db.query(
      `INSERT INTO groups (id, name, created_by, join_token, is_system)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
      [id, name, ADMIN, id, system]
    );
  }
}, 120_000);

afterAll(() => db.tearDown());

beforeEach(async () => {
  await db.query('DELETE FROM calendar_events');
  await db.query('DELETE FROM calendars');
  await db.query('UPDATE groups SET deleted_at = NULL, archived_at = NULL');
  await db.query('DELETE FROM group_memberships WHERE group_id = ANY($1)', [
    [PROJECT, OTHER, SYSTEM],
  ]);
  for (const user of [OWNER, MEMBER, ADMIN]) await join(db, user, PROJECT);
  await join(db, ADMIN, PROJECT, 'admin');
  await join(db, OWNER, OTHER);
  await join(db, OWNER, SYSTEM);
});

describe.skipIf(!db.url)('appointment rights', () => {
  it('hides an own appointment from everybody else', async () => {
    const event = await createEvent(OWNER, input('Zahnarzt'));

    await expect(getEvent(STRANGER, event.id)).rejects.toMatchObject({ status: 404 });
    await expect(updateEvent(STRANGER, event.id, { title: 'x' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(removeEvent(STRANGER, event.id)).rejects.toMatchObject({ status: 404 });
    await expect(getEvent(OWNER, 'no-uuid')).rejects.toMatchObject({ status: 404 });
    expect(await titles(STRANGER)).toEqual([]);
    expect(await titles(OWNER)).toEqual(['Zahnarzt']);
  });

  it('shows a project appointment to members; only author and project admin change it', async () => {
    const event = await createEvent(OWNER, input('Sitzung', inProject()));

    expect(await getEvent(MEMBER, event.id)).toMatchObject({ title: 'Sitzung', canEdit: false });
    await expect(updateEvent(MEMBER, event.id, { title: 'x' })).rejects.toMatchObject({
      status: 403,
    });
    await expect(removeEvent(MEMBER, event.id)).rejects.toMatchObject({ status: 403 });
    expect(await mayEditEvent(MEMBER, event.id)).toBe(false);
    expect(await mayEditEvent(OWNER, event.id)).toBe(true);
    expect(await mayEditEvent(ADMIN, event.id)).toBe(true);
    expect(await updateEvent(ADMIN, event.id, { title: 'Klausur' })).toMatchObject({
      title: 'Klausur',
      canEdit: true,
    });
    await expect(getEvent(STRANGER, event.id)).rejects.toMatchObject({ status: 404 });
  });

  it('keeps the appointment with a person who leaves and hides it from the others', async () => {
    const event = await createEvent(OWNER, input('Sitzung', inProject()));
    await db.query(
      'UPDATE group_memberships SET is_active = FALSE WHERE user_id = $1 AND group_id = $2',
      [OWNER, PROJECT]
    );

    expect(await getEvent(OWNER, event.id)).toMatchObject({
      place: { kind: 'own', calendarId: null },
      canEdit: true,
    });
    for (const other of [MEMBER, ADMIN]) {
      await expect(getEvent(other, event.id)).rejects.toMatchObject({ status: 404 });
      expect(await mayEditEvent(other, event.id)).toBe(false);
      expect(await titles(other)).toEqual([]);
    }
    expect(await titles(MEMBER, PROJECT)).toEqual([]);
  });

  it('treats a project in the Papierkorb like a left one', async () => {
    const event = await createEvent(OWNER, input('Sitzung', inProject()));
    await db.query('UPDATE groups SET deleted_at = now() WHERE id = $1', [PROJECT]);

    expect((await getEvent(OWNER, event.id)).place).toEqual({ kind: 'own', calendarId: null });
    await expect(getEvent(MEMBER, event.id)).rejects.toMatchObject({ status: 404 });
    await expect(createEvent(MEMBER, input('neu', inProject()))).rejects.toMatchObject({
      status: 404,
    });
  });

  it('takes no appointment into the system project', async () => {
    await expect(createEvent(OWNER, input('an alle', inProject(SYSTEM)))).rejects.toMatchObject({
      status: 404,
    });
  });

  it('keeps an archived project read-only', async () => {
    const event = await createEvent(OWNER, input('Sitzung', inProject()));
    await db.query('UPDATE groups SET archived_at = now() WHERE id = $1', [PROJECT]);

    expect(await getEvent(OWNER, event.id)).toMatchObject({ canEdit: false });
    await expect(removeEvent(ADMIN, event.id)).rejects.toMatchObject({ status: 403 });
    await expect(createEvent(OWNER, input('neu', inProject()))).rejects.toMatchObject({
      status: 403,
    });
  });

  it('refuses a calendar or project of somebody else', async () => {
    const foreign = await createCalendar(MEMBER, { name: 'Privat', color: 'red' });
    const own = { kind: 'own' as const, calendarId: foreign.id };

    await expect(createEvent(OWNER, input('x', own))).rejects.toMatchObject({ status: 404 });
    await expect(createEvent(STRANGER, input('x', inProject()))).rejects.toMatchObject({
      status: 404,
    });

    const event = await createEvent(OWNER, input('x'));
    await expect(updateEvent(OWNER, event.id, { place: own })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('checks origin and target when an appointment moves', async () => {
    const calendar = await createCalendar(OWNER, { name: 'Partei', color: 'green' });
    const event = await createEvent(OWNER, input('Sitzung'));

    expect(
      (await updateEvent(OWNER, event.id, { place: { kind: 'own', calendarId: calendar.id } }))
        .place
    ).toEqual({ kind: 'own', calendarId: calendar.id });
    expect((await updateEvent(OWNER, event.id, { place: inProject() })).place).toEqual(inProject());
    // A member who may not change it may not take it away either.
    await expect(
      updateEvent(MEMBER, event.id, { place: { kind: 'own', calendarId: null } })
    ).rejects.toMatchObject({ status: 403 });
    // The admin may not pull it into somebody's private calendar, …
    await expect(
      updateEvent(ADMIN, event.id, { place: { kind: 'own', calendarId: null } })
    ).rejects.toMatchObject({ status: 403 });
    // … not into a project they are not in, …
    await expect(updateEvent(ADMIN, event.id, { place: inProject(OTHER) })).rejects.toMatchObject({
      status: 404,
    });
    // … and not into one the author is not in.
    await join(db, ADMIN, OTHER);
    await db.query('DELETE FROM group_memberships WHERE group_id = $1 AND user_id = $2', [
      OTHER,
      OWNER,
    ]);
    await expect(updateEvent(ADMIN, event.id, { place: inProject(OTHER) })).rejects.toMatchObject({
      status: 403,
    });
    await join(db, OWNER, OTHER);
    expect((await updateEvent(ADMIN, event.id, { place: inProject(OTHER) })).place).toEqual(
      inProject(OTHER)
    );
  });
});

describe.skipIf(!db.url)('appointment index', () => {
  it("reads the personal calendar without scanning everybody's appointments", async () => {
    await db.query(
      `INSERT INTO calendar_events (user_id, title, first_day, last_day)
       SELECT $1, 'x', date '2027-01-12', date '2027-01-12' FROM generate_series(1, 20000)`,
      [STRANGER]
    );
    await createEvent(OWNER, input('Sitzung', inProject()));
    await db.query('ANALYZE calendar_events');

    db.asked.length = 0;
    await listEventEntries(OWNER, RANGE.from, RANGE.to, null);
    const listed = db.asked.find((q) => q.text.includes('FROM calendar_events'))!;
    const plan = (await db.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${listed.text}`, listed.params))
      .map((row) => row['QUERY PLAN'])
      .join('\n');
    if (process.env.PLAN_OUT) writeFileSync(process.env.PLAN_OUT, plan);

    expect(plan).not.toContain('Seq Scan on calendar_events');
  });
});

describe.skipIf(!db.url)('rights for a whole list', () => {
  it('asks once, and keeps the list when a membership ends in between', async () => {
    await join(db, MEMBER, OTHER);
    await createEvent(OWNER, input('Sitzung', inProject()));
    await createEvent(OWNER, input('Stammtisch', inProject(OTHER)));
    const rightsQuery = /FROM group_memberships gm JOIN groups/;
    db.before(rightsQuery, () =>
      db.query('DELETE FROM group_memberships WHERE group_id = $1 AND user_id = $2', [
        PROJECT,
        MEMBER,
      ])
    );
    db.asked.length = 0;

    const entries = await listEventEntries(MEMBER, RANGE.from, RANGE.to, null);

    expect(entries.map((e) => [e.title, e.editable]).sort()).toEqual([
      ['Sitzung', false],
      ['Stammtisch', false],
    ]);
    expect(db.asked.filter((q) => rightsQuery.test(q.text))).toHaveLength(1);
  });
});
