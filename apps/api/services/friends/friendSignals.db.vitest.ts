/**
 * `recordSignal` gegen ein echtes PostgreSQL: welcher Vorschlag das Signal
 * bekommt, entscheidet die Abfrage, nicht ein Mock.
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
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const { recordSignal, recordFriendTurnSignals, recordVariantSignal } =
  await import('./friendSignals.js');

const USER = randomUUID();
const OTHER = randomUUID();
let threadId: string;
let messageId: string;

const signalRows = async (): Promise<{ day: string; kind: string }[]> =>
  (
    await pool.query(
      `SELECT day::text AS day, kind FROM friend_signals WHERE user_id = $1 ORDER BY day`,
      [USER]
    )
  ).rows;

async function insertRun(
  daysAgo: number,
  extra: { messageId?: string; variantId?: string } = {}
): Promise<void> {
  await pool.query(
    `INSERT INTO friend_runs (user_id, friend_id, day, outcome, thread_id, message_id, sharepic_variant_id)
     VALUES ($1, 'social', CURRENT_DATE - $2::int, 'posted', $3, $4, $5)`,
    [USER, daysAgo, threadId, extra.messageId ?? null, extra.variantId ?? null]
  );
}

describe.skipIf(!url)('friend_signals gegen Postgres', () => {
  const dbName = `friendsignals_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [USER, OTHER]) {
      await pool.query(
        `INSERT INTO profiles (id, email, ai_consent_at, is_admin) VALUES ($1, $2, NOW(), true)`,
        [id, `${id}@example.invalid`]
      );
    }
    const thread = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, friend_id) VALUES ($1, 'S', 'social') RETURNING id`,
      [USER]
    );
    threadId = thread.rows[0]!.id;
    const message = await pool.query<{ id: string }>(
      `INSERT INTO chat_messages (thread_id, role, content) VALUES ($1, 'assistant', 'x') RETURNING id`,
      [threadId]
    );
    messageId = message.rows[0]!.id;
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);
  });

  it('records a signal on the run of the message', async () => {
    await insertRun(0, { messageId });
    expect(await recordSignal(USER, { messageId }, 'copied_text')).toBe(true);
    expect(await signalRows()).toHaveLength(1);
  });

  it('counts a repeated signal once', async () => {
    await insertRun(0, { messageId });
    await recordSignal(USER, { messageId }, 'copied_text');
    expect(await recordSignal(USER, { messageId }, 'copied_text')).toBe(true);
    expect(await signalRows()).toHaveLength(1);
  });

  it('ignores a message of another person', async () => {
    await insertRun(0, { messageId });
    expect(await recordSignal(OTHER, { messageId }, 'copied_text')).toBe(false);
    expect(await signalRows()).toHaveLength(0);
  });

  it('finds the run by sharepic variant', async () => {
    await insertRun(1, { variantId: 'v-1' });
    expect(await recordSignal(USER, { variantId: 'v-1' }, 'edited_sharepic')).toBe(true);
    expect(await signalRows()).toHaveLength(1);
  });

  it('finds the latest posted run of a thread within 7 days', async () => {
    await insertRun(2);
    await insertRun(9);
    expect(await recordSignal(USER, { threadId }, 'replied')).toBe(true);
    const rows = await signalRows();
    expect(rows).toHaveLength(1);
    const expected = (await pool.query<{ d: string }>(`SELECT (CURRENT_DATE - 2)::text AS d`))
      .rows[0]!.d;
    expect(rows[0]!.day).toBe(expected);

    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1 AND day = CURRENT_DATE - 2`, [
      USER,
    ]);
    expect(await recordSignal(USER, { threadId }, 'posted_detected')).toBe(false);
  });

  it('records replied and edited_sharepic for a friend thread turn', async () => {
    await insertRun(0);
    await recordFriendTurnSignals({
      threadId,
      userId: USER,
      agentId: 'gruenerator-friend-social',
      toolNames: ['edit_sharepic'],
    });
    const kinds = (await signalRows()).map((r) => r.kind).sort();
    expect(kinds).toEqual(['edited_sharepic', 'replied']);
  });

  it('does nothing for a thread without a friend run', async () => {
    await recordFriendTurnSignals({
      threadId,
      userId: USER,
      agentId: 'gruenerator-friend-social',
      toolNames: ['edit_sharepic'],
    });
    expect(await signalRows()).toHaveLength(0);
  });

  it('counts a revised variant for the newest suggestion of the thread', async () => {
    await insertRun(0, { variantId: 'v-today' });
    await recordVariantSignal(USER, 'v-revised', threadId, 'downloaded');
    expect(await signalRows()).toHaveLength(1);
  });

  it('never moves a signal on an old friend draft to a newer suggestion', async () => {
    await insertRun(0, { variantId: 'v-today' });
    await insertRun(10, { variantId: 'v-old' });
    await recordVariantSignal(USER, 'v-old', threadId, 'downloaded');
    expect(await signalRows()).toHaveLength(0);
  });
});
