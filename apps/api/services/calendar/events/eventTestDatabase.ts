/**
 * A database of its own for the `*.db.vitest.ts` of the appointments, with the
 * two database services pointed at it. Import it before the code under test.
 */
import { randomUUID } from 'node:crypto';

import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { expect, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

let pool: pg.Pool;
const query = async <T>(text: string, params?: unknown[]): Promise<T[]> =>
  (await pool.query(text, params)).rows as T[];

/** What the code under test asked, and what to do between two of its statements. */
const asked: Array<{ text: string; params: unknown[] }> = [];
let hook: { match: RegExp; run: () => Promise<unknown> } | null = null;
let rollbacks = 0;

async function serverQuery<T>(text: string, params: unknown[] = []): Promise<T[]> {
  if (hook?.match.exec(text)) {
    const { run } = hook;
    hook = null;
    await run();
  }
  asked.push({ text, params });
  return query<T>(text, params);
}

async function transaction<T>(run: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    rollbacks += 1;
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const database = {
  query: serverQuery,
  queryOne: async (text: string, params?: unknown[]) =>
    (await serverQuery(text, params))[0] ?? null,
  ensureInitialized: async () => {},
  transaction,
};

vi.mock('../../../database/services/PostgresService.js', async (original) => ({
  ...(await original<object>()),
  getPostgresInstance: () => database,
}));
vi.mock('../../../database/services/DrizzleService.js', async (original) => ({
  ...(await original<object>()),
  getDrizzleInstance: () => drizzle(pool),
}));

export function eventTestDatabase(prefix: string) {
  const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
  const name = `${prefix}_${randomUUID().replace(/-/g, '')}`;
  let admin: pg.Pool | null = null;
  return {
    url,
    query,
    asked,
    rollbacks: () => rollbacks,
    /** Runs `run` once, right before the next statement of the server matching `match`. */
    before(match: RegExp, run: () => Promise<unknown>): void {
      hook = { match, run };
    },
    async setUp(users: string[]): Promise<void> {
      if (!url) return;
      admin = new pg.Pool({ connectionString: url });
      await admin.query(`CREATE DATABASE ${name}`);
      const target = new URL(url);
      target.pathname = `/${name}`;
      pool = new pg.Pool({ connectionString: target.toString() });
      expect(await runMigrations(pool)).toBe(true);
      for (const id of users) {
        await query(`INSERT INTO profiles (id, display_name, email) VALUES ($1, 'Person', $2)`, [
          id,
          `${id}@example.org`,
        ]);
      }
    },
    async tearDown(): Promise<void> {
      if (!admin) return;
      await pool.end();
      await admin.query(`DROP DATABASE IF EXISTS ${name}`);
      await admin.end();
    },
  };
}

export const join = (
  db: ReturnType<typeof eventTestDatabase>,
  user: string,
  group: string,
  role = 'member'
) =>
  db.query(
    `INSERT INTO group_memberships (group_id, user_id, role, is_active) VALUES ($1, $2, $3, TRUE)
     ON CONFLICT (group_id, user_id) DO UPDATE SET role = EXCLUDED.role, is_active = TRUE`,
    [group, user, role]
  );
