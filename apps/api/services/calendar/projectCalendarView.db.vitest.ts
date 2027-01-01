/**
 * What a project calendar shows: the access rules live in SQL and in the board
 * document. Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests"), in a
 * database of its own.
 */
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;
const query = async <T>(text: string, params?: unknown[]): Promise<T[]> =>
  (await pool.query(text, params)).rows as T[];

const database = {
  query,
  queryOne: async (text: string, params?: unknown[]) => (await query(text, params))[0] ?? null,
  ensureInitialized: async () => {},
};
// The boards read through the inner module, everything else through the outer one.
vi.mock('../../database/services/PostgresService.js', async (original) => ({
  ...(await original<object>()),
  getPostgresInstance: () => database,
}));
vi.mock('../../database/services/PostgresService/PostgresService.js', async (original) => ({
  ...(await original<object>()),
  getPostgresInstance: () => database,
}));

const readConnectedCalendars = vi.fn();
vi.mock('../connections/connectedCalendars.js', () => ({ readConnectedCalendars }));

const { loadProjectCalendarView } = await import('./projectCalendarView.js');
const { resolveGroupId } = await import('../groups/resolveGroupId.js');

const [OWNER, FRIEND, STRANGER] = [randomUUID(), randomUUID(), randomUUID()];
const [PROJECT, OTHER] = [randomUUID(), randomUUID()];
const RANGE = { from: '2027-01-11', to: '2027-01-18' };

const join = (user: string, group = PROJECT) =>
  query(
    `INSERT INTO group_memberships (group_id, user_id, role, is_active) VALUES ($1, $2, 'member', TRUE)`,
    [group, user]
  );

async function meeting(
  title: string,
  { group = PROJECT as string | null, status = 'ready', deleted = false } = {}
): Promise<{ id: string; suffix: string }> {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 6);
  const [row] = await query<{ id: string }>(
    `INSERT INTO meetings (user_id, slug_suffix, recording_id, title, source, started_at,
                           duration_seconds, status, consent_at, deleted_at)
     VALUES ($1, $2, $3, $4, 'browser', '2027-01-12T17:00:00.000Z', 1800, $5, now(), $6)
     RETURNING id`,
    [OWNER, suffix, randomUUID(), title, status, deleted ? new Date() : null]
  );
  if (group) {
    await query('INSERT INTO meeting_shares (meeting_id, group_id) VALUES ($1, $2)', [
      row.id,
      group,
    ]);
  }
  return { id: row.id, suffix };
}

const shareContent = (type: string, id: string, group: string) =>
  query(
    `INSERT INTO group_content_shares (content_type, content_id, group_id, shared_by_user_id)
     VALUES ($1, $2, $3, $4)`,
    [type, id, group, OWNER]
  );

async function poll(
  title: string,
  { group = PROJECT as string | null, chosen = true, deleted = false, day = '2027-01-13' } = {}
): Promise<void> {
  const [row] = await query<{ id: string }>(
    `INSERT INTO schedule_polls (user_id, share_token, title, link_access, deleted_at)
     VALUES ($1, $2, $3, 'account', $4) RETURNING id`,
    [OWNER, title, title, deleted ? new Date() : null]
  );
  await query(
    `INSERT INTO schedule_poll_options (poll_id, day, start_time, chosen_at)
     VALUES ($1, $2, '18:00', $3)`,
    [row.id, day, chosen ? new Date() : null]
  );
  if (group) await shareContent('schedule_polls', row.id, group);
}

const unlockMeetings = (person: string) =>
  query(
    `INSERT INTO early_access_requests (user_id, feature, granted_at) VALUES ($1, 'meetings', NOW())`,
    [person]
  );

type Card = { id: string; title: string; due?: string; status?: string; archived?: boolean };

