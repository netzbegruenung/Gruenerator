/**
 * Die Markierung am Chat gegen ein echtes PostgreSQL.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

vi.mock(
  '../../../database/services/PostgresService/PostgresService.js',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getPostgresInstance: () => ({
      query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
        (await pool.query<Record<string, unknown>>(text, params)).rows,
    }),
  })
);

const { markIfFromPrivateThreads, markPrivateTurn, threadHoldsPrivateContent } =
  await import('./privateTurn.js');

const USER = randomUUID();

async function thread(): Promise<string> {
  const id = randomUUID();
  await pool.query(`INSERT INTO chat_threads (id, user_id) VALUES ($1, $2)`, [id, USER]);
  return id;
}

const state = () => ({}) as ChatGraphState;

describe.skipIf(!url)('private chat mark', () => {
  const dbName = `private_turn_${randomUUID().replace(/-/g, '')}`;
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
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('marks state and chat, and stays without the answer that read', async () => {
    const id = await thread();
    await expect(threadHoldsPrivateContent(id)).resolves.toBe(false);
    const turn = state();
    await markPrivateTurn({ state: turn, threadId: id });
    expect(turn.privateContent).toBe(true);
    await expect(threadHoldsPrivateContent(id)).resolves.toBe(true);
  });

  it('marks the state at once and throws when the chat cannot be written', async () => {
    const turn = state();
    const write = markPrivateTurn({ state: turn, threadId: 'no-uuid' });
    expect(turn.privateContent).toBe(true);
    await expect(write).rejects.toThrow();
  });

  it('marks the running chat only when a source chat is marked', async () => {
    const [current, plain, secret] = await Promise.all([thread(), thread(), thread()]);
    await markPrivateTurn({ state: state(), threadId: secret });
    const turn = state();
    await markIfFromPrivateThreads({ state: turn, threadId: current }, [plain]);
    expect(turn.privateContent).toBeUndefined();
    await markIfFromPrivateThreads({ state: turn, threadId: current }, [plain, secret]);
    expect(turn.privateContent).toBe(true);
    await expect(threadHoldsPrivateContent(current)).resolves.toBe(true);
  });
});
