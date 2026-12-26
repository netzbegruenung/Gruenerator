/**
 * `threadHoldsPrivateContent` gegen ein echtes PostgreSQL: die Abfrage liest
 * JSONB, das Unit-Mocks nicht prüfen.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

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

const { PRIVATE_CONTENT_TOOLS, threadHoldsPrivateContent } = await import('./privateTurn.js');

const USER = randomUUID();

async function thread(rows: Array<[role: string, toolResults: unknown]>): Promise<string> {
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

describe.skipIf(!url)('threadHoldsPrivateContent', () => {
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

  it('is false without a private tool', async () => {
    const id = await thread([
      ['user', null],
      ['assistant', called('web_search')],
      ['assistant', null],
    ]);
    await expect(threadHoldsPrivateContent(id)).resolves.toBe(false);
  });

  it.each(PRIVATE_CONTENT_TOOLS)('is true once an answer called %s', async (toolName) => {
    const id = await thread([
      ['assistant', called(toolName)],
      ['assistant', called('web_search')],
    ]);
    await expect(threadHoldsPrivateContent(id)).resolves.toBe(true);
  });

  it('survives tool_results that are not an object', async () => {
    const id = await thread([
      ['assistant', 'kalender_lesen'],
      ['assistant', [{ toolName: 'kalender_lesen' }]],
      ['assistant', 7],
      ['assistant', { toolCalls: 'kalender_lesen' }],
    ]);
    await expect(threadHoldsPrivateContent(id)).resolves.toBe(false);
  });
});
