/**
 * Word search over chats against a real PostgreSQL (#6907): every word in any
 * order, exact phrases first even when they are older than the LIMIT reaches.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job "Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

vi.mock('../../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => ({
    query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
      (await pool.query<Record<string, unknown>>(text, params)).rows,
  }),
}));

const { searchChatHistory } = await import('./chatSearchService.js');

const A = randomUUID();

async function thread(title: string | null, content: string, ageHours: number): Promise<string> {
  const id = randomUUID();
  await pool.query(`INSERT INTO chat_threads (id, user_id, title) VALUES ($1, $2, $3)`, [
    id,
    A,
    title,
  ]);
  await pool.query(
    `INSERT INTO chat_messages (thread_id, role, user_id, content, created_at)
     VALUES ($1, 'user', $2, $3, now() - ($4 || ' hours')::interval)`,
    [id, A, content, String(ageHours)]
  );
  return id;
}

describe.skipIf(!url)('searchChatHistory gegen Postgres', () => {
  const dbName = `chatsearch_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  let reversed: string;
  let split: string;
  let exact: string;

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      A,
      `${A}@example.invalid`,
    ]);
    await thread('Anderes', 'Nur ein Radweg', 1);
    reversed = await thread(null, 'Antrag zum Radweg', 2);
    split = await thread('Radweg', 'Hier ist der Antrag', 3);
    exact = await thread(null, 'Unser Radweg Antrag', 500);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  const ids = async (query: string, options: object) =>
    (await searchChatHistory(A, query, { ownedOnly: true, ...options })).map((r) => r.threadId);

  it('finds all words in any order, across title and message, exact phrase first', async () => {
    expect(await ids('Radweg Antrag', { matchAllWords: true })).toEqual([exact, reversed, split]);
  });

  it('ranks the older exact phrase before the limit applies', async () => {
    expect(await ids('Radweg Antrag', { matchAllWords: true, limit: 1 })).toEqual([exact]);
  });

  it('lists every thread once, however many messages match', async () => {
    const long = await thread('Solardach Kita', 'Start', 900);
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, user_id, content, created_at)
       SELECT $1, 'user', $2, 'Nachricht ' || n, now() - interval '30 days' - (n || ' hours')::interval
       FROM generate_series(1, 40) n`,
      [long, A]
    );
    const other = await thread(null, 'Kita bekommt Solardach', 1);
    expect(await ids('Solardach Kita', { matchAllWords: true, limit: 5 })).toEqual([long, other]);
  });

  it('keeps matching the phrase only for recall', async () => {
    expect(await ids('Radweg Antrag', {})).toEqual([exact]);
  });

  it('shows the word that was found in the snippet', async () => {
    const filler = 'Lorem ipsum dolor sit amet. '.repeat(40);
    await thread('Lang', `${filler}Hier steht Solardach, dann Förderung.`, 1);
    const [hit] = await searchChatHistory(A, 'Förderung Solardach', {
      ownedOnly: true,
      matchAllWords: true,
    });
    expect(hit?.snippet).toContain('Förderung');
  });
});
