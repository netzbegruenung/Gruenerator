/**
 * Der Ledger `friend_runs` gegen ein echtes PostgreSQL: der Claim, die
 * Wartezeit nach einem Fehlschlag und die Liste des Workers müssen dieselbe
 * Frage gleich beantworten. Ein Lauf, den `claim` übernehmen würde, den der
 * Worker aber nie vorschlägt, bleibt für den Tag liegen.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import { type SharepicVariant } from '@gruenerator/contracts';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

import type { FriendPost } from './friendRun.types.js';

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

// The thread lease lives in Redis and is not under test here.
vi.mock('../chat/threadRunLock.js', () => ({
  acquireThreadRun: vi.fn(async () => ({ release: async () => {} })),
}));

const { appendMessage } = await import('./proactiveRun.js');
const { claim, MAX_ATTEMPTS } = await import('./friendLedger.js');
const { logFriendSharepic } = await import('./friendSharepicLog.js');
const { FRIEND_ACCESS } = await import('./friendAccess.js');
const { dueOccasionRuns } = await import('./friendWorker.js');
const { getFriendPrefs, updateFriendPrefs, FRIEND_PREF_DEFAULTS } =
  await import('./friendPrefs.js');

const USER = randomUUID();
const DAY = '2026-12-08';
let threadId: string;

const messageCount = async (): Promise<number> =>
  (await pool.query(`SELECT 1 FROM chat_messages WHERE thread_id = $1`, [threadId])).rows.length;

/** Today's row as it would look `minutesAgo` minutes after its last change. */
async function age(
  outcome: 'pending' | 'failed' | 'silent',
  attempts: number,
  minutesAgo: number
): Promise<void> {
  await pool.query(
    `UPDATE friend_runs SET outcome = $2, attempts = $3,
       updated_at = NOW() - ($4 || ' minutes')::interval
     WHERE user_id = $1 AND day = $5`,
    [USER, outcome, attempts, String(minutesAgo), DAY]
  );
}

const isDue = async (hour = 12): Promise<boolean> =>
  (await dueOccasionRuns('social', DAY, hour, 25)).includes(USER);

