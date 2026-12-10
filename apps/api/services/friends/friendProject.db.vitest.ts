/**
 * Die Verknüpfung Friend ↔ Projekt gegen ein echtes PostgreSQL: welche Projekte
 * zur Wahl stehen, wer verknüpfen darf, und dass nur Admins die Vorgaben des
 * Projekts ändern — samt der Reihenfolge Person vor Projekt im Lauf.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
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
vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin: vi.fn(async () => false) }));

const {
  friendThreadProjectId,
  getFriendProjectDefaults,
  listFriendProjectOptions,
  readFriendProject,
  setFriendProject,
  setFriendProjectDefaults,
} = await import('./friendProject.js');

const ADMIN = randomUUID();
const MEMBER = randomUUID();
const OUTSIDER = randomUUID();
const PROJECT = randomUUID();
const ARCHIVED = randomUUID();
const SYSTEM = randomUUID();

describe.skipIf(!url)('friend ↔ project against Postgres', () => {
  // A database of its own: migrations.db.vitest.ts needs the shared one empty.
  const dbName = `friendproject_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [ADMIN, MEMBER, OUTSIDER]) {
      await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
        id,
        `${id}@example.invalid`,
      ]);
    }
    await pool.query(
      `INSERT INTO groups (id, name, created_by, archived_at, is_system) VALUES
         ($1, 'OV Alfter', $4, NULL, false),
         ($2, 'Altes Projekt', $4, NOW(), false),
         ($3, 'Grünerator', NULL, NULL, true)`,
      [PROJECT, ARCHIVED, SYSTEM, ADMIN]
    );
    for (const group of [PROJECT, ARCHIVED, SYSTEM]) {
      await pool.query(
        `INSERT INTO group_memberships (group_id, user_id, role, is_active)
         VALUES ($1, $2, 'admin', true), ($1, $3, 'member', true)`,
        [group, ADMIN, MEMBER]
      );
    }
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('offers only live, non-archived projects, never the system project', async () => {
    expect(await listFriendProjectOptions(MEMBER)).toEqual([{ id: PROJECT, name: 'OV Alfter' }]);
    expect(await listFriendProjectOptions(OUTSIDER)).toEqual([]);
  });

  it('links a member, refuses outsiders and archived or system projects', async () => {
    expect(await setFriendProject(OUTSIDER, 'social', PROJECT)).toBe('not_member');
    expect(await setFriendProject(MEMBER, 'social', ARCHIVED)).toBe('archived');
    expect(await setFriendProject(MEMBER, 'social', SYSTEM)).toBe('not_member');
    expect(await setFriendProject(MEMBER, 'social', PROJECT)).toBe('ok');
    expect(await friendThreadProjectId(MEMBER, 'social')).toBe(PROJECT);
    expect(await readFriendProject(MEMBER, 'social')).toMatchObject({
      id: PROJECT,
      name: 'OV Alfter',
      canEditDefaults: false,
    });
    expect(await setFriendProject(MEMBER, 'social', null)).toBe('ok');
    expect(await readFriendProject(MEMBER, 'social')).toBeNull();
  });

  it('lets only project admins set the defaults', async () => {
    const values = {
      postsFor: ' OV Alfter ',
      account: 'gruene_alfter',
      landesverband: 'NRW' as const,
    };
    expect(await setFriendProjectDefaults(MEMBER, 'social', PROJECT, values)).toBe('forbidden');
    expect(await setFriendProjectDefaults(OUTSIDER, 'social', PROJECT, values)).toBe('forbidden');
    expect(await setFriendProjectDefaults(ADMIN, 'social', PROJECT, values)).toBe('ok');
    expect(await getFriendProjectDefaults(PROJECT, 'social')).toEqual({
      postsFor: 'OV Alfter',
      account: 'gruene_alfter',
      landesverband: 'NRW',
    });
    await setFriendProject(ADMIN, 'social', PROJECT);
    expect((await readFriendProject(ADMIN, 'social'))?.canEditDefaults).toBe(true);
  });

  it('forgets the link once the person leaves the project', async () => {
    await setFriendProject(MEMBER, 'social', PROJECT);
    await pool.query(
      `UPDATE group_memberships SET is_active = false WHERE group_id = $1 AND user_id = $2`,
      [PROJECT, MEMBER]
    );
    expect(await readFriendProject(MEMBER, 'social')).toBeNull();
  });
});
