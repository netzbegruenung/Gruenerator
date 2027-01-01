/**
 * Was die Karten auf `/friends` zeigen, gegen ein echtes PostgreSQL: die letzte
 * Nachricht, die ein Friend von sich aus schrieb, und wie der heutige Lauf ausging.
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
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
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

const { loadFriendLatest } = await import('./friendLatest.js');

const USER = randomUUID();
const OTHER = randomUUID();
const TODAY = '2027-01-07';

async function thread(userId = USER): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO chat_threads (user_id, agent_id, title, thread_type, slug_suffix, friend_id, created_via)
     VALUES ($1, 'a', 'Soli', 'chat', $2, 'social', 'job') RETURNING id`,
    [userId, randomUUID().slice(0, 6)]
  );
  return rows[0]!.id;
}

async function message(
  threadId: string,
  day: string,
  content: string,
  { userId = USER, tool = {} }: { userId?: string; tool?: object } = {}
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO chat_messages (thread_id, role, content, tool_results)
     VALUES ($1, 'assistant', $2, $3) RETURNING id`,
    [threadId, content, JSON.stringify({ intent: 'friend_proactive', ...tool })]
  );
  await pool.query(
    `INSERT INTO friend_runs (user_id, friend_id, day, outcome, thread_id, message_id)
     VALUES ($1, 'social', $2, 'posted', $3, $4)`,
    [userId, day, threadId, rows[0]!.id]
  );
  return rows[0]!.id;
}

describe.skipIf(!url)('loadFriendLatest', () => {
  const dbName = `friendlatest_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [USER, OTHER]) {
      await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
        id,
        `${id}@example.invalid`,
      ]);
    }
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_runs WHERE user_id = ANY($1::uuid[])`, [[USER, OTHER]]);
    await pool.query(`DELETE FROM chat_threads WHERE user_id = ANY($1::uuid[])`, [[USER, OTHER]]);
  });

  it('gibt ohne Lauf nichts zurück', async () => {
    expect(await loadFriendLatest(USER, 'social', TODAY)).toEqual({ today: null, latest: null });
  });

  it('sagt an einem Tag ohne Briefing, dass ein Hinweis im Chat steht', async () => {
    const t = await thread();
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO chat_messages (thread_id, role, content) VALUES ($1, 'assistant', 'Hinweis') RETURNING id`,
      [t]
    );
    await pool.query(
      `INSERT INTO friend_runs (user_id, friend_id, day, outcome) VALUES ($1, 'assistenz', $2, 'silent')`,
      [USER, TODAY]
    );
    await pool.query(
      `INSERT INTO friend_hints (user_id, friend_id, key, kind, day, outcome, message_id)
       VALUES ($1, 'assistenz', 'k', 'erwaehnung', $2, 'posted', $3)`,
      [USER, TODAY, rows[0]!.id]
    );
    expect(await loadFriendLatest(USER, 'assistenz', TODAY)).toEqual({
      today: 'silent',
      hinted: true,
      latest: null,
    });
  });

  it('nimmt die jüngste Nachricht und trennt den Vorschlag von seinen Belegen', async () => {
    const t = await thread();
    await message(t, '2027-01-02', 'Alt');
    const id = await message(
      t,
      '2027-01-05',
      'Schöner Anlass.\n\n- [@gruene auf Instagram, 4. Januar 2027](https://i.example/p/1/): „Hallo“\n- Termin „Rat“, 2027-01-08\n- [Karte „Infostand“, fällig 2027-01-09](/boards/b1)',
      {
        tool: {
          toolCalls: [
            {
              toolName: 'sharepic',
              result: { variants: [{ id: 'v1', canvasType: 'freeform', initialProps: {} }] },
            },
          ],
        },
      }
    );
    await pool.query(
      `INSERT INTO friend_runs (user_id, friend_id, day, outcome) VALUES ($1, 'social', $2, 'silent')`,
      [USER, TODAY]
    );
    const { today, latest } = await loadFriendLatest(USER, 'social', TODAY);
    expect(today).toBe('silent');
    expect(latest).toMatchObject({
      messageId: id,
      day: '2027-01-05',
      text: 'Schöner Anlass.',
      sources: [
        { label: '@gruene auf Instagram', url: 'https://i.example/p/1/' },
        { label: 'Termin „Rat“', url: null },
        { label: 'Karte „Infostand“', url: '/boards/b1' },
      ],
      sharepic: { id: 'v1' },
      briefing: null,
      feedback: null,
    });
  });

  it('zeigt weder Chats aus dem Papierkorb noch die anderer Personen', async () => {
    const t = await thread();
    await message(t, '2027-01-05', 'Meins');
    await pool.query(`UPDATE chat_threads SET deleted_at = NOW() WHERE id = $1`, [t]);
    await message(await thread(OTHER), '2027-01-06', 'Fremd', { userId: OTHER });
    expect((await loadFriendLatest(USER, 'social', TODAY)).latest).toBeNull();
  });

  it('liest das Briefing in Teilen und verwirft eine fremde Form', async () => {
    const t = await thread();
    const briefing = { intro: 'Hallo', sections: [], recap: null };
    await message(t, '2027-01-05', 'a', { tool: { briefing: { intro: 1 } } });
    expect((await loadFriendLatest(USER, 'social', TODAY)).latest?.briefing).toBeNull();
    await message(t, '2027-01-06', 'b', { tool: { briefing } });
    expect((await loadFriendLatest(USER, 'social', TODAY)).latest?.briefing).toEqual(briefing);
  });
});
