/**
 * The row lock of cutHighlight against a real PostgreSQL: two concurrent clicks on
 * the same proposal yield one child and one booking.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job "Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const reserve = vi.fn(async () => {
  // Hold the lock long enough for the second click to arrive while the first is booking.
  await new Promise((r) => setTimeout(r, 100));
  return { ok: true as const, day: '2026-12-09' };
});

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
vi.mock('../defaults.js', async (original) => ({
  ...(await original<typeof import('../defaults.js')>()),
  reserveVideoAiTrees: () => reserve(),
}));
vi.mock('../../trees/index.js', async (original) => ({
  ...(await original<typeof import('../../trees/index.js')>()),
  getTreeBudget: () => ({ release: vi.fn() }),
}));

const { cutHighlight } = await import('../highlights/cutHighlight.js');
const { radwegWords, RADWEG_DURATION } = await import('./fixtures.js');
const { clipUnits } = await import('../projectTypes.js');

describe.skipIf(!url)('cutHighlight gegen Postgres', () => {
  const dbName = `cuthl_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  const userId = randomUUID();

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [userId, 'Ada']);
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('two concurrent clicks give one child and one booking', async () => {
    const clip = {
      clipId: 'c1',
      role: 'footage',
      proxyMediaId: 'p',
      proxyShareToken: 'tok',
      duration: RADWEG_DURATION,
      width: 1080,
      height: 1920,
      words: radwegWords(),
      detectors: { sceneCuts: [], quality: [] },
      cells: [],
    };
    const units = clipUnits(clip as never);
    const highlight = {
      id: 'h1',
      fromUnit: units[1].id,
      toUnit: units[3].id,
      start: units[1].start,
      end: units[3].end,
      titel: 'Der Radweg',
      grund: 'x',
      score: 0.8,
      source: 'ki',
      childProjectId: null,
    };
    const parent = await pool.query<{ id: string }>(
      `INSERT INTO video_ai_projects
         (user_id, slug_suffix, title, brief, inputs, analysis, status, highlights)
       VALUES ($1, 'parent1', 'Lang', $2, $3, $4, 'ready', $5) RETURNING id`,
      [
        userId,
        JSON.stringify({
          mode: 'highlights',
          title: 'Lang',
          format: '9:16',
          style: 'talking-head-ruhig',
        }),
        JSON.stringify([{ id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Lang' }]),
        JSON.stringify({ clips: [clip], assets: [] }),
        JSON.stringify([highlight]),
      ]
    );
    const parentId = parent.rows[0]!.id;

    const [a, b] = await Promise.all([
      cutHighlight(userId, parentId, 'h1'),
      cutHighlight(userId, parentId, 'h1'),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(a).toEqual(b);
    expect(reserve).toHaveBeenCalledTimes(1);
    const children = await pool.query(
      'SELECT id FROM video_ai_projects WHERE parent_project_id = $1',
      [parentId]
    );
    expect(children.rows).toHaveLength(1);
  });
});