/** A board shared into `group`, holding `cards`. */
async function board(cards: Card[], { group = PROJECT, linked = true } = {}): Promise<string> {
  const id = randomUUID();
  await query(
    `INSERT INTO collaborative_documents (id, title, created_by, document_subtype)
     VALUES ($1, 'Aufgaben', $2, 'boards')`,
    [id, OWNER]
  );
  await shareContent('collaborative_documents', id, group);
  if (linked) await query('UPDATE groups SET task_board_id = $1 WHERE id = $2', [id, group]);

  const doc = new Y.Doc();
  doc.getArray('fields').push([
    {
      id: 'field-status',
      name: 'Status',
      type: 'select',
      typeOptions: {
        options: [
          { id: 'open', name: 'Offen' },
          { id: 'done', name: 'Erledigt', isDone: true },
        ],
      },
    },
  ]);
  doc.getArray('rows').push(
    cards.map((card) => ({
      id: card.id,
      cells: {
        'field-title': card.title,
        'field-status': card.status ?? 'open',
        ...(card.due ? { 'field-due-date': card.due } : {}),
      },
      ...(card.archived ? { archivedAt: '2027-01-01T00:00:00.000Z' } : {}),
    }))
  );
  await query('INSERT INTO yjs_document_updates (document_id, update_data) VALUES ($1, $2)', [
    id,
    gzipSync(Y.encodeStateAsUpdate(doc)),
  ]);
  return id;
}

const view = (userId: string, groupId = PROJECT) =>
  loadProjectCalendarView({ userId, groupId, ...RANGE });

