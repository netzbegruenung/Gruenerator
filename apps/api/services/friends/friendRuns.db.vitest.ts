/**
 * Der Ledger `friend_runs` gegen ein echtes PostgreSQL: der Claim, die
 * Wartezeit nach einem Fehlschlag und die Liste des Workers müssen dieselbe
 * Frage gleich beantworten. Ein Lauf, den `claim` übernehmen würde, den der
 * Worker aber nie vorschlägt, bleibt für den Tag liegen.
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

const { claim, MAX_ATTEMPTS } = await import('./proactiveRun.js');
const { dueCandidates } = await import('./friendWorker.js');

const USER = randomUUID();
const DAY = '2026-12-08';

/** Today's row as it would look `minutesAgo` minutes after its last change. */
async function age(
  outcome: 'pending' | 'failed' | 'silent',
  attempts: number,
  minutesAgo: number
): Promise<void> {
  await pool.query(
    `UPDATE friend_runs SET outcome = $2, attempts = $3,
       updated_at = NOW() - ($4 || ' minutes')::interval
     WHERE user_id = $1 AND day = $5`,
    [USER, outcome, attempts, String(minutesAgo), DAY]
  );
}

const isDue = async (): Promise<boolean> =>
  (await dueCandidates(DAY)).some((row) => row.user_id === USER);

describe.skipIf(!url)('friend_runs gegen Postgres', () => {
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(
      `INSERT INTO profiles (id, email, ai_consent_at, is_admin) VALUES ($1, $2, NOW(), true)`,
      [USER, `${USER}@example.invalid`]
    );
    await pool.query(`INSERT INTO chat_threads (user_id, title, friend_id) VALUES ($1, 'S', $2)`, [
      USER,
      'social',
    ]);
  });
  afterAll(async () => {
    await pool?.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM friend_prefs WHERE user_id = $1`, [USER]);
  });

  it('claims the day once', async () => {
    expect(await isDue()).toBe(true);
    expect(await claim(USER, 'social', DAY, false)).toBe(1);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();
    expect(await isDue()).toBe(false);
  });

  it('retries a failed run only after its wait, for claim and worker alike', async () => {
    await claim(USER, 'social', DAY, false);
    await age('failed', 1, 14);
    expect(await isDue()).toBe(false);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();

    await age('failed', 1, 16);
    expect(await isDue()).toBe(true);
    expect(await claim(USER, 'social', DAY, false)).toBe(2);

    // Second failure waits 30 minutes.
    await age('failed', 2, 16);
    expect(await isDue()).toBe(false);
  });

  it('offers a claim that was left pending to the worker again', async () => {
    await claim(USER, 'social', DAY, false);
    await age('pending', 1, 9);
    expect(await isDue()).toBe(false);

    await age('pending', 1, 11);
    expect(await isDue()).toBe(true);
    expect(await claim(USER, 'social', DAY, false)).toBe(2);
  });

  it('stops at the attempt cap, failed or left pending', async () => {
    await claim(USER, 'social', DAY, false);
    await age('failed', MAX_ATTEMPTS, 600);
    expect(await isDue()).toBe(false);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();

    await age('pending', MAX_ATTEMPTS, 600);
    expect(await isDue()).toBe(false);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();
  });

  it('leaves a finished run and a switched-off friend alone', async () => {
    await claim(USER, 'social', DAY, false);
    await age('silent', 1, 600);
    expect(await isDue()).toBe(false);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();

    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);
    await pool.query(
      `INSERT INTO friend_prefs (user_id, friend_id, proactive, paused_reason)
       VALUES ($1, 'social', false, 'failures')`,
      [USER]
    );
    expect(await isDue()).toBe(false);
  });

  it('starts over with force', async () => {
    await claim(USER, 'social', DAY, false);
    await age('silent', 3, 0);
    expect(await claim(USER, 'social', DAY, true)).toBe(1);
  });
});
