/**
 * Vorabzugang gegen ein echtes PostgreSQL: Freigeschaltetes übersteht jede neue
 * Auswahl, genau der Schritt von der Anfrage zur Freischaltung schreibt der
 * Person, und die Stufe einer Funktion gilt je Land.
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
const austrian = randomUUID();
const admin = randomUUID();

const {
  hasEarlyAccess,
  whoHasEarlyAccess,
  getOwnEarlyAccess,
  listAllEarlyAccess,
  listFeatureStages,
  replaceEarlyAccessRequests,
  setEarlyAccessGranted,
  setFeatureStage,
} = await import('./earlyAccess.js');

const byFeature = (a: { feature: string }, b: { feature: string }) =>
  a.feature.localeCompare(b.feature);

const ownEntries = async (id: string) => (await getOwnEarlyAccess(id)).entries;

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
      `INSERT INTO profiles (id, email, display_name, is_admin, locale)
       VALUES ($1, 'eva@example.org', 'Eva', FALSE, NULL),
              ($2, 'ada@example.org', 'Ada', TRUE, 'de-DE'),
              ($3, 'mia@example.org', 'Mia', FALSE, 'de-AT')`,
      [person, admin, austrian]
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
    await pool.query('DELETE FROM early_access_stages');
    await pool.query('UPDATE profiles SET sites_unlocked = NULL');
  });

  it('ersetzt die Auswahl, lässt Freigeschaltetes aber stehen', async () => {
    await replaceEarlyAccessRequests(person, ['kalender', 'meetings']);
    await setEarlyAccessGranted(person, 'kalender', true, admin);
    const changed = await replaceEarlyAccessRequests(person, ['studio-ki-schnitt']);
    expect(changed.entries.sort(byFeature)).toEqual([
      { feature: 'kalender', status: 'granted' },
      { feature: 'studio-ki-schnitt', status: 'requested' },
    ]);
    expect((await replaceEarlyAccessRequests(person, [])).entries).toEqual([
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
    expect(await ownEntries(person)).toEqual([{ feature: 'sites', status: 'granted' }]);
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
  });

  it('gilt ohne Eintrag wie bisher: vier in Next, der Rest nur für Admins', async () => {
    const stages = Object.fromEntries(
      (await listFeatureStages()).map(({ feature, stages }) => [feature, stages['de-AT']])
    );
    expect(stages).toEqual({
      'studio-ki-schnitt': 'next',
      sites: 'next',
      meetings: 'next',
      kalender: 'next',
      parteitage: 'admins',
      terminumfragen: 'admins',
      'mail-eingang': 'admins',
    });
    expect(await getOwnEarlyAccess(person)).toEqual({
      entries: [],
      offered: ['studio-ki-schnitt', 'sites', 'meetings', 'kalender'],
    });
    expect(await hasEarlyAccess(person, 'terminumfragen')).toBe(false);
    expect((await ownEntries(admin)).map(({ feature }) => feature)).toContain('parteitage');
  });

  it('öffnet für ein Land, ohne Angabe zählt ein Konto zu Deutschland', async () => {
    await setFeatureStage('kalender', 'de-DE', 'all', admin);
    expect(await hasEarlyAccess(person, 'kalender')).toBe(true);
    expect(await hasEarlyAccess(austrian, 'kalender')).toBe(false);
    expect((await getOwnEarlyAccess(person)).offered).not.toContain('kalender');
    expect((await getOwnEarlyAccess(austrian)).offered).toContain('kalender');
    expect((await listFeatureStages()).find(({ feature }) => feature === 'kalender')).toEqual({
      feature: 'kalender',
      stages: { 'de-DE': 'all', 'de-AT': 'next' },
    });
  });

  it('schreibt beim Öffnen den Wartenden des Landes, und nur einmal', async () => {
    await replaceEarlyAccessRequests(person, ['kalender', 'meetings']);
    await replaceEarlyAccessRequests(austrian, ['kalender']);
    expect(await setFeatureStage('kalender', 'de-AT', 'all', admin)).toBe(1);
    expect(await setFeatureStage('kalender', 'de-AT', 'all', admin)).toBe(0);
    expect(createNotification).toHaveBeenCalledOnce();
    expect(createNotification.mock.calls[0][0]).toMatchObject({ userId: austrian });
    expect(await ownEntries(person)).toHaveLength(2);
    expect(await hasEarlyAccess(person, 'kalender')).toBe(false);
  });

  it('lässt Freischaltungen ruhen, solange nur Admins hineindürfen', async () => {
    await replaceEarlyAccessRequests(person, ['kalender', 'meetings']);
    await setEarlyAccessGranted(person, 'kalender', true, admin);
    await setFeatureStage('kalender', 'de-DE', 'admins', admin);
    await setFeatureStage('meetings', 'de-DE', 'admins', admin);
    expect(await hasEarlyAccess(person, 'kalender')).toBe(false);
    expect(await hasEarlyAccess(admin, 'kalender')).toBe(true);
    // Was nicht angeboten wird, lässt sich weder anfragen noch versehentlich löschen.
    await replaceEarlyAccessRequests(person, ['sites', 'parteitage']);
    expect(await ownEntries(person)).toEqual([{ feature: 'sites', status: 'requested' }]);
    await setFeatureStage('kalender', 'de-DE', 'next', admin);
    await setFeatureStage('meetings', 'de-DE', 'next', admin);
    expect((await ownEntries(person)).sort(byFeature)).toEqual([
      { feature: 'kalender', status: 'granted' },
      { feature: 'meetings', status: 'requested' },
      { feature: 'sites', status: 'requested' },
    ]);
  });

  it('meldet eine Freischaltung nicht, solange sie ruht', async () => {
    await replaceEarlyAccessRequests(person, ['kalender']);
    await setFeatureStage('kalender', 'de-DE', 'admins', admin);
    expect(await setEarlyAccessGranted(person, 'kalender', true, admin)).toBe(true);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('schließt offene Websites nur bei denen, die den Zugang verlieren', async () => {
    await replaceEarlyAccessRequests(person, ['sites']);
    await setFeatureStage('sites', 'de-DE', 'all', admin);
    await setFeatureStage('sites', 'de-AT', 'all', admin);
    for (const owner of [person, austrian, admin]) {
      await pool.query(
        `INSERT INTO user_sites (user_id, subdomain, site_title) VALUES ($1, $2, 'Seite')`,
        [owner, `s-${owner.slice(0, 8)}`]
      );
    }
    await setFeatureStage('sites', 'de-AT', 'next', admin);
    expect(closeSiteRoomsOf.mock.calls).toEqual([[austrian]]);
    // Wer beim Öffnen wartete, ist freigeschaltet und bleibt es in „Next“.
    await setFeatureStage('sites', 'de-DE', 'next', admin);
    expect(await hasEarlyAccess(person, 'sites')).toBe(true);
  });
});
