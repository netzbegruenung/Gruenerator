/**
 * The answer to "which topic?" against a real PostgreSQL: two clicks at once cut
 * each topic once, and the list and the DTO read what was stored.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job "Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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

const { chooseThemes } = await import('../themes/chooseThemes.js');
const { listOwnVideoAiProjects } = await import('../projectRepository.js');

describe.skipIf(!url)('chooseThemes gegen Postgres', () => {
  const dbName = `themes_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  const userId = randomUUID();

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

  it('answers once; the second reel is free and points to the first', async () => {
    const theme = (id: string, title: string) => ({
      id,
      title,
      quote: 'x',
      seconds: 5,
      clipIds: ['c1'],
      matchesBrief: false,
      unitIds: ['c1.s1'],
    });
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO video_ai_projects
         (user_id, slug_suffix, title, brief, inputs, analysis, status, tree_units, tree_day, themes)
       VALUES ($1, 'aaaaaa', 'clip', $2, $3, $4, 'ready', 100, '2026-12-26', $5) RETURNING id`,
      [
        userId,
        JSON.stringify({ title: 'clip', format: '9:16', style: 'talking-head-dynamisch' }),
        JSON.stringify([{ id: 'c1', mediaId: 'm', role: 'footage', title: 'clip.mov' }]),
        JSON.stringify({ clips: [{ clipId: 'c1' }], assets: [] }),
        JSON.stringify({ list: [theme('t1', 'Schulweg'), theme('t2', 'Gruß')], chosen: null }),
      ]
    );
    expect(await listOwnVideoAiProjects(userId)).toMatchObject([
      { needsAnswer: true, seconds: null, stillRef: 'c1' },
    ]);

    const answer = () =>
      chooseThemes(userId, rows[0].id, { themeIds: ['t1', 't2'], together: false });
    const results = await Promise.all([answer(), answer()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 409 });

    const stored = await pool.query(
      `SELECT id, title, status, tree_units, themes FROM video_ai_projects
        WHERE user_id = $1 AND deleted_at IS NULL ORDER BY title DESC`,
      [userId]
    );
    expect(stored.rows).toMatchObject([
      { id: rows[0].id, title: 'Schulweg', status: 'cutting', themes: { chosen: ['t1'] } },
      { title: 'Gruß', status: 'cutting', themes: { chosen: ['t2'], paidBy: rows[0].id } },
    ]);
    expect(Number(stored.rows[1].tree_units ?? 0)).toBe(0);

    await pool.query(
      `UPDATE video_ai_projects SET status = 'ready', current_version = 1, versions = $2 WHERE id = $1`,
      [
        rows[0].id,
        JSON.stringify([{ version: 1, seconds: 31.5, edl: { segments: [{ unitId: 'c1.s4' }] } }]),
      ]
    );
    const list = await listOwnVideoAiProjects(userId);
    expect(list.find((p) => p.id === rows[0].id)).toMatchObject({
      needsAnswer: false,
      seconds: 31.5,
      stillRef: 'c1.s4',
    });
  });
});
