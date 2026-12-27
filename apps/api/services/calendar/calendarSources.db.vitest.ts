/**
 * What the calendar reads from Postgres: the access rules and the range live in
 * SQL. Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests"), in a
 * database of its own.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;
const query = async <T>(text: string, params?: unknown[]): Promise<T[]> =>
  (await pool.query(text, params)).rows as T[];

vi.mock('../../database/services/PostgresService.js', async (original) => ({
  ...(await original<object>()),
  getPostgresInstance: () => ({ query }),
}));

const { listMeetingsBetween } = await import('../meetings/meetingRepository.js');
const { listDecidedPolls } = await import('../schedulePolls/pollRepository.js');

const [OWNER, FRIEND, STRANGER] = [randomUUID(), randomUUID(), randomUUID()];
const PROJECT = randomUUID();

const join = (user: string) =>
  query(
    `INSERT INTO group_memberships (group_id, user_id, role, is_active) VALUES ($1, $2, 'member', TRUE)`,
    [PROJECT, user]
  );

async function meeting(
  title: string,
  {
    startedAt = '2027-01-12T17:00:00.000Z',
    status = 'ready',
    seconds = 1800 as number | null,
    deleted = false,
  } = {}
): Promise<string> {
  const [row] = await query<{ id: string }>(
    `INSERT INTO meetings (user_id, slug_suffix, recording_id, title, source, started_at,
                           duration_seconds, status, consent_at, deleted_at)
     VALUES ($1, $2, $3, $4, 'browser', $5, $6, $7, now(), $8) RETURNING id`,
    [
      OWNER,
      randomUUID().slice(0, 8),
      randomUUID(),
      title,
      startedAt,
      seconds,
      status,
      deleted ? new Date() : null,
    ]
  );
  return row.id;
}

const shareMeeting = (meetingId: string) =>
  query('INSERT INTO meeting_shares (meeting_id, group_id) VALUES ($1, $2)', [meetingId, PROJECT]);

async function poll(
  title: string,
  { day = '2027-01-12', chosen = true, deleted = false, owner = OWNER } = {}
): Promise<string> {
  const [row] = await query<{ id: string }>(
    `INSERT INTO schedule_polls (user_id, share_token, title, link_access, deleted_at)
     VALUES ($1, $2, $3, 'account', $4) RETURNING id`,
    [owner, title, title, deleted ? new Date() : null]
  );
  await query(
    `INSERT INTO schedule_poll_options (poll_id, day, start_time, chosen_at)
     VALUES ($1, $2, '18:00', $3)`,
    [row.id, day, chosen ? new Date() : null]
  );
  return row.id;
}

describe.skipIf(!url)('calendar sources', () => {
  const dbName = `calendar_${randomUUID().replace(/-/g, '')}`;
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
    await query(
      `INSERT INTO groups (id, name, created_by, join_token) VALUES ($1, 'Fraktion', $2, $3)`,
      [PROJECT, OWNER, PROJECT]
    );
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  beforeEach(async () => {
    await query('DELETE FROM meetings');
    await query('DELETE FROM schedule_polls');
    await query('DELETE FROM group_content_shares WHERE group_id = $1', [PROJECT]);
    await query('DELETE FROM group_memberships WHERE group_id = $1', [PROJECT]);
    await join(OWNER);
    await join(FRIEND);
  });

  describe('listMeetingsBetween', () => {
    const start = new Date('2027-01-10T23:00:00.000Z');
    const end = new Date('2027-01-17T23:00:00.000Z');
    const titles = async (user: string) =>
      (await listMeetingsBetween(user, start, end)).map((m) => m.title).sort();

    it('shows own recordings in every state, shared ones only when ready', async () => {
      for (const status of ['transcribing', 'analyzing', 'ready', 'failed']) {
        await shareMeeting(await meeting(status, { status }));
      }
      expect(await titles(OWNER)).toEqual(['analyzing', 'failed', 'ready', 'transcribing']);
      expect(await titles(FRIEND)).toEqual(['ready']);
    });

    it('never shows a recording of somebody else or from the Papierkorb', async () => {
      await meeting('private');
      await shareMeeting(await meeting('trashed', { deleted: true }));
      expect(await titles(STRANGER)).toEqual([]);
      expect(await titles(FRIEND)).toEqual([]);
      expect(await titles(OWNER)).toEqual(['private']);
    });

    it('includes what reaches into the range, not what ends at its start', async () => {
      await meeting('reaches in', { startedAt: '2027-01-10T22:30:00.000Z', seconds: 3600 });
      await meeting('unknown length', { startedAt: '2027-01-10T22:30:00.000Z', seconds: null });
      await meeting('ends at start', { startedAt: '2027-01-10T22:00:00.000Z', seconds: 3600 });
      await meeting('starts at end', { startedAt: end.toISOString() });
      expect(await titles(OWNER)).toEqual(['reaches in', 'unknown length']);
    });
  });

  describe('listDecidedPolls', () => {
    const titles = async (user: string) =>
      (await listDecidedPolls(user, '2027-01-11', '2027-01-18')).map((p) => p.title).sort();

    it('shows own, project and answered polls, and only fixed dates', async () => {
      await poll('own');
      const shared = await poll('shared');
      await query(
        `INSERT INTO group_content_shares (content_type, content_id, group_id, shared_by_user_id)
         VALUES ('schedule_polls', $1, $2, $3)`,
        [shared, PROJECT, OWNER]
      );
      const answered = await poll('answered');
      await query('INSERT INTO schedule_poll_answers (poll_id, user_id) VALUES ($1, $2)', [
        answered,
        STRANGER,
      ]);
      await poll('open', { chosen: false });
      await poll('trashed', { deleted: true });

      expect(await titles(OWNER)).toEqual(['answered', 'own', 'shared']);
      expect(await titles(FRIEND)).toEqual(['shared']);
      expect(await titles(STRANGER)).toEqual(['answered']);

      await query('UPDATE group_memberships SET is_active = FALSE WHERE user_id = $1', [FRIEND]);
      expect(await titles(FRIEND)).toEqual([]);
    });

    it('takes the first day of the range and not the day after its last', async () => {
      await poll('first', { day: '2027-01-11' });
      await poll('last', { day: '2027-01-17' });
      await poll('after', { day: '2027-01-18' });
      expect(await titles(OWNER)).toEqual(['first', 'last']);
      expect((await listDecidedPolls(OWNER, '2027-01-11', '2027-01-12'))[0]).toEqual({
        shareToken: 'first',
        title: 'first',
        slot: { day: '2027-01-11', startTime: '18:00', endTime: null },
      });
    });
  });
});
