/**
 * One price per upload against a real PostgreSQL: it goes back once, and only
 * when no reel of the upload is left.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job "Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  ensureInitialized: async () => {},
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
  async transaction<T>(callback: (client: pg.PoolClient) => Promise<T>): Promise<T> {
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
  transactionQuery: async (client: pg.PoolClient, text: string, params?: unknown[]) =>
    (await client.query(text, params)).rows,
  transactionQueryOne: async (client: pg.PoolClient, text: string, params?: unknown[]) =>
    (await client.query(text, params)).rows[0] ?? null,
};

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => adapter,
}));

const { failReel, isRetryPaid } = await import('../uploadPrice.js');
const { cancelVideoAiProject, requeueVideoAiProject } = await import('../projectRepository.js');

describe.skipIf(!url)('uploadPrice gegen Postgres', () => {
  const dbName = `price_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  const userId = randomUUID();
  const PRICE = [{ units: 100, day: '2026-12-26' }];

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [userId, 'Ada']);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  beforeEach(() => pool.query('DELETE FROM video_ai_projects'));

  async function reel(status: string, paidBy: string | null = null, units = paidBy ? 0 : 100) {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO video_ai_projects
         (user_id, slug_suffix, title, brief, inputs, status, tree_units, tree_day, themes)
       VALUES ($1, $2, 'x', '{}', '[]', $3, $4, $5, $6) RETURNING id`,
      [
        userId,
        randomUUID().slice(0, 6),
        status,
        units,
        units > 0 ? '2026-12-26' : null,
        JSON.stringify({ list: [], chosen: ['t1'], ...(paidBy ? { paidBy } : {}) }),
      ]
    );
    return rows[0].id;
  }
  const requeue = (id: string, units: number | null) =>
    requeueVideoAiProject({
      id,
      userId,
      treeUnits: units,
      treeDay: units ? '2026-12-27' : null,
      staleClaimMs: 1,
    });

  it('gives a single reel its price back, once', async () => {
    const id = await reel('cutting');
    expect(await failReel(id, 'x')).toEqual(PRICE);
    expect(await failReel(id, 'x')).toBeNull();
    expect(await isRetryPaid(id)).toBe(false);
  });

  it.each(['cutting', 'ready'])('keeps the price while the other reel is %s', async (status) => {
    const first = await reel('cutting');
    const second = await reel(status, first);
    expect(await failReel(first, 'x')).toEqual([]);
    expect(await isRetryPaid(first)).toBe(true);

    if (status === 'ready') {
      // The free retry keeps the price, and stopping it early gives nothing back either.
      expect(await requeue(first, null)).not.toBeNull();
      expect(await cancelVideoAiProject(first, userId)).toEqual([]);
      expect(await isRetryPaid(first)).toBe(true);
    } else {
      expect(await failReel(second, 'x')).toEqual(PRICE);
    }
  });

  it('charges the first retry after a full refund, the next one is free', async () => {
    const first = await reel('cutting');
    const second = await reel('cutting', first);
    await failReel(first, 'x');
    await failReel(second, 'x');
    expect(await isRetryPaid(first)).toBe(false);
    expect(await isRetryPaid(second)).toBe(false);

    await requeue(second, 100);
    expect(await isRetryPaid(first)).toBe(true);
    expect(await cancelVideoAiProject(second, userId)).toEqual([{ units: 100, day: '2026-12-27' }]);
    expect(await isRetryPaid(first)).toBe(false);
  });

  it('finds the price on a failed reel when the last waiting one is cancelled', async () => {
    const first = await reel('cutting');
    const second = await reel('queued', first);
    expect(await failReel(first, 'x')).toEqual([]);
    expect(await cancelVideoAiProject(second, userId)).toEqual(PRICE);
    expect(await isRetryPaid(first)).toBe(false);
  });

  it('gives nothing back for a running reel, a second cancel or a stranger', async () => {
    const waiting = await reel('queued');
    expect(await cancelVideoAiProject(waiting, randomUUID())).toBeNull();
    const running = await reel('cutting');
    await pool.query('UPDATE video_ai_projects SET claim_at = now() WHERE id = $1', [running]);
    expect(await cancelVideoAiProject(running, userId)).toEqual([]);
    // The claim stays: it tells a retry that a step is still running.
    const { rows } = await pool.query(
      'SELECT status, claim_at FROM video_ai_projects WHERE id = $1',
      [running]
    );
    expect(rows[0]).toMatchObject({ status: 'cancelled', claim_at: expect.any(Date) });
    expect(await cancelVideoAiProject(running, userId)).toBeNull();
  });

  it('gives the price back exactly once when all reels fail at the same moment', async () => {
    for (let round = 0; round < 10; round++) {
      const first = await reel('cutting');
      const ids = [first, await reel('cutting', first), await reel('cutting', first)];
      const refunds = await Promise.all(ids.map((id) => failReel(id, 'x')));
      expect(refunds.flat()).toEqual(PRICE);
    }
  });

  it('finds the price on a trashed reel and leaves other uploads alone', async () => {
    const first = await reel('cutting');
    const second = await reel('cutting', first);
    const stranger = await reel('ready');
    await failReel(first, 'x');
    await pool.query('UPDATE video_ai_projects SET deleted_at = now() WHERE id = $1', [first]);
    expect(await failReel(second, 'x')).toEqual(PRICE);
    const { rows } = await pool.query('SELECT tree_units FROM video_ai_projects WHERE id = $1', [
      stranger,
    ]);
    expect(rows).toEqual([{ tree_units: 100 }]);
  });
});
