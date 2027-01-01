/**
 * Wann Groala schreibt, gegen ein echtes PostgreSQL: beim ersten Besuch des
 * Tages, im Takt vorab nur für Personen mit Mail oder Push auf einem
 * angemeldeten Gerät, und die Wiederholungen. Was im Briefing steht, ist hier
 * ein fester Text.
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
vi.mock('../chat/threadRunLock.js', () => ({
  acquireThreadRun: vi.fn(async () => ({ release: async () => {} })),
}));
vi.mock('../notifications/NotificationService.js', () => ({
  createNotification: vi.fn(async () => {}),
}));
vi.mock('./friendMail.js', () => ({ mailFriendMessage: vi.fn(async () => {}) }));
const detectPostedSuggestions = vi.fn(async () => 0);
vi.mock('./postedDetection.js', () => ({ detectPostedSuggestions }));

const compose = vi.fn();
vi.mock('./friendRuntimes.js', () => ({
  FRIEND_RUNTIMES: {
    social: { compose, rhythm: 'occasion' },
    assistenz: { compose, rhythm: 'daily' },
  },
}));

const posted = async ({ thread }: { thread: { threadId: string } }) => {
  const last = await pool.query<{ id: string }>(
    `SELECT id::text AS id FROM chat_messages WHERE thread_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [thread.threadId]
  );
  return {
    outcome: 'posted',
    reason: '1 Aufgabe',
    content: 'Guten Morgen',
    refs: [],
    seen: [],
    expectedLast: last.rows[0]?.id ?? null,
    traits: {},
    notice: { type: 'daily_briefing', title: 't', body: 'b', push: true, mail: null },
  };
};

const { FRIEND_ACCESS } = await import('./friendAccess.js');
const { visitFriends } = await import('./friendVisit.js');
const { dueDailyRuns, runFriendTick } = await import('./friendWorker.js');
const { claim, deferRun } = await import('./friendLedger.js');
const { runFriendProactive } = await import('./proactiveRun.js');
const { updateFriendPrefs } = await import('./friendPrefs.js');
const { ensureFriendThread, findFriendThread } = await import('./friendThread.js');

const USER = randomUUID();
// Donnerstag; Berlin ist im Januar UTC+1.
const DAY = '2027-01-07';
const berlin = (time: string, day = DAY) => new Date(`${day}T${time}:00+01:00`);

const due = async (time = '07:00', day = DAY): Promise<boolean> =>
  (await dueDailyRuns('assistenz', berlin(time, day), 200)).includes(USER);
const visit = (time = '07:00', day = DAY) => visitFriends({ id: USER }, berlin(time, day));
const runs = async () =>
  (
    await pool.query<{ outcome: string }>(`SELECT outcome FROM friend_runs WHERE user_id = $1`, [
      USER,
    ])
  ).rows.map((r) => r.outcome);

/** Eingeschaltet und mit Mail: das Grundmuster, das vorausgerechnet wird. */
const on = (over: Parameters<typeof updateFriendPrefs<'assistenz'>>[2] = {}) =>
  updateFriendPrefs(USER, 'assistenz', { proactive: true, email: true, ...over });

async function device(expiresIn: string | null): Promise<void> {
  let session: string | null = null;
  if (expiresIn) {
    session = randomUUID();
    await pool.query(
      `INSERT INTO ba_sessions (id, token, user_id, expires_at)
       VALUES ($1, $1, $2, NOW() + $3::interval)`,
      [session, USER, expiresIn]
    );
  }
  await pool.query(
    `INSERT INTO push_devices (user_id, session_id, platform, token, key, consented_at, consent_version)
     VALUES ($1, $2, 'android', $3, $4, NOW(), '1')`,
    [USER, session, randomUUID(), Buffer.alloc(32)]
  );
}

const age = (minutes: number, outcome?: 'failed') =>
  pool.query(
    `UPDATE friend_runs SET outcome = COALESCE($2, outcome),
       updated_at = NOW() - ($3 || ' minutes')::interval WHERE user_id = $1`,
    [USER, outcome ?? null, String(minutes)]
  );

/** Der Chat besteht, wurde aber vor 15 Tagen angelegt. */
async function oldThread(): Promise<string> {
  const { threadId } = await ensureFriendThread(USER, 'assistenz');
  await pool.query(
    `UPDATE chat_threads SET created_at = NOW() - INTERVAL '15 days' WHERE id = $1`,
    [threadId]
  );
  return threadId;
}

