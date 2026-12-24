/**
 * The storage limit against a real PostgreSQL.
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

let pool: pg.Pool;
const url = process.env.MIGRATIONS_TEST_DATABASE_URL;

const adapter = {
  ensureInitialized: async () => {},
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
};

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => adapter,
}));

// Hoisted: the imports above already load and parse the environment.
vi.hoisted(() => {
  process.env.STORAGE_LIMIT_MB = '1';
});
const { assertStorageAvailable, StorageQuotaError } = await import('./storageQuota.js');

const USER = randomUUID();
const HALF_MB = 512 * 1024;

describe.skipIf(!url)('assertStorageAvailable gegen Postgres', () => {
  const dbName = `storagequota_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      USER,
      `${USER}@example.invalid`,
    ]);
    await pool.query(
      `INSERT INTO documents (user_id, title, file_size, deleted_at) VALUES ($1, 'a', $2, now())`,
      [USER, HALF_MB]
    );
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    // No WITH (FORCE): it kills clients that are still closing, see sitesRoutes.db.vitest.ts.
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('counts trashed documents and rejects the upload over the limit', async () => {
    await expect(assertStorageAvailable(USER, HALF_MB)).resolves.toBeUndefined();
    await expect(assertStorageAvailable(USER, HALF_MB + 1)).rejects.toThrow(StorageQuotaError);
  });
});
