/**
 * Die Markierung am Chat gegen ein echtes PostgreSQL, samt Nachtrag der
 * Migration (er liest JSONB, das Unit-Mocks nicht prüfen).
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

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

const MIGRATION = new URL(
  '../../../database/postgres/migrations/zz_20261229c_chat_private_content.sql',
  import.meta.url
);
const USER = randomUUID();

async function thread(rows: Array<[role: string, toolResults: unknown]> = []): Promise<string> {
  const id = randomUUID();
  await pool.query(`INSERT INTO chat_threads (id, user_id) VALUES ($1, $2)`, [id, USER]);
  for (const [role, toolResults] of rows) {
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, content, tool_results)
       VALUES ($1, $2, 'x', $3::jsonb)`,
      [id, role, JSON.stringify(toolResults)]
    );
  }
  return id;
}

const called = (toolName: string) => ({ toolCalls: [{ toolName }] });
const state = () => ({}) as ChatGraphState;

describe.skipIf(!url)('private chat mark', () => {
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    await runMigrations(pool);
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      USER,
      `${USER}@example.invalid`,
    ]);
  }, 120_000);

  afterAll(async () => {
    await pool.query(`DELETE FROM profiles WHERE id = $1`, [USER]);
    await pool.end();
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

  it('backfills chats that compared the calendar, and only those', async () => {
    const compared = await thread([['assistant', called('terminumfrage_kalender_abgleichen')]]);
    const others = await Promise.all([
      thread([['assistant', called('web_search')]]),
      thread([['user', called('terminumfrage_kalender_abgleichen')]]),
      thread([['assistant', 'terminumfrage_kalender_abgleichen']]),
      thread([['assistant', { toolCalls: 'terminumfrage_kalender_abgleichen' }]]),
    ]);
    const updatedAt = async () =>
      (await pool.query(`SELECT updated_at FROM chat_threads WHERE id = $1`, [compared])).rows[0];
    const before = await updatedAt();
    await pool.query(readFileSync(MIGRATION, 'utf8'));
    await expect(updatedAt()).resolves.toEqual(before);
    await expect(threadHoldsPrivateContent(compared)).resolves.toBe(true);
    for (const id of others) await expect(threadHoldsPrivateContent(id)).resolves.toBe(false);
  });
});
