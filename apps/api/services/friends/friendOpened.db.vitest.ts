/**
 * „Geöffnet“ gegen ein echtes PostgreSQL: Punkt, Ledger, Glocke und die Zahl
 * der ungeöffneten Briefings in Folge.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  get pool() {
    return pool;
  },
  ensureInitialized: async () => {},
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
  transaction: async <T>(callback: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const { markFriendOpened, unopenedStreak } = await import('./friendLedger.js');
const { ensureFriendThread, listFriendSummaries } = await import('./friendThread.js');
const { dueDailyRuns, dueOccasionRuns } = await import('./friendWorker.js');
const { recordFriendTurnSignals } = await import('./friendSignals.js');

const USER = randomUUID();
const threads = { social: '', assistenz: '' };
type Friend = keyof typeof threads;

/** Ein zugestellter Lauf samt Nachricht; `ago` in Tagen. */
async function posted(friendId: Friend, ago: number, opened = false): Promise<void> {
  const message = await pool.query<{ id: string }>(
    `INSERT INTO chat_messages (thread_id, role, content, tool_results, created_at)
     VALUES ($1, 'assistant', 'x', '{"intent":"friend_proactive"}', NOW() - $2::int * INTERVAL '1 day')
     RETURNING id`,
    [threads[friendId], ago]
  );
  await pool.query(
    `INSERT INTO friend_runs (user_id, friend_id, day, outcome, thread_id, message_id, opened_at, updated_at)
     VALUES ($1, $2, CURRENT_DATE - $3::int, 'posted', $4, $5,
             CASE WHEN $6 THEN NOW() END, '2027-01-01T06:00:00Z')`,
    [USER, friendId, ago, threads[friendId], message.rows[0]!.id, opened]
  );
}

const bell = (type: string, friendId: Friend) =>
  pool.query(
    `INSERT INTO notifications (user_id, type, title, metadata, group_key)
     VALUES ($1, $2, 't', jsonb_build_object('friendId', $3::text), $4)`,
    [USER, type, friendId, `friend-${friendId}-x`]
  );
const unreadBells = async () =>
  (
    await pool.query<{ type: string; friend: string }>(
      `SELECT type, metadata->>'friendId' AS friend FROM notifications
       WHERE user_id = $1 AND is_read = false ORDER BY type, friend`,
      [USER]
    )
  ).rows.map((r) => `${r.type}:${r.friend}`);
const dots = async () =>
  Object.fromEntries(
    (await listFriendSummaries(USER, ['social', 'assistenz'])).map((f) => [f.id, f.unread])
  );
const openedDays = async () =>
  (
    await pool.query<{ friend_id: string; opened_at: Date | null; updated_at: Date }>(
      `SELECT friend_id, opened_at, updated_at FROM friend_runs WHERE user_id = $1
       ORDER BY friend_id, day`,
      [USER]
    )
  ).rows;

