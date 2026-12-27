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

const closeSiteRoomsOf = vi.hoisted(() => vi.fn(async (_userId: string) => {}));
vi.mock('../sites/userSiteTrash.js', () => ({ closeSiteRoomsOf }));

const person = randomUUID();
const admin = randomUUID();

const {
  hasEarlyAccess,
  whoHasEarlyAccess,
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
      `INSERT INTO profiles (id, email, display_name, is_admin)
       VALUES ($1, 'eva@example.org', 'Eva', FALSE), ($2, 'ada@example.org', 'Ada', TRUE)`,
      [person, admin]
    );
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  beforeEach(async () => {
    createNotification.mockClear();
    closeSiteRoomsOf.mockClear();
    await pool.query('DELETE FROM early_access_requests');
    await pool.query('UPDATE profiles SET sites_unlocked = NULL');
  });

  it('ersetzt die Auswahl, lässt Freigeschaltetes aber stehen', async () => {
    await replaceEarlyAccessRequests(person, ['kalender', 'meetings']);
    await setEarlyAccessGranted(person, 'kalender', true, admin);
    const changed = await replaceEarlyAccessRequests(person, ['studio-ki-schnitt']);
    expect(changed.sort(byFeature)).toEqual([
      { feature: 'kalender', status: 'granted' },
      { feature: 'studio-ki-schnitt', status: 'requested' },
    ]);
    expect(await replaceEarlyAccessRequests(person, [])).toEqual([
      { feature: 'kalender', status: 'granted' },
    ]);
  });

  it('schreibt der Person beim Freischalten genau einmal', async () => {
    await replaceEarlyAccessRequests(person, ['kalender']);
    expect(await setEarlyAccessGranted(person, 'kalender', true, admin)).toBe(true);
    expect(await setEarlyAccessGranted(person, 'kalender', true, admin)).toBe(true);
    expect(createNotification).toHaveBeenCalledOnce();
    expect(createNotification.mock.calls[0][0]).toMatchObject({
      userId: person,
      type: 'early_access_granted',
      actionUrl: '/meetings/kalender',
    });
  });

  it('gibt Zugang nur für das Freigeschaltete, Admins immer', async () => {
    await replaceEarlyAccessRequests(person, ['kalender', 'meetings']);
    expect(await hasEarlyAccess(person, 'kalender')).toBe(false);
    await setEarlyAccessGranted(person, 'kalender', true, admin);
    expect(await hasEarlyAccess(person, 'kalender')).toBe(true);
    expect(await hasEarlyAccess(person, 'meetings')).toBe(false);
    expect(await hasEarlyAccess(admin, 'meetings')).toBe(true);
    expect(await whoHasEarlyAccess([person, admin], 'kalender')).toEqual(new Set([person, admin]));
    expect(await whoHasEarlyAccess([person, admin], 'meetings')).toEqual(new Set([admin]));
    await setEarlyAccessGranted(person, 'kalender', false, admin);
    expect(await hasEarlyAccess(person, 'kalender')).toBe(false);
  });

  it('schaltet mit Websites auch das Konto dafür frei und nimmt beides zurück', async () => {
    const unlocked = async () =>
      (await pool.query('SELECT sites_unlocked FROM profiles WHERE id = $1', [person])).rows[0]
        .sites_unlocked;
    await replaceEarlyAccessRequests(person, ['kalender', 'sites']);
    await setEarlyAccessGranted(person, 'kalender', true, admin);
    expect(await unlocked()).toBeNull();
    await setEarlyAccessGranted(person, 'sites', true, admin);
    expect(await unlocked()).toBe(true);
    await setEarlyAccessGranted(person, 'kalender', false, admin);
    expect(await unlocked()).toBe(true);
    expect(closeSiteRoomsOf).not.toHaveBeenCalled();
    await setEarlyAccessGranted(person, 'sites', false, admin);
    expect(await unlocked()).toBe(false);
    expect(closeSiteRoomsOf).toHaveBeenCalledExactlyOnceWith(person);
  });

  it('führt die Freischaltung aus der Nutzerliste mit', async () => {
    const { instanceAdminOverviewContractRouter: router } =
      await import('../../routes/admin/instanceAdminOverviewContractRouter.js');
    const setSites = (enabled: boolean) =>
      router.setUserSites({
        req: { user: { id: admin, email: 'ada@example.org' } },
        params: { userId: person },
        body: { enabled },
      } as never);
    expect((await setSites(true)).status).toBe(200);
    expect(await listOwnEarlyAccess(person)).toEqual([{ feature: 'sites', status: 'granted' }]);
    expect((await setSites(false)).status).toBe(200);
    expect(await hasEarlyAccess(person, 'sites')).toBe(false);
  });

  it('kennt ohne Anfrage nichts zum Freischalten und listet Offenes zuerst', async () => {
    expect(await setEarlyAccessGranted(person, 'meetings', true, admin)).toBe(false);
    expect(createNotification).not.toHaveBeenCalled();
    await replaceEarlyAccessRequests(person, ['kalender', 'meetings']);
    await setEarlyAccessGranted(person, 'kalender', true, admin);
    const all = await listAllEarlyAccess();
    expect(all.map(({ feature, status }) => [feature, status])).toEqual([
      ['meetings', 'requested'],
      ['kalender', 'granted'],
    ]);
    expect(all[0]).toMatchObject({ userId: person, name: 'Eva', email: 'eva@example.org' });
    expect(await listOwnEarlyAccess(admin)).toEqual([]);
  });
});