describe.skipIf(!url)('Besuch und Vorausrechnen gegen Postgres', () => {
  const dbName = `friendvisit_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(
      `INSERT INTO profiles (id, email, ai_consent_at, is_admin) VALUES ($1, $2, NOW(), true)`,
      [USER, `${USER}@example.invalid`]
    );
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    for (const table of [
      'friend_runs',
      'friend_prefs',
      'chat_threads',
      'push_devices',
      'ba_sessions',
    ]) {
      await pool.query(`DELETE FROM ${table} WHERE user_id = $1`, [USER]);
    }
    await pool.query(
      `UPDATE profiles SET is_admin = true, ai_consent_at = NOW(),
         proactive_briefing_enabled = false WHERE id = $1`,
      [USER]
    );
    vi.clearAllMocks();
    compose.mockImplementation(posted);
  });

  it('schreibt beim Besuch um 6:30 trotz Uhrzeit 8, um 8 nichts mehr', async () => {
    await on({ runHour: 8 });
    expect(await due('06:30')).toBe(false);
    expect(await visit('06:30')).toBe('posted');
    expect(await due('08:00')).toBe(false);
    expect(await visit('08:00')).toBe('none');
    expect(compose).toHaveBeenCalledTimes(1);
  });

  it('schreibt um 0:30 nichts und meldet too_early', async () => {
    await on();
    expect(await visit('00:30')).toBe('too_early');
    expect(await runs()).toEqual([]);
    expect(await findFriendThread(USER, 'assistenz')).toBeNull();
    expect(await due('06:59')).toBe(false);
    expect(await due('07:00')).toBe(true);
    expect(await visit('05:00')).toBe('posted');
  });

  it('schreibt samstags bei Montag bis Freitag nichts', async () => {
    await on();
    expect(await visit('09:00', '2027-01-09')).toBe('none');
    expect(await due('09:00', '2027-01-09')).toBe(false);
    expect(await runs()).toEqual([]);

    await on({ weekdays: [6] });
    expect(await due('09:00', '2027-01-09')).toBe(true);
    expect(await visit('09:00', '2027-01-09')).toBe('posted');
  });

  it('meldet none ohne Zugang, auch vor 5 Uhr', async () => {
    await on();
    await pool.query(`UPDATE profiles SET is_admin = false WHERE id = $1`, [USER]);
    const shipped = FRIEND_ACCESS.assistenz;
    FRIEND_ACCESS.assistenz = 'admins';
    try {
      expect(await visit('00:30')).toBe('none');
      expect(await visit('09:00')).toBe('none');
      expect(await due()).toBe(false);
      expect(await runs()).toEqual([]);
    } finally {
      FRIEND_ACCESS.assistenz = shipped;
    }
  });

  it('wirft beim Besuch nicht', async () => {
    await on();
    await expect(visitFriends({ id: 'keine-uuid' }, berlin('09:00'))).resolves.toBe('none');
  });

  it('bleibt ohne Einwilligung still', async () => {
    await on();
    await pool.query(`UPDATE profiles SET ai_consent_at = NULL WHERE id = $1`, [USER]);
    expect(await visit()).toBe('none');
    expect(await due()).toBe(false);
  });

  it('bleibt Opt-in: nur den Chat geöffnet, Schalter nie angefasst', async () => {
    await ensureFriendThread(USER, 'assistenz');
    await device(null);
    expect(await visit()).toBe('none');
    expect(await due()).toBe(false);
    expect(await runs()).toEqual([]);
    expect(await visit('00:30')).toBe('none');
  });

  it('folgt ohne Einstellungszeile dem Schalter im Profil', async () => {
    await pool.query(`UPDATE profiles SET proactive_briefing_enabled = true WHERE id = $1`, [USER]);
    await device(null);
    expect(await due()).toBe(true);
    expect(await visit()).toBe('posted');
  });

  it('geht von Hand auch bei ausgeschaltetem Schalter', async () => {
    await ensureFriendThread(USER, 'assistenz');
    expect(await runFriendProactive(USER, 'assistenz', { now: berlin('09:00') })).toMatchObject({
      outcome: 'posted',
    });
  });

  it('rechnet nur mit Mail oder mit Push samt lebendem Gerät voraus', async () => {
    await on({ email: false });
    expect(await due()).toBe(false);

    await device('-1 hour');
    expect(await due()).toBe(false);

    await device('1 day');
    expect(await due()).toBe(true);
    await on({ email: false, push: false });
    expect(await due()).toBe(false);

    await on({ email: true, push: false });
    expect(await due()).toBe(true);
  });

  it('zählt ein Gerät ohne Sitzung (Dev-Bypass) wie die Zustellung', async () => {
    await on({ email: false });
    await device(null);
    expect(await due()).toBe(true);
  });

  it('rechnet nach 14 Tagen ohne Öffnen und Schreiben nicht mehr voraus', async () => {
    await on();
    const threadId = await oldThread();
    expect(await due()).toBe(false);

    await pool.query(
      `INSERT INTO friend_runs (user_id, friend_id, day, outcome, opened_at)
       VALUES ($1, 'assistenz', '2027-01-01', 'posted', NOW() - INTERVAL '15 days')`,
      [USER]
    );
    expect(await due()).toBe(false);
    await pool.query(`UPDATE friend_runs SET opened_at = NOW() WHERE user_id = $1`, [USER]);
    expect(await due()).toBe(true);
    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);

    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, user_id, content) VALUES ($1, 'user', $2, 'x')`,
      [threadId, USER]
    );
    expect(await due()).toBe(true);
    await pool.query(
      `UPDATE chat_messages SET created_at = NOW() - INTERVAL '15 days' WHERE thread_id = $1`,
      [threadId]
    );
    expect(await due()).toBe(false);
    // Der Besuch schreibt weiter.
    expect(await visit()).toBe('posted');
  });

  it('legt einen gelöschten Chat nicht von selbst neu an', async () => {
    await on();
    expect(await due()).toBe(true);
    await visit('06:00', '2027-01-04');
    await pool.query(`UPDATE chat_threads SET deleted_at = NOW() WHERE user_id = $1`, [USER]);
    expect(await due()).toBe(false);
  });

  it('rechnet nach 19 Uhr niemanden mehr neu voraus', async () => {
    await on();
    expect(await due('19:59')).toBe(true);
    expect(await due('20:00')).toBe(false);
    expect(await visit('20:00')).toBe('posted');
  });

  it('holt einen gescheiterten Besuch im Takt nach, auch ohne Mail und Push', async () => {
    await on({ email: false, push: false, runHour: 14 });
    compose.mockResolvedValueOnce({ outcome: 'failed', reason: 'kaputt' });
    expect(await visit('06:00')).toBe('none');
    expect(await runs()).toEqual(['failed']);

    await age(14);
    expect(await due('06:20')).toBe(false);
    await age(16);
    expect(await due('06:20')).toBe(true);

    await on({ proactive: false });
    expect(await due('06:20')).toBe(false);
  });

  it('holt einen zurückgelegten Lauf nach zehn Minuten nach, auch ohne Mail und Push', async () => {
    await on({ email: false, push: false });
    await claim(USER, 'assistenz', DAY, false);
    await deferRun(USER, 'assistenz', DAY);
    await age(9);
    expect(await due()).toBe(false);
    await age(11);
    expect(await due()).toBe(true);
  });

  it('begrenzt den Stapel', async () => {
    await on();
    expect(await dueDailyRuns('assistenz', berlin('09:00'), 0)).toEqual([]);
  });

  it('schreibt im Takt vor 5 und ab 20 Uhr nichts', async () => {
    await on();
    await claim(USER, 'assistenz', DAY, false);
    await age(16, 'failed');
    expect(await runFriendTick('assistenz', berlin('04:59'))).toBe(0);
    expect(await runFriendTick('assistenz', berlin('20:00'))).toBe(0);
    expect(await runFriendTick('assistenz', berlin('05:00'))).toBe(1);
    expect(await runs()).toEqual(['posted']);
    expect(detectPostedSuggestions).not.toHaveBeenCalled();
  });

  it('lässt Solis Takt von 8 bis 20 Uhr samt Erkennung laufen', async () => {
    await ensureFriendThread(USER, 'social');
    compose.mockResolvedValue({ outcome: 'silent', reason: 'nichts' });
    expect(await runFriendTick('social', berlin('07:59'))).toBe(0);
    expect(await runFriendTick('social', berlin('20:00'))).toBe(0);
    expect(detectPostedSuggestions).not.toHaveBeenCalled();
    expect(await runFriendTick('social', berlin('08:00'))).toBe(1);
    expect(detectPostedSuggestions).toHaveBeenCalledTimes(1);
  });

  it('bricht bei einem gemeinsamen Ausfall nur den Takt ab', async () => {
    const others = Array.from({ length: 20 }, () => randomUUID());
    for (const id of others) {
      await pool.query(
        `INSERT INTO profiles (id, email, ai_consent_at, is_admin, proactive_briefing_enabled)
         VALUES ($1, $2, NOW(), true, true)`,
        [id, `${id}@example.invalid`]
      );
      await updateFriendPrefs(id, 'assistenz', { proactive: true, email: true });
    }
    compose.mockResolvedValue({ outcome: 'failed', reason: 'weg', shared: true });
    await runFriendTick('assistenz', berlin('09:00'));
    // Höchstens die acht, die schon liefen.
    expect(compose.mock.calls.length).toBeLessThanOrEqual(8);
    await pool.query(`DELETE FROM profiles WHERE id = ANY($1::uuid[])`, [others]);
  });
});