describe.skipIf(!url)('Geöffnet gegen Postgres', () => {
  const dbName = `friendopened_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(
      `INSERT INTO profiles (id, email, ai_consent_at, is_admin) VALUES ($1, $2, NOW(), true)`,
      [USER, `${USER}@example.invalid`]
    );
    for (const id of ['social', 'assistenz'] as const) {
      const thread = await pool.query<{ id: string }>(
        `INSERT INTO chat_threads (user_id, title, friend_id, slug_suffix) VALUES ($1, 'T', $2, $3)
         RETURNING id`,
        [USER, id, id.slice(0, 6)]
      );
      threads[id] = thread.rows[0]!.id;
    }
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM notifications WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM friend_hints WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM friend_prefs WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM chat_messages WHERE thread_id = ANY($1)`, [
      Object.values(threads),
    ]);
  });

  it('nimmt den Punkt beim Öffnen weg, auch bei Soli', async () => {
    await posted('social', 1);
    await posted('social', 0);
    await posted('assistenz', 0);
    await bell('friend_message', 'social');
    await bell('friend_attention', 'social');
    await bell('daily_briefing', 'assistenz');
    expect(await dots()).toEqual({ social: true, assistenz: true });

    await markFriendOpened(USER, 'social');

    expect(await dots()).toEqual({ social: false, assistenz: true });
    expect((await openedDays()).map((r) => [r.friend_id, r.opened_at !== null])).toEqual([
      ['assistenz', false],
      ['social', true],
      ['social', true],
    ]);
    // Die Pause bleibt stehen: sie braucht eine Entscheidung.
    expect(await unreadBells()).toEqual(['daily_briefing:assistenz', 'friend_attention:social']);
    await markFriendOpened(USER, 'assistenz');
    expect(await unreadBells()).toEqual(['friend_attention:social']);
  });

  it('nennt Soli erst mit Chat eingeschaltet', async () => {
    const fresh = randomUUID();
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      fresh,
      `${fresh}@example.invalid`,
    ]);
    const on = async () => (await listFriendSummaries(fresh, ['social']))[0]!.proactive;
    expect(await on()).toBe(false);
    await ensureFriendThread(fresh, 'social');
    expect(await on()).toBe(true);
  });

  it('zählt einen Hinweis am Ende des Chats als ungelesen und geöffnet als Aktivität', async () => {
    const message = await pool.query<{ id: string }>(
      `INSERT INTO chat_messages (thread_id, role, content, tool_results)
       VALUES ($1, 'assistant', 'x', '{"intent":"friend_proactive","hint":{"kind":"umfrage"}}')
       RETURNING id`,
      [threads.assistenz]
    );
    await pool.query(
      `INSERT INTO friend_hints (user_id, friend_id, key, kind, day, outcome, message_id)
       VALUES ($1, 'assistenz', 'k', 'umfrage', CURRENT_DATE, 'posted', $2)`,
      [USER, message.rows[0]!.id]
    );
    // Sonst zählte schon der frische Chat als Aktivität.
    await pool.query(
      `UPDATE chat_threads SET created_at = NOW() - INTERVAL '30 days' WHERE id = $1`,
      [threads.assistenz]
    );
    await pool.query(
      `INSERT INTO friend_prefs (user_id, friend_id, proactive, email, weekdays, updated_at)
       VALUES ($1, 'assistenz', true, true, '{0,1,2,3,4,5,6}', NOW() - INTERVAL '30 days')`,
      [USER]
    );
    const tomorrow = new Date(Date.now() + 86_400_000);
    tomorrow.setUTCHours(10, 0, 0, 0);
    const day = tomorrow.toISOString().slice(0, 10);

    expect((await dots()).assistenz).toBe(true);
    expect(await dueDailyRuns('assistenz', tomorrow, 10)).toEqual([]);
    expect(await dueOccasionRuns('assistenz', day, 11, 10)).toEqual([]);

    await markFriendOpened(USER, 'assistenz');

    expect((await dots()).assistenz).toBe(false);
    const opened = await pool.query(
      `SELECT 1 FROM friend_hints WHERE user_id = $1 AND opened_at IS NOT NULL`,
      [USER]
    );
    expect(opened.rowCount).toBe(1);
    expect(await dueDailyRuns('assistenz', tomorrow, 10)).toEqual([USER]);
    expect(await dueOccasionRuns('assistenz', day, 11, 10)).toEqual([USER]);
  });

  it('setzt den Zeitpunkt nur einmal', async () => {
    await posted('assistenz', 0);
    await markFriendOpened(USER, 'assistenz');
    const first = (await openedDays())[0]!.opened_at;
    await markFriendOpened(USER, 'assistenz');
    expect((await openedDays())[0]!.opened_at).toEqual(first);
  });

  it('zählt eine Antwort als geöffnet', async () => {
    await posted('social', 0);
    await bell('friend_message', 'social');
    await recordFriendTurnSignals({
      threadId: threads.social,
      userId: USER,
      agentId: 'gruenerator-friend-social',
      toolNames: [],
    });
    expect((await openedDays())[0]!.opened_at).not.toBeNull();
    expect(await unreadBells()).toEqual([]);
  });

  it('zählt nur die letzten ungeöffneten in Folge', async () => {
    const today = (await pool.query<{ d: string }>(`SELECT CURRENT_DATE::text AS d`)).rows[0]!.d;
    await posted('assistenz', 5);
    await posted('assistenz', 4, true);
    await posted('assistenz', 3);
    await posted('assistenz', 2);
    await posted('assistenz', 1);
    // Der Lauf von heute zählt noch nicht.
    await posted('assistenz', 0);
    expect(await unopenedStreak(USER, 'assistenz', today)).toBe(3);
    await pool.query(
      `UPDATE friend_runs SET opened_at = NOW() WHERE user_id = $1 AND day = $2::date - 1`,
      [USER, today]
    );
    expect(await unopenedStreak(USER, 'assistenz', today)).toBe(0);
    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);
    await posted('assistenz', 2);
    await posted('assistenz', 1);
    expect(await unopenedStreak(USER, 'assistenz', today)).toBe(2);
  });

  it('ändert den Zeitpunkt in der Aktivität nicht', async () => {
    await posted('social', 0);
    await markFriendOpened(USER, 'social');
    expect((await openedDays())[0]!.updated_at.toISOString()).toBe('2027-01-01T06:00:00.000Z');
  });
});
