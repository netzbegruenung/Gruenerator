/**
 * Vorabzugang gegen ein echtes PostgreSQL: Freigeschaltetes übersteht jede neue
 * Auswahl, und genau der Schritt von der Anfrage zur Freischaltung schreibt der
 * Person.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests") und legt sich
 * wie `supportService.db.vitest.ts` eine eigene Datenbank an.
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
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const createNotification = vi.hoisted(() => vi.fn(async (_p: Record<string, unknown>) => null));
vi.mock('../notifications/NotificationService.js', () => ({ createNotification }));

const person = randomUUID();
const admin = randomUUID();
vi.mock('../../utils/adminAuthz.js', () => ({
  isInstanceAdmin: async (id: string) => id === admin,
}));

const {
  hasEarlyAccess,
  listAllEarlyAccess,
  listOwnEarlyAccess,
  replaceEarlyAccessRequests,
  setEarlyAccessGranted,
} = await import('./earlyAccess.js');

const byFeature = (a: { feature: string }, b: { feature: string }) =>
  a.feature.localeCompare(b.feature);

describe.skipIf(!url)('Vorabzugang (earlyAccess)', () => {
  const dbName = `early_access_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const dbUrl = new URL(url as string);
    dbUrl.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: dbUrl.toString() });
    await runMigrations(pool);
    await pool.query(
      `INSERT INTO profiles (id, email, display_name) VALUES ($1, 'eva@example.org', 'Eva'), ($2, 'ada@example.org', 'Ada')`,
      [person, admin]
    );
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await adminPool.end();
  });

  beforeEach(async () => {
    createNotification.mockClear();
    await pool.query('DELETE FROM early_access_requests');
  });

  it('ersetzt die Auswahl, lässt Freigeschaltetes aber stehen', async () => {
    await replaceEarlyAccessRequests(person, ['terminumfragen', 'meetings']);
    await setEarlyAccessGranted(person, 'terminumfragen', true, admin);
    const changed = await replaceEarlyAccessRequests(person, ['studio-ki-schnitt']);
    expect(changed.sort(byFeature)).toEqual([
      { feature: 'studio-ki-schnitt', status: 'requested' },
      { feature: 'terminumfragen', status: 'granted' },
    ]);
    expect(await replaceEarlyAccessRequests(person, [])).toEqual([
      { feature: 'terminumfragen', status: 'granted' },
    ]);
  });

  it('schreibt der Person beim Freischalten genau einmal', async () => {
    await replaceEarlyAccessRequests(person, ['terminumfragen']);
    expect(await setEarlyAccessGranted(person, 'terminumfragen', true, admin)).toBe(true);
    expect(await setEarlyAccessGranted(person, 'terminumfragen', true, admin)).toBe(true);
    expect(createNotification).toHaveBeenCalledOnce();
    expect(createNotification.mock.calls[0][0]).toMatchObject({
      userId: person,
      type: 'early_access_granted',
      actionUrl: '/meetings/termine',
    });
  });

  it('gibt Zugang nur für das Freigeschaltete, Admins immer', async () => {
    await replaceEarlyAccessRequests(person, ['terminumfragen', 'meetings']);
    expect(await hasEarlyAccess(person, 'terminumfragen')).toBe(false);
    await setEarlyAccessGranted(person, 'terminumfragen', true, admin);
    expect(await hasEarlyAccess(person, 'terminumfragen')).toBe(true);
    expect(await hasEarlyAccess(person, 'meetings')).toBe(false);
    expect(await hasEarlyAccess(admin, 'meetings')).toBe(true);
    await setEarlyAccessGranted(person, 'terminumfragen', false, admin);
    expect(await hasEarlyAccess(person, 'terminumfragen')).toBe(false);
  });

  it('kennt ohne Anfrage nichts zum Freischalten und listet Offenes zuerst', async () => {
    expect(await setEarlyAccessGranted(person, 'meetings', true, admin)).toBe(false);
    expect(createNotification).not.toHaveBeenCalled();
    await replaceEarlyAccessRequests(person, ['terminumfragen', 'meetings']);
    await setEarlyAccessGranted(person, 'terminumfragen', true, admin);
    const all = await listAllEarlyAccess();
    expect(all.map(({ feature, status }) => [feature, status])).toEqual([
      ['meetings', 'requested'],
      ['terminumfragen', 'granted'],
    ]);
    expect(all[0]).toMatchObject({ userId: person, name: 'Eva', email: 'eva@example.org' });
    expect(await listOwnEarlyAccess(admin)).toEqual([]);
  });
});
