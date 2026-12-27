/**
 * Solis Tageslauf von vorne bis hinten gegen ein echtes PostgreSQL: was
 * `runFriendProactive` schreibt, wen es benachrichtigt und wann es schweigt,
 * scheitert oder sich abschaltet. Sammlung, Modell, Sharepic, Mail, Auftrag,
 * Thread-Sperre und Redis sind gemockt.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import { type SharepicVariant } from '@gruenerator/contracts';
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
vi.mock('../notifications/notificationPubSub.js', () => ({
  publishNotification: vi.fn(async () => {}),
}));

const readSocialPosts = vi.fn();
vi.mock('./socialPosts.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readSocialPosts,
}));
const aiObject = vi.fn();
vi.mock('../ai/generate.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  aiObject,
}));
const draftFriendSharepic = vi.fn();
vi.mock('./friendSharepic.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  draftFriendSharepic,
}));
const sendNotificationEmail = vi.fn(async () => {});
vi.mock('../email/emailService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sendNotificationEmail,
}));
const getInternalFriendPrompt = vi.fn();
vi.mock('../skills/internalPrompts.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getInternalFriendPrompt,
}));
const loadPersonalOccasions = vi.fn();
vi.mock('./personalOccasions.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadPersonalOccasions,
}));
vi.mock('../chat/threadRunLock.js', () => ({
  acquireThreadRun: vi.fn(async () => ({ release: async () => {} })),
}));

const { runFriendProactive } = await import('./proactiveRun.js');
const { updateFriendPrefs } = await import('./friendPrefs.js');

const USER = randomUUID();
const DAY = '2026-12-09';
const NOW = new Date(`${DAY}T09:00:00.000Z`);
const POST_URL = 'https://www.instagram.com/p/flow/';
const VARIANT = {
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
const DECISION = {
  post: true,
  message: 'Zum neuen Busfahrplan passt ein Post.',
  reason: 'Neuer Post zum Nahverkehr',
  refs: ['N1'],
  sharepic: 'Busse statt Stau',
  topic: 'klima',
};

let threadId: string;

const rows = async <T extends pg.QueryResultRow>(sql: string): Promise<T[]> =>
  (await pool.query<T>(sql, [USER])).rows;
const run = async () =>
  (
    await rows(
      `SELECT outcome, reason, kind, topic, locale, attempts, message_id::text AS message_id,
              thread_id::text AS thread_id, refs, seen
       FROM friend_runs WHERE user_id = $1 AND day = '${DAY}'`
    )
  )[0];
const notes = () =>
  rows(
    `SELECT type, title, body, group_key, action_url, metadata FROM notifications
     WHERE user_id = $1`
  );
const prefs = async () =>
  (await rows(`SELECT proactive, paused_reason FROM friend_prefs WHERE user_id = $1`))[0];

/** Vier Fehlschläge liegen hinter dem Lauf, die Wartezeit ist um. */
const fourFailures = () =>
  pool.query(
    `INSERT INTO friend_runs (user_id, friend_id, day, outcome, attempts, updated_at)
     VALUES ($1, 'social', $2, 'failed', 4, NOW() - INTERVAL '1 day')`,
    [USER, DAY]
  );

