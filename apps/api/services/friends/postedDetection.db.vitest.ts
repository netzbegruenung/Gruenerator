/**
 * Die „Gepostet"-Erkennung gegen ein echtes PostgreSQL: ihre Abfrage ist aus
 * Teilen zusammengesetzt, `sqlPrepare.db.vitest.ts` sieht sie deshalb nicht.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const today = new Date().toISOString().slice(0, 10);
const search = vi.fn(async () => ({
  points: [
    {
      score: 0.99,
      payload: {
        example_id: 'p1',
        platform: 'instagram',
        source_account: 'gruene_x',
        published_at: `${today}T12:00:00Z`,
        content: 'Radwege jetzt',
      },
    },
  ],
}));

vi.mock('../../database/services/QdrantService/index.js', () => ({
  getQdrantInstance: () => ({
    init: async () => {},
    readClient: () => ({ query: search }),
  }),
}));
vi.mock('../mistral/index.js', () => ({
  mistralEmbeddingService: { init: async () => {}, generateEmbedding: async () => [0.1] },
}));

const { detectPostedSuggestions } = await import('./postedDetection.js');
const { updateFriendPrefs } = await import('./friendPrefs.js');

const USER = randomUUID();

describe.skipIf(!url)('posted_detected gegen Postgres', () => {
  // A database of its own: migrations.db.vitest.ts needs the shared one empty.
  const dbName = `friendposted_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      USER,
      `${USER}@example.invalid`,
    ]);
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('findet Solis Vorschlag unter dem Account aus den eigenen Einstellungen', async () => {
    await updateFriendPrefs(USER, 'social', { account: '@gruene_x' });
    const thread = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, friend_id) VALUES ($1, 'S', 'social') RETURNING id`,
      [USER]
    );
    const message = await pool.query<{ id: string }>(
      `INSERT INTO chat_messages (thread_id, role, content) VALUES ($1, 'assistant', 'Radwege jetzt')
       RETURNING id`,
      [thread.rows[0]!.id]
    );
    await pool.query(
      `INSERT INTO friend_runs (user_id, friend_id, day, outcome, thread_id, message_id)
       VALUES ($1, 'social', CURRENT_DATE, 'posted', $2, $3)`,
      [USER, thread.rows[0]!.id, message.rows[0]!.id]
    );

    expect(await detectPostedSuggestions()).toBe(1);
    expect(search).toHaveBeenCalledOnce();
    const { rows } = await pool.query(`SELECT kind FROM friend_signals WHERE user_id = $1`, [USER]);
    expect(rows).toEqual([{ kind: 'posted_detected' }]);
  });
});
