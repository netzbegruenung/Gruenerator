/**
 * Post texts and cover of a render against a real PostgreSQL: the person's
 * wording wins, and the next video of the project starts with it.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job "Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../../database/services/PostgresService/migrations.js';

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

vi.mock('../../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => adapter,
}));

const { queueVideoAiRender } = await import('../../projectRepository.js');
const { updateRender } = await import('../renderSettings.js');

describe.skipIf(!url)('renderSettings gegen Postgres', () => {
  const dbName = `render_settings_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  const userId = randomUUID();
  const projectId = randomUUID();
  const version = (n: number) => ({
    version: n,
    edl: { segments: [{ unitId: 'c1.s1' }, { unitId: 'c1.s2' }] },
  });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [userId, 'Ada']);
    await pool.query(
      `INSERT INTO video_ai_projects (id, user_id, slug_suffix, title, status, brief, inputs, versions, current_version)
       VALUES ($1, $2, 'abc123', 'Radweg', 'ready', '{}', '[]', $3, 2)`,
      [projectId, userId, JSON.stringify([version(1), version(2)])]
    );
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('keeps the wording and the cover over a new video, and refuses a foreign sentence', async () => {
    const first = await queueVideoAiRender(projectId, userId, 1);
    if (!first.ok) throw new Error(first.error);
    expect(first.render).toMatchObject({ progress: 0, postTexts: null, coverUnitId: null });
    await pool.query('UPDATE video_ai_renders SET post_texts = $2 WHERE id = $1', [
      first.render.id,
      JSON.stringify({ instagram: 'KI', tiktok: 'KI' }),
    ]);

    const edit = (body: Parameters<typeof updateRender>[3], by = userId) =>
      updateRender(projectId, first.render.id, by, body);
    await edit({ postTexts: { instagram: 'Meins' } });
    expect(await edit({ coverUnitId: 'c1.s2' })).toMatchObject({
      ok: true,
      render: { postTexts: { instagram: 'Meins', tiktok: 'KI' }, coverUnitId: 'c1.s2' },
    });
    expect(await edit({ coverUnitId: 'c9.s9' })).toMatchObject({ ok: false, status: 409 });
    expect(await edit({ coverUnitId: 'c1.s1' }, randomUUID())).toMatchObject({
      ok: false,
      status: 404,
    });

    const next = await queueVideoAiRender(projectId, userId, 2);
    expect(next).toMatchObject({
      ok: true,
      render: { version: 2, postTexts: { instagram: 'Meins' }, coverUnitId: 'c1.s2' },
    });
    // The second click gets the running one.
    const again = await queueVideoAiRender(projectId, userId, 2);
    expect(again.ok && next.ok && again.render.id === next.render.id).toBe(true);
  });
});