describe.skipIf(!url)('Solis Tageslauf gegen Postgres', () => {
  const dbName = `friendflow_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(
      `INSERT INTO profiles (id, email, ai_consent_at, memory_enabled) VALUES ($1, $2, NOW(), false)`,
      [USER, `${USER}@example.invalid`]
    );
    const created = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, friend_id, slug_suffix)
       VALUES ($1, 'Soli', 'social', 'abc123') RETURNING id`,
      [USER]
    );
    threadId = created.rows[0]!.id;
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
      'friend_sharepics',
      'notifications',
    ] as const) {
      await pool.query(`DELETE FROM ${table} WHERE user_id = $1`, [USER]);
    }
    await pool.query(`DELETE FROM chat_messages WHERE thread_id = $1`, [threadId]);
    await pool.query(`UPDATE chat_threads SET holds_private_content = FALSE WHERE id = $1`, [
      threadId,
    ]);
    vi.clearAllMocks();
    getInternalFriendPrompt.mockReturnValue('Auftrag');
    // Der Jahrestags-Abruf ist der einzige mit `until`.
    readSocialPosts.mockImplementation(async (q: { until?: string }) =>
      q.until
        ? []
        : [
            {
              url: POST_URL,
              platform: 'instagram',
              account: 'die_gruenen',
              accountKind: 'bundesverband',
              country: 'DE',
              landesverband: null,
              publishedAt: `${DAY}T06:00:00.000Z`,
              text: 'Mehr Busse!',
            },
          ]
    );
    aiObject.mockResolvedValue({ ok: true, data: DECISION });
    draftFriendSharepic.mockResolvedValue(VARIANT);
    loadPersonalOccasions.mockResolvedValue([]);
  });

  it('schreibt Nachricht, Ledger, Glocke und Mail', async () => {
    await updateFriendPrefs(USER, 'social', { email: true, sharepic: true });

    expect(await runFriendProactive(USER, 'social', { now: NOW })).toEqual({
      outcome: 'posted',
      reason: DECISION.reason,
      shared: false,
    });

    const messages = await rows<{ id: string; content: string; tool_results: unknown }>(
      `SELECT id::text AS id, content, tool_results FROM chat_messages
       WHERE role = 'assistant' AND thread_id IN (SELECT id FROM chat_threads WHERE user_id = $1)`
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]!.content).toContain(DECISION.message);
    expect(messages[0]!.content).toContain(`](${POST_URL}): „Mehr Busse!“`);
    expect(messages[0]!.tool_results).toMatchObject({
      intent: 'friend_proactive',
      friendId: 'social',
      refs: [POST_URL],
      toolCalls: [{ toolName: 'sharepic', result: { variants: [{ id: 'sv1' }] } }],
    });
    expect(await run()).toEqual({
      outcome: 'posted',
      reason: DECISION.reason,
      kind: 'bund',
      topic: 'klima',
      locale: 'de-DE',
      attempts: 1,
      message_id: messages[0]!.id,
      thread_id: threadId,
      refs: [POST_URL],
      seen: [POST_URL],
    });
    expect(await rows(`SELECT variant_id FROM friend_sharepics WHERE user_id = $1`)).toEqual([
      { variant_id: 'sv1' },
    ]);
    expect(await notes()).toEqual([
      {
        type: 'friend_message',
        title: 'Soli hat dir geschrieben',
        body: DECISION.message,
        group_key: `friend-social-${DAY}`,
        action_url: expect.stringMatching(/^\/chat\/.*abc123$/),
        metadata: { threadId, friendId: 'social', day: DAY },
      },
    ]);
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
    expect(sendNotificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Soli hat dir geschrieben',
        body: DECISION.message,
        actionLabel: 'Sharepic-Entwurf ansehen',
      })
    );
  });

  it('schweigt ohne Material, ohne das Modell zu rufen', async () => {
    readSocialPosts.mockResolvedValue([]);

    expect(await runFriendProactive(USER, 'social', { now: NOW })).toMatchObject({
      outcome: 'silent',
      shared: false,
    });
    expect(aiObject).not.toHaveBeenCalled();
    expect(await run()).toMatchObject({ outcome: 'silent', refs: [], seen: [] });
    expect(await notes()).toEqual([]);
  });

  it('schweigt für den Tag, wenn jemand dazwischen geschrieben hat', async () => {
    await updateFriendPrefs(USER, 'social', { email: true });
    aiObject.mockImplementation(async () => {
      await pool.query(
        `INSERT INTO chat_messages (thread_id, role, user_id, content) VALUES ($1, 'user', $2, 'x')`,
        [threadId, USER]
      );
      return { ok: true, data: DECISION };
    });

    expect(await runFriendProactive(USER, 'social', { now: NOW })).toMatchObject({
      outcome: 'silent',
    });
    expect(await run()).toMatchObject({
      outcome: 'silent',
      message_id: null,
      refs: [POST_URL],
      seen: [],
    });
    expect(
      await rows(
        `SELECT 1 FROM chat_messages WHERE role = 'assistant'
           AND thread_id IN (SELECT id FROM chat_threads WHERE user_id = $1)`
      )
    ).toEqual([]);
    expect(await notes()).toEqual([]);
    expect(sendNotificationEmail).not.toHaveBeenCalled();
  });

  it('scheitert ohne Auftrag für alle', async () => {
    await fourFailures();
    getInternalFriendPrompt.mockReturnValue(null);

    expect(await runFriendProactive(USER, 'social', { now: NOW })).toEqual({
      outcome: 'failed',
      reason: 'Auftrag fehlt (internes Repo)',
      shared: true,
    });
    expect(await run()).toMatchObject({ outcome: 'failed', attempts: 5 });
    expect(await prefs()).toBeUndefined();
    expect(await notes()).toEqual([]);
  });

  it('schaltet sich nach fünf Fehlschlägen ab', async () => {
    await fourFailures();
    aiObject.mockResolvedValue({ ok: false, error: 'ungültig' });

    expect(await runFriendProactive(USER, 'social', { now: NOW })).toEqual({
      outcome: 'failed',
      reason: 'Keine gültige Modellantwort',
      shared: false,
    });
    expect(await prefs()).toEqual({ proactive: false, paused_reason: 'failures' });
    expect(await notes()).toEqual([
      expect.objectContaining({
        type: 'friend_attention',
        title: 'Soli meldet sich nicht mehr von selbst',
        group_key: 'friend-social-paused',
        metadata: { friendId: 'social', paused: true },
      }),
    ]);
  });

  it('scheitert für alle, wenn die Sammlung nicht lesbar ist, auch beim fünften Mal', async () => {
    await fourFailures();
    readSocialPosts.mockRejectedValue(new Error('Qdrant weg'));

    expect(await runFriendProactive(USER, 'social', { now: NOW })).toEqual({
      outcome: 'failed',
      reason: 'Post-Sammlung nicht lesbar (Qdrant weg)',
      shared: true,
    });
    expect(await run()).toMatchObject({ outcome: 'failed', attempts: 5 });
    expect(await prefs()).toBeUndefined();
    expect(await notes()).toEqual([]);
  });

  it('hält einen Vorschlag aus eigenen Inhalten aus Galerie und Mail heraus', async () => {
    const title = 'Karte „Infostand planen“, fällig 2026-12-11';
    loadPersonalOccasions.mockResolvedValue([
      { key: 'card:1', kind: 'karte', text: title, label: title, url: '/boards/1?card=2' },
    ]);
    aiObject.mockResolvedValue({ ok: true, data: { ...DECISION, refs: ['K1'] } });
    await updateFriendPrefs(USER, 'social', { email: true, sharepic: true });

    expect(await runFriendProactive(USER, 'social', { now: NOW })).toMatchObject({
      outcome: 'posted',
    });
    expect(await run()).toMatchObject({ outcome: 'posted', kind: 'eigenes' });
    expect(draftFriendSharepic).toHaveBeenCalledTimes(1);
    expect(await rows(`SELECT 1 FROM friend_sharepics WHERE user_id = $1`)).toEqual([]);
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(sendNotificationEmail.mock.calls[0])).not.toContain('Infostand');
  });

  it.each([
    // Auch wenn der Termin nur im Material lag und der Vorschlag von etwas anderem handelt.
    ['termin', true],
    ['beitrag', false],
  ])('markiert den Chat bei einem Anlass der Art %s: %s', async (kind, marked) => {
    loadPersonalOccasions.mockResolvedValue([
      { kind, key: `${kind}:1`, text: 'Sommerfest', label: 'Sommerfest', url: null },
    ]);

    await runFriendProactive(USER, 'social', { now: NOW });

    const [thread] = await rows<{ holds_private_content: boolean }>(
      `SELECT holds_private_content FROM chat_threads WHERE user_id = $1`
    );
    expect(thread!.holds_private_content).toBe(marked);
    expect((await run())!.outcome).toBe('posted');
  });
});