describe.skipIf(!url)('project calendar', () => {
  const dbName = `project_calendar_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [OWNER, FRIEND, STRANGER]) {
      await query(`INSERT INTO profiles (id, display_name, email) VALUES ($1, 'Person', $2)`, [
        id,
        `${id}@example.org`,
      ]);
    }
    for (const [id, name, suffix] of [
      [PROJECT, 'Fraktion', 'Ab3xK9'],
      [OTHER, 'Vorstand', 'Cd4yL8'],
    ]) {
      await query(
        `INSERT INTO groups (id, name, created_by, join_token, slug_suffix)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, name, OWNER, id, suffix]
      );
    }
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  beforeEach(async () => {
    await query('UPDATE groups SET task_board_id = NULL, deleted_at = NULL, is_system = FALSE');
    await query('DELETE FROM meetings');
    await query('DELETE FROM schedule_polls');
    await query('DELETE FROM group_content_shares');
    await query('DELETE FROM yjs_document_updates');
    await query('DELETE FROM collaborative_documents');
    await query('DELETE FROM group_memberships');
    await query('DELETE FROM early_access_requests');
    for (const person of [OWNER, FRIEND]) await unlockMeetings(person);
    await join(OWNER);
    await join(FRIEND);
    await join(OWNER, OTHER);
    readConnectedCalendars.mockClear();
  });

  it('shows what the project has, the same to every member', async () => {
    const shared = await meeting('Sitzung');
    await meeting('private', { group: null });
    await meeting('still transcribing', { status: 'transcribing' });
    await meeting('trashed', { deleted: true });
    await poll('klausur');
    await poll('open', { chosen: false });
    await poll('gone', { deleted: true });
    await poll('unshared', { group: null });
    await poll('later', { day: '2027-01-18' });

    const own = await view(OWNER);
    expect(own).toEqual({
      entries: [
        {
          id: `recording:${shared.id}`,
          source: 'recording',
          title: 'Sitzung',
          allDay: false,
          start: '2027-01-12T17:00:00.000Z',
          end: '2027-01-12T17:30:00.000Z',
          path: `/meetings/sitzung-${shared.suffix}`,
          calendarId: null,
          editable: false,
        },
        {
          id: 'poll:klausur',
          source: 'poll',
          title: 'klausur',
          allDay: false,
          start: '2027-01-13T17:00:00.000Z',
          end: '2027-01-13T18:00:00.000Z',
          path: expect.stringContaining('klausur'),
          calendarId: null,
          editable: false,
        },
      ],
      unavailable: [],
      connected: null,
      subscriptions: [],
    });
    expect(await view(FRIEND)).toEqual(own);
    expect(readConnectedCalendars).not.toHaveBeenCalled();

    // With the calendar alone the recordings stay out.
    await query('DELETE FROM early_access_requests WHERE user_id = $1', [FRIEND]);
    expect((await view(FRIEND))?.entries.map(({ source }) => source)).toEqual(['poll']);
  });

  it('shows nothing of another project', async () => {
    await meeting('other meeting', { group: OTHER });
    await poll('other', { group: OTHER });
    await board([{ id: 'c', title: 'other card', due: '2027-01-12' }], { group: OTHER });

    expect(await view(OWNER)).toEqual({
      entries: [],
      unavailable: [],
      connected: null,
      subscriptions: [],
    });
  });

  it('shows the open dated cards of the linked task board only', async () => {
    const id = await board([
      { id: 'due', title: 'Antrag', due: '2027-01-12' },
      { id: 'done', title: 'done', due: '2027-01-12', status: 'done' },
      { id: 'archived', title: 'archived', due: '2027-01-12', archived: true },
      { id: 'undated', title: 'undated' },
      { id: 'past', title: 'past', due: '2027-01-10' },
      { id: 'after', title: 'after', due: '2027-01-18' },
    ]);
    await board([{ id: 'x', title: 'not the task board', due: '2027-01-12' }], { linked: false });

    const expected = {
      entries: [
        {
          id: `card:${id}:due`,
          source: 'card',
          title: 'Antrag',
          allDay: true,
          start: '2027-01-12',
          end: '2027-01-13',
          path: `/boards/${id}?card=due`,
          calendarId: null,
          editable: false,
        },
      ],
      unavailable: [],
      connected: null,
      subscriptions: [],
    };
    expect(await view(OWNER)).toEqual(expected);
    expect(await view(FRIEND)).toEqual(expected);
  });

  it('names the cards as unavailable when the board does not load', async () => {
    await board([{ id: 'due', title: 'Antrag', due: '2027-01-12' }]);
    expect((await view(OWNER))?.entries).toHaveLength(1);
    await query('UPDATE yjs_document_updates SET update_data = $1', [Buffer.from('broken')]);
    await poll('klausur');

    const result = await view(OWNER);
    expect(result?.unavailable).toEqual(['card']);
    expect(result?.entries.map((e) => e.id)).toEqual(['poll:klausur']);
  });

  it('is null for whoever is not in the project, for a trashed and the system project', async () => {
    await poll('klausur');
    expect(await view(STRANGER)).toBeNull();
    expect(await view(OWNER, randomUUID())).toBeNull();

    await query('UPDATE group_memberships SET is_active = FALSE WHERE user_id = $1', [FRIEND]);
    expect(await view(FRIEND)).toBeNull();

    await query('UPDATE groups SET is_system = TRUE WHERE id = $1', [PROJECT]);
    expect(await view(OWNER)).toBeNull();

    await query('UPDATE groups SET is_system = FALSE, deleted_at = now() WHERE id = $1', [PROJECT]);
    expect(await view(OWNER)).toBeNull();
    expect(readConnectedCalendars).not.toHaveBeenCalled();
  });

  it('resolves the slug of the web address and the raw uuid, nothing else', async () => {
    expect(await resolveGroupId('fraktion-Ab3xK9')).toBe(PROJECT);
    expect(await resolveGroupId(PROJECT)).toBe(PROJECT);
    expect(await resolveGroupId('fraktion-Zz9zZ9')).toBeNull();
    expect(await resolveGroupId(randomUUID())).toBeNull();
    expect(await resolveGroupId('nonsense')).toBeNull();

    await query('UPDATE groups SET deleted_at = now() WHERE id = $1', [PROJECT]);
    expect(await resolveGroupId('fraktion-Ab3xK9')).toBeNull();
  });
});