describe.skipIf(!url)('friend_runs gegen Postgres', () => {
  // A database of its own: migrations.db.vitest.ts needs the shared one empty.
  const dbName = `friendruns_${randomUUID().replace(/-/g, '')}`;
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
    const created = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, friend_id) VALUES ($1, 'S', $2) RETURNING id`,
      [USER, 'social']
    );
    threadId = created.rows[0]!.id;
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM friend_prefs WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM chat_messages WHERE thread_id = $1`, [threadId]);
  });

  it('claims the day once', async () => {
    expect(await isDue()).toBe(true);
    expect(await claim(USER, 'social', DAY, false)).toBe(1);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();
    expect(await isDue()).toBe(false);
  });

  it('runs an admin-only friend for instance admins only', async () => {
    const shipped = FRIEND_ACCESS.social;
    await pool.query(`UPDATE profiles SET is_admin = false WHERE id = $1`, [USER]);
    try {
      FRIEND_ACCESS.social = 'admins';
      expect(await isDue()).toBe(false);
      FRIEND_ACCESS.social = 'alle';
      expect(await isDue()).toBe(true);
    } finally {
      FRIEND_ACCESS.social = shipped;
      await pool.query(`UPDATE profiles SET is_admin = true WHERE id = $1`, [USER]);
    }
  });

  it('retries a failed run only after its wait, for claim and worker alike', async () => {
    await claim(USER, 'social', DAY, false);
    await age('failed', 1, 14);
    expect(await isDue()).toBe(false);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();

    await age('failed', 1, 16);
    expect(await isDue()).toBe(true);
    expect(await claim(USER, 'social', DAY, false)).toBe(2);

    // Second failure waits 30 minutes.
    await age('failed', 2, 16);
    expect(await isDue()).toBe(false);
  });

  it('offers a claim that was left pending to the worker again', async () => {
    await claim(USER, 'social', DAY, false);
    await age('pending', 1, 9);
    expect(await isDue()).toBe(false);

    await age('pending', 1, 11);
    expect(await isDue()).toBe(true);
    expect(await claim(USER, 'social', DAY, false)).toBe(2);
  });

  it('stops at the attempt cap, failed or left pending', async () => {
    await claim(USER, 'social', DAY, false);
    await age('failed', MAX_ATTEMPTS, 600);
    expect(await isDue()).toBe(false);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();

    await age('pending', MAX_ATTEMPTS, 600);
    expect(await isDue()).toBe(false);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();
  });

  it('leaves a finished run and a switched-off friend alone', async () => {
    await claim(USER, 'social', DAY, false);
    await age('silent', 1, 600);
    expect(await isDue()).toBe(false);
    expect(await claim(USER, 'social', DAY, false)).toBeNull();

    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);
    await pool.query(
      `INSERT INTO friend_prefs (user_id, friend_id, proactive, paused_reason)
       VALUES ($1, 'social', false, 'failures')`,
      [USER]
    );
    expect(await isDue()).toBe(false);
  });

  it('marks the run posted together with the message', async () => {
    await claim(USER, 'social', DAY, false);
    const written = await appendMessage({
      ...target(),
      outcome: post({ refs: ['https://x/a'], seen: ['https://x/a', 'https://x/b'] }),
    });
    const run = await pool.query(
      `SELECT outcome, message_id::text AS message_id, seen FROM friend_runs
       WHERE user_id = $1 AND day = $2`,
      [USER, DAY]
    );
    expect(run.rows[0]).toEqual({
      outcome: 'posted',
      message_id: written!.briefingId,
      seen: ['https://x/a', 'https://x/b'],
    });
    expect(await messageCount()).toBe(1);
  });

  it('leaves no message behind when the ledger cannot be written', async () => {
    await claim(USER, 'social', DAY, false);
    await expect(
      appendMessage({
        ...target('kein-datum'),
        outcome: post(),
      })
    ).rejects.toThrow();
    expect(await messageCount()).toBe(0);
  });

  it('logs the drafted sharepic in the transaction of the message, and with it rolls back', async () => {
    const variant = {
      id: 'sv1',
      canvasType: 'freeform',
      initialProps: {
        creatorSpec: {
          locale: 'de-DE',
          slides: [
            {
              background: { kind: 'farbe', color: 'tanne' },
              position: 'mitte',
              align: 'links',
              items: [{ type: 'headline', lines: ['Busse statt Stau'] }],
              logo: false,
            },
          ],
        },
      },
    } satisfies SharepicVariant;
    const logSharepic = (day: string) => (client: pg.PoolClient) =>
      logFriendSharepic(client, { userId: USER, friendId: 'social', day }, variant);
    await claim(USER, 'social', DAY, false);
    await expect(
      appendMessage({
        ...target('kein-datum'),
        outcome: post({ onInsert: logSharepic('kein-datum') }),
      })
    ).rejects.toThrow();
    expect((await pool.query(`SELECT 1 FROM friend_sharepics`)).rows).toHaveLength(0);

    await appendMessage({
      ...target(),
      outcome: post({ onInsert: logSharepic(DAY) }),
    });
    const rows = (await pool.query(`SELECT variant_id, text FROM friend_sharepics`)).rows;
    expect(rows).toEqual([{ variant_id: 'sv1', text: 'Busse statt Stau' }]);
  });

  it('does not write when someone else wrote since the run read the thread', async () => {
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, user_id, content) VALUES ($1, 'user', $2, 'x')`,
      [threadId, USER]
    );
    await claim(USER, 'social', DAY, false);
    expect(
      await appendMessage({
        ...target(),
        outcome: post(),
      })
    ).toBeNull();
    expect(await messageCount()).toBe(1);
  });

  it('starts over with force', async () => {
    await claim(USER, 'social', DAY, false);
    await age('silent', 3, 0);
    expect(await claim(USER, 'social', DAY, true)).toBe(1);
  });

  it('keeps settings across partial updates, defaults without a row', async () => {
    expect(await getFriendPrefs(USER, 'social')).toEqual(FRIEND_PREF_DEFAULTS.social);
    await updateFriendPrefs(USER, 'social', {
      sharepic: true,
      email: true,
      landesverband: 'NI',
      platforms: ['instagram'],
      tone: 'sachlich',
      postsFor: '  Ratsfraktion Hennef ',
      account: 'gruene_hennef',
      readBoards: true,
      cloudFolders: [{ connectionId: 'w1', path: 'Presse' }],
    });
    await updateFriendPrefs(USER, 'social', { proactive: false, postsFor: '' });
    expect(await getFriendPrefs(USER, 'social')).toEqual({
      ...FRIEND_PREF_DEFAULTS.social,
      proactive: false,
      pausedReason: 'user',
      sharepic: true,
      email: true,
      landesverband: 'NI',
      platforms: ['instagram'],
      tone: 'sachlich',
      postsFor: null,
      account: 'gruene_hennef',
      readBoards: true,
      cloudFolders: [{ connectionId: 'w1', path: 'Presse' }],
    });
  });

  it('nimmt ohne gewählte Uhrzeit den Beginn des Friends', async () => {
    expect(await isDue(7)).toBe(false);
    expect(await isDue(8)).toBe(true);
  });

  it('nennt je Friend nur dessen Chats', async () => {
    await pool.query(
      `INSERT INTO chat_threads (user_id, title, friend_id) VALUES ($1, 'G', 'assistenz')`,
      [USER]
    );
    expect(await dueOccasionRuns('social', DAY, 12, 25)).toEqual([USER]);
    await pool.query(`DELETE FROM chat_threads WHERE user_id = $1 AND friend_id = 'assistenz'`, [
      USER,
    ]);
  });

  it('waits for the chosen hour', async () => {
    await updateFriendPrefs(USER, 'social', { runHour: 14 });
    expect(await isDue(13)).toBe(false);
    expect(await isDue(14)).toBe(true);
  });

  describe('mit einem Chat von vor 30 Tagen', () => {
    const createdAt = (ago: number) =>
      pool.query(
        `UPDATE chat_threads SET created_at = NOW() - $2::int * INTERVAL '1 day' WHERE id = $1`,
        [threadId, ago]
      );
    /** Ein zugestellter Lauf, den die Person vor `ago` Tagen geöffnet hat. */
    const openedRun = (ago: number) =>
      pool.query(
        `INSERT INTO friend_runs (user_id, friend_id, day, outcome, thread_id, opened_at)
         VALUES ($1, 'social', '2026-11-01', 'posted', $2, NOW() - $3::int * INTERVAL '1 day')
         ON CONFLICT (user_id, friend_id, day) DO UPDATE SET opened_at = EXCLUDED.opened_at`,
        [USER, threadId, ago]
      );
    beforeEach(() => createdAt(30));
    afterEach(() => createdAt(0));

    it('lässt einen vergessenen Chat in Ruhe', async () => {
      expect(await isDue()).toBe(false);
    });

    it('zählt das Öffnen einer Nachricht als Aktivität', async () => {
      await openedRun(3);
      expect(await isDue()).toBe(true);
      await openedRun(15);
      expect(await isDue()).toBe(false);
    });

    it('nimmt auf, wer nach langer Zeit wieder einschaltet', async () => {
      await updateFriendPrefs(USER, 'social', { proactive: true });
      expect(await isDue()).toBe(true);
    });
  });
});
/** Wohin `appendMessage` schreibt: der Thread des Tests. */
const target = (day = DAY) => ({
  thread: { threadId, slugSuffix: 's', threadTitle: 'S' },
  userId: USER,
  friendId: 'social' as const,
  day,
});
/** Eine Nachricht des Friends, die den Thread leer vorgefunden hat. */
const post = (over: Partial<FriendPost> = {}): FriendPost => ({
  outcome: 'posted',
  reason: 'Anlass',
  content: 'Hallo',
  refs: [],
  seen: [],
  expectedLast: null,
  traits: TRAITS,
  notice: { type: 'friend_message', title: 'S', body: 'Hallo', push: false, mail: null },
  ...over,
});
/** Merkmale eines Vorschlags, die diese Tests nicht prüfen. */
const TRAITS = {
  kind: 'bund',
  topic: null,
  landesverband: null,
  locale: 'de-DE',
  sharepicVariantId: null,
} as const;
