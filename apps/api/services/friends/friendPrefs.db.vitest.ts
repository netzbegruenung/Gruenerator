/**
 * Die Einstellungen je Friend gegen ein echtes PostgreSQL: die Übernahme von
 * Solis alten Spalten nach `own`, der Rückfall bei kaputtem JSON und die
 * Prüfungen von `saveFriendSettings`.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { type FriendSettingsBody } from '@gruenerator/contracts';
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
vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin: vi.fn(async () => true) }));

const { getFriendPrefs, updateFriendPrefs, FRIEND_PREF_DEFAULTS } =
  await import('./friendPrefs.js');
const { saveFriendSettings } = await import('./friendSettings.js');

const USER = randomUUID();
const MIGRATION = new URL(
  '../../database/postgres/migrations/zz_20261227a_friend_frame.sql',
  import.meta.url
);

describe.skipIf(!url)('friend_prefs gegen Postgres', () => {
  // A database of its own: migrations.db.vitest.ts needs the shared one empty.
  const dbName = `friendprefs_${randomUUID().replace(/-/g, '')}`;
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
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_prefs WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM chat_threads WHERE user_id = $1`, [USER]);
  });

  it('liest Solis kopierte Einstellungen unverändert', async () => {
    await pool.query(
      `INSERT INTO friend_prefs (user_id, friend_id, sharepic, anniversaries, landesverband,
         platforms, posts_for, account)
       VALUES ($1, 'social', true, false, 'NI', ARRAY['instagram'], 'OV Alfter', '@gruene_x')`,
      [USER]
    );
    await pool.query(await readFile(MIGRATION, 'utf8'));
    expect(await getFriendPrefs(USER, 'social')).toEqual({
      ...FRIEND_PREF_DEFAULTS.social,
      sharepic: true,
      anniversaries: false,
      landesverband: 'NI',
      platforms: ['instagram'],
      postsFor: 'OV Alfter',
      account: '@gruene_x',
    });
  });

  it('fällt bei kaputtem JSON auf die Vorgaben zurück', async () => {
    await pool.query(
      `INSERT INTO friend_prefs (user_id, friend_id, email, own)
       VALUES ($1, 'social', true, '{"platforms": 7, "account": "@gruene_x"}')`,
      [USER]
    );
    expect(await getFriendPrefs(USER, 'social')).toEqual({
      ...FRIEND_PREF_DEFAULTS.social,
      email: true,
    });
  });

  it('füllt fehlende Schlüssel aus den Vorgaben auf', async () => {
    await pool.query(
      `INSERT INTO friend_prefs (user_id, friend_id, own)
       VALUES ($1, 'social', '{"sharepic": true}')`,
      [USER]
    );
    expect(await getFriendPrefs(USER, 'social')).toEqual({
      ...FRIEND_PREF_DEFAULTS.social,
      sharepic: true,
    });
  });

  it('schreibt die Vorgaben des Friends in eine neue Zeile, die alten Spalten bleiben', async () => {
    await updateFriendPrefs(USER, 'social', { account: 'gruene_x' });
    const { rows } = await pool.query(
      `SELECT own, account, weekdays, push FROM friend_prefs WHERE user_id = $1`,
      [USER]
    );
    expect(rows[0]).toEqual({
      own: {
        sharepic: false,
        anniversaries: true,
        landesverband: null,
        platforms: ['instagram', 'facebook'],
        postsFor: null,
        account: 'gruene_x',
      },
      account: null,
      weekdays: [1, 2, 3, 4, 5],
      push: true,
    });
  });

  it('übersteht gleichzeitige Änderungen verschiedener Felder', async () => {
    await Promise.all([
      updateFriendPrefs(USER, 'social', { sharepic: true }),
      updateFriendPrefs(USER, 'social', { account: 'gruene_x' }),
      updateFriendPrefs(USER, 'social', { email: true }),
      updateFriendPrefs(USER, 'social', { runHour: 14 }),
    ]);
    expect(await getFriendPrefs(USER, 'social')).toEqual({
      ...FRIEND_PREF_DEFAULTS.social,
      sharepic: true,
      account: 'gruene_x',
      email: true,
      runHour: 14,
    });
  });

  it('lehnt eine Einstellung ab, die der Friend nicht kennt', async () => {
    for (const body of [{ lagebild: true }, { push: false }, { weekdays: [1] }]) {
      // Bewusst am Typ vorbei: so käme es aus einem Werkzeug-Aufruf.
      expect(
        await saveFriendSettings({ id: USER }, 'social', body as FriendSettingsBody)
      ).toMatchObject({
        ok: false,
        status: 400,
      });
    }
    expect(await getFriendPrefs(USER, 'social')).toEqual(FRIEND_PREF_DEFAULTS.social);
  });

  it('lehnt eine Uhrzeit außerhalb der Grenzen des Friends ab', async () => {
    for (const runHour of [6, 20]) {
      expect(await saveFriendSettings({ id: USER }, 'social', { runHour })).toMatchObject({
        ok: false,
        status: 400,
      });
    }
    expect((await getFriendPrefs(USER, 'social')).runHour).toBeNull();
  });

  it('lehnt ungültige Werte ab und lässt die Zeile, wie sie war', async () => {
    await updateFriendPrefs(USER, 'social', { platforms: ['instagram'] });
    for (const body of [{ platforms: [] }, { tone: 'laut' }, { pausedReason: null }]) {
      expect(
        await saveFriendSettings({ id: USER }, 'social', body as unknown as FriendSettingsBody)
      ).toMatchObject({ ok: false, status: 400 });
    }
    expect((await getFriendPrefs(USER, 'social')).platforms).toEqual(['instagram']);
  });

  const briefingSwitch = (on: boolean) =>
    pool.query(`UPDATE profiles SET proactive_briefing_enabled = $2 WHERE id = $1`, [USER, on]);

  it('nimmt den alten Briefing-Schalter als Vorgabe, solange nichts gespeichert ist', async () => {
    for (const on of [true, false]) {
      await briefingSwitch(on);
      expect(await getFriendPrefs(USER, 'assistenz')).toEqual({
        ...FRIEND_PREF_DEFAULTS.assistenz,
        proactive: on,
      });
    }
    // Eine andere Änderung legt die Zeile an und behält den Wert.
    await briefingSwitch(true);
    expect((await updateFriendPrefs(USER, 'assistenz', { lagebild: false })).proactive).toBe(true);
    // Ab jetzt zählt nur die Zeile.
    await briefingSwitch(false);
    expect((await getFriendPrefs(USER, 'assistenz')).proactive).toBe(true);
    await updateFriendPrefs(USER, 'assistenz', { proactive: false });
    await briefingSwitch(true);
    expect((await getFriendPrefs(USER, 'assistenz')).proactive).toBe(false);
  });

  it('legt die neue Zeile ausgeschaltet an, wenn der Schalter aus ist', async () => {
    await briefingSwitch(false);
    expect((await updateFriendPrefs(USER, 'assistenz', { email: true })).proactive).toBe(false);
  });

  it('speichert Groalas Felder und lehnt Solis und das Projekt ab', async () => {
    expect(
      await saveFriendSettings({ id: USER }, 'assistenz', {
        runHour: 5,
        push: false,
        weekdays: [1, 3],
        recap: false,
      })
    ).toEqual({ ok: true });
    expect(await getFriendPrefs(USER, 'assistenz')).toMatchObject({
      runHour: 5,
      push: false,
      weekdays: [1, 3],
      recap: false,
    });
    for (const body of [{ sharepic: true }, { projectId: null }]) {
      expect(await saveFriendSettings({ id: USER }, 'assistenz', body)).toMatchObject({
        ok: false,
        status: 400,
      });
    }
  });

  it('hat Hinweise an, solange nichts gespeichert ist, und schaltet sie einzeln ab', async () => {
    expect((await getFriendPrefs(USER, 'assistenz')).hints).toBe(true);
    await updateFriendPrefs(USER, 'assistenz', { hints: false });
    expect(await getFriendPrefs(USER, 'assistenz')).toMatchObject({
      hints: false,
      lagebild: true,
    });
  });

  const threadCount = async (friendId: string) =>
    (
      await pool.query(`SELECT 1 FROM chat_threads WHERE user_id = $1 AND friend_id = $2`, [
        USER,
        friendId,
      ])
    ).rows.length;

  it('legt Solis Chat beim Einschalten an, genau einen', async () => {
    await saveFriendSettings({ id: USER }, 'social', { proactive: true });
    await saveFriendSettings({ id: USER }, 'social', { proactive: true });
    expect(await threadCount('social')).toBe(1);
  });

  it('legt ohne Einschalten keinen Chat an, für Groala auch beim Einschalten nicht', async () => {
    await saveFriendSettings({ id: USER }, 'social', { tone: 'knapp' });
    await saveFriendSettings({ id: USER }, 'assistenz', { proactive: true });
    expect(await threadCount('social')).toBe(0);
    expect(await threadCount('assistenz')).toBe(0);
  });

  it('nimmt den Body der ausgelieferten App', async () => {
    expect(await saveFriendSettings({ id: USER }, 'social', { proactive: false })).toEqual({
      ok: true,
    });
    expect(await getFriendPrefs(USER, 'social')).toMatchObject({
      proactive: false,
      pausedReason: 'user',
    });
  });
});
