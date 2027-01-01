/**
 * Eigene Posts aus einem Instagram-Export gegen ein echtes PostgreSQL: ein
 * zweiter Import ergänzt statt zu verdoppeln, Kennzahlen werden ersetzt,
 * Löschen räumt beides ab, und gelesen wird nur, was der Person gehört.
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
  transaction: async <T>(callback: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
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
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const {
  deleteSocialImport,
  importSocialPosts,
  readOwnSocialOverview,
  readOwnSocialPosts,
  readSocialImportStatus,
} = await import('./ownSocialPosts.js');

const USER = randomUUID();
const OTHER = randomUUID();

const post = (key: string, publishedAt: string, caption = `Text ${key}`) => ({
  key,
  kind: 'post' as const,
  caption,
  mediaCount: 1,
  publishedAt,
});

describe.skipIf(!url)('user_social_posts gegen Postgres', () => {
  const dbName = `socialimport_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [USER, OTHER]) {
      await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
        id,
        `${id}@example.invalid`,
      ]);
    }
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM user_social_posts`);
    await pool.query(`DELETE FROM user_social_insights`);
  });

  it('adds a second export instead of doubling it, and updates captions', async () => {
    await importSocialPosts(USER, 'instagram', {
      posts: [
        post('post:a.jpg', '2026-03-01T10:00:00.000Z'),
        post('post:b.jpg', '2026-04-01T10:00:00.000Z'),
      ],
    });
    const status = await importSocialPosts(USER, 'instagram', {
      posts: [
        post('post:b.jpg', '2026-04-01T10:00:00.000Z', 'Neu formuliert'),
        post('post:c.jpg', '2026-05-01T10:00:00.000Z'),
      ],
    });
    expect(status).toMatchObject({
      platform: 'instagram',
      posts: 3,
      oldest: '2026-03-01T10:00:00.000Z',
      newest: '2026-05-01T10:00:00.000Z',
    });
    const posts = await readOwnSocialPosts(USER, { since: null, until: null, limit: 10 });
    expect(posts.map((p) => p.caption)).toEqual([
      'Text post:c.jpg',
      'Neu formuliert',
      'Text post:a.jpg',
    ]);
  });

  it('reads a time window, newest first, and only the own posts', async () => {
    await importSocialPosts(USER, 'instagram', {
      posts: [
        post('post:a.jpg', '2026-03-01T10:00:00.000Z'),
        post('post:b.jpg', '2026-04-01T10:00:00.000Z'),
      ],
    });
    await importSocialPosts(OTHER, 'instagram', {
      posts: [post('post:x.jpg', '2026-03-15T10:00:00.000Z')],
    });
    const march = await readOwnSocialPosts(USER, {
      since: '2026-03-01',
      until: '2026-04-01',
      limit: 10,
    });
    expect(march.map((p) => p.publishedAt)).toEqual(['2026-03-01T10:00:00.000Z']);
  });

  it('replaces the insights with each import that carries them', async () => {
    await importSocialPosts(USER, 'instagram', {
      posts: [post('post:a.jpg', '2026-03-01T10:00:00.000Z')],
      insights: [
        { file: 'profiles_reached', entries: [{ label: 'Erreichte Konten', value: '100' }] },
        { file: 'content_interactions', entries: [{ label: 'Interaktionen', value: '7' }] },
      ],
    });
    await importSocialPosts(USER, 'instagram', {
      posts: [],
      insights: [
        { file: 'profiles_reached', entries: [{ label: 'Erreichte Konten', value: '250' }] },
      ],
    });
    // A batch without insights leaves them alone.
    await importSocialPosts(USER, 'instagram', {
      posts: [post('post:b.jpg', '2026-04-01T10:00:00.000Z')],
    });

    const overview = await readOwnSocialOverview(USER);
    expect(overview).toMatchObject({
      total: 2,
      byKind: { post: 2 },
      byMonth: [
        { month: '2026-04', count: 1 },
        { month: '2026-03', count: 1 },
      ],
      insights: [
        { file: 'profiles_reached', entries: [{ label: 'Erreichte Konten', value: '250' }] },
      ],
    });
  });

  it('deletes posts and insights of the person, not of others', async () => {
    await importSocialPosts(USER, 'instagram', {
      posts: [post('post:a.jpg', '2026-03-01T10:00:00.000Z')],
      insights: [{ file: 'profiles_reached', entries: [] }],
    });
    await importSocialPosts(OTHER, 'instagram', {
      posts: [post('post:x.jpg', '2026-03-15T10:00:00.000Z')],
    });
    expect(await deleteSocialImport(USER, 'instagram')).toMatchObject({ posts: 0, oldest: null });
    expect(await readOwnSocialOverview(USER)).toBeNull();
    expect((await readSocialImportStatus(OTHER, 'instagram')).posts).toBe(1);
  });

  it('goes with the account', async () => {
    await importSocialPosts(OTHER, 'instagram', {
      posts: [post('post:x.jpg', '2026-03-15T10:00:00.000Z')],
      insights: [{ file: 'profiles_reached', entries: [] }],
    });
    await pool.query(`DELETE FROM profiles WHERE id = $1`, [OTHER]);
    const left = await pool.query(
      `SELECT (SELECT COUNT(*) FROM user_social_posts WHERE user_id = $1)
            + (SELECT COUNT(*) FROM user_social_insights WHERE user_id = $1) AS n`,
      [OTHER]
    );
    expect(Number(left.rows[0].n)).toBe(0);
  });
});
