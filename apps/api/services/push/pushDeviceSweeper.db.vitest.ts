/**
 * The push device sweep against a real PostgreSQL: a registration whose
 * session has expired is deleted, one with a live session stays (#6820).
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomBytes, randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
      (await pool.query<Record<string, unknown>>(text, params)).rows,
  }),
}));

const { sweepExpiredPushDevices } = await import('./pushDeviceSweeper.js');

const A = randomUUID();

/** A session expiring `hours` from now (negative = already expired) plus its device. */
async function device(hours: number): Promise<string> {
  const sessionId = randomUUID();
  await pool.query(
    `INSERT INTO ba_sessions (id, token, user_id, expires_at)
     VALUES ($1, $1, $2, now() + ($3 || ' hours')::interval)`,
    [sessionId, A, String(hours)]
  );
  const id = randomUUID();
  await pool.query(
    `INSERT INTO push_devices (id, user_id, session_id, platform, token, key, consented_at, consent_version)
     VALUES ($1, $2, $3, 'android', $4, $5, now(), 'test')`,
    [id, A, sessionId, randomUUID(), randomBytes(32)]
  );
  return id;
}

const exists = async (id: string): Promise<boolean> =>
  (await pool.query('SELECT 1 FROM push_devices WHERE id = $1', [id])).rows.length > 0;

describe.skipIf(!url)('pushDeviceSweeper gegen Postgres', () => {
  const dbName = `pushsweep_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      A,
      `${A}@example.invalid`,
    ]);
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('deletes the device of an expired session and keeps the live one', async () => {
    const expired = await device(-1);
    const live = await device(24);
    expect(await sweepExpiredPushDevices()).toBe(1);
    expect(await exists(expired)).toBe(false);
    expect(await exists(live)).toBe(true);
  });
});
