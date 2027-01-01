/**
 * Groalas Tageslauf gegen ein echtes PostgreSQL: Chat anlegen, die alte
 * Morgennachricht ersetzen, nach einem laufenden Turn wiederkommen, Push und
 * Mail nur mit Anzahlen. Boards, Kalender, Projekte, Lage, Modell, Zustellung,
 * Thread-Sperre und Redis sind gemockt.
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
vi.mock('../notifications/notificationPubSub.js', () => ({
  publishNotification: vi.fn(async () => {}),
}));
const deliverPush = vi.fn(async (_rows: unknown[]) => {});
vi.mock('../push/pushDelivery.js', () => ({ deliverPush }));
const sendNotificationEmail = vi.fn(async (_mail: unknown) => {});
vi.mock('../email/emailService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sendNotificationEmail,
}));
const aiObject = vi.fn();
vi.mock('../ai/generate.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  aiObject,
}));
const getInternalFriendPrompt = vi.fn();
vi.mock('../skills/internalPrompts.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getInternalFriendPrompt,
}));
const listMyOpenCards = vi.fn();
vi.mock('../boards/myOpenCards.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listMyOpenCards,
}));
const loadProjectPosts = vi.fn();
const loadUpcomingEvents = vi.fn();
vi.mock('./personalOccasions.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadProjectPosts,
  loadUpcomingEvents,
}));
vi.mock('./friendInputs.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadMemoryLines: vi.fn(async () => ''),
}));
const ensureFriendThread = vi.fn();
vi.mock('./friendThread.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./friendThread.js')>();
  ensureFriendThread.mockImplementation(actual.ensureFriendThread);
  return { ...actual, ensureFriendThread };
});
const acquireThreadRun = vi.fn();
vi.mock('../chat/threadRunLock.js', () => ({ acquireThreadRun }));

const { appendMessage, runFriendProactive } = await import('./proactiveRun.js');
const { updateFriendPrefs } = await import('./friendPrefs.js');
const { findFriendThread } = await import('./friendThread.js');
const { friendsContractRouter } = await import('../../routes/friends/friendsContractRouter.js');

const USER = randomUUID();
const at = (day: string) => new Date(`${day}T06:00:00.000Z`);
const DAY = '2027-01-07';
const NEXT = '2027-01-08';

const run = (day = DAY, force = false) =>
  runFriendProactive(USER, 'assistenz', { now: at(day), force });

const rows = async <T extends pg.QueryResultRow>(sql: string): Promise<T[]> =>
  (await pool.query<T>(sql, [USER])).rows;
const messages = () =>
  rows<{
    id: string;
    role: string;
    intent: string | null;
    content: string;
    rated: string | null;
    hint: string | null;
  }>(
    `SELECT m.id::text AS id, m.role, m.tool_results->>'intent' AS intent, m.content,
            m.tool_results->>'rated' AS rated, m.tool_results->'hint'->>'kind' AS hint
     FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id
     WHERE t.user_id = $1 AND t.friend_id = 'assistenz' ORDER BY m.created_at`
  );
const briefings = async () =>
  (await messages()).filter((m) => m.intent === 'friend_proactive' && !m.hint);
const hintMessages = async () => (await messages()).filter((m) => m.hint);
const hintRows = () =>
  rows<{ kind: string; outcome: string; message_id: string | null; feedback: string | null }>(
    `SELECT kind, outcome, message_id::text AS message_id, feedback FROM friend_hints
     WHERE user_id = $1 ORDER BY created_at`
  );

type HintCall = {
  prompt: string;
  validate: (raw: unknown) => { ok: boolean; value?: unknown };
};
/** Das Modell der Hinweise: schreibt zu jedem Fund (oder schweigt). Das Briefing bekommt feste Sätze. */
const hintModel = (write: boolean, before: () => Promise<unknown> = async () => {}) => {
  getInternalFriendPrompt.mockImplementation((name: string) =>
    name === 'assistenz-hinweise' ? 'Auftrag' : null
  );
  aiObject.mockImplementation(async (call: HintCall) => {
    await before();
    const handles = [...call.prompt.matchAll(/\[(F\d)\]/g)].map((m) => m[1]);
    const result = call.validate({
      hints: handles.map((find) => ({
        find,
        write,
        text: 'Bitte ansehen.',
        reason: 'geprüft',
      })),
    });
    return { ok: result.ok, data: result.value };
  });
};
const appointment = (title: string, day: string, start: string, end: string) => ({
  title,
  start: `${day}T${start}:00.000Z`,
  end: `${day}T${end}:00.000Z`,
  allDay: false,
  provider: 'google-calendar',
});
/** Überschneidung morgen und eine lange überfällige Karte: zwei Funde. */
const twoFinds = () => {
  loadUpcomingEvents.mockResolvedValue({
    calendars: 1,
    failed: 0,
    events: [
      appointment('Arzt', NEXT, '17:00', '18:00'),
      appointment('Vorstand', NEXT, '17:30', '18:30'),
    ],
  });
  listMyOpenCards.mockResolvedValue([
    {
      boardId: 'b1',
      boardTitle: 'Ratsarbeit',
      cardId: 'k1',
      title: 'Geheime Klausur',
      dueDate: '2026-12-01',
    },
  ]);
};
const notes = () =>
  rows<{ title: string; body: string; metadata: Record<string, unknown> }>(
    `SELECT title, body, metadata FROM notifications WHERE user_id = $1 ORDER BY created_at`
  );
const ledger = (day = DAY) =>
  rows<{ outcome: string; attempts: number; message_id: string | null }>(
    `SELECT outcome, attempts, message_id::text AS message_id FROM friend_runs
     WHERE user_id = $1 AND day = '${day}'`
  ).then((r) => r[0]);

const threadId = async () => (await findFriendThread(USER, 'assistenz'))!.threadId;
const answer = async () =>
  pool.query(
    `INSERT INTO chat_messages (thread_id, role, user_id, content) VALUES ($1, 'user', $2, 'danke')`,
    [await threadId(), USER]
  );
const rate = async (messageId: string, value: 'positive' | null) => {
  const feedback = friendsContractRouter.feedback as unknown as (args: {
    req: { user: { id: string } };
    body: { messageId: string; value: 'positive' | null };
  }) => Promise<{ status: number }>;
  expect(await feedback({ req: { user: { id: USER } }, body: { messageId, value } })).toMatchObject(
    {
      status: 200,
    }
  );
};
const storedNotificationPrefs = (value: object) =>
  pool.query(`UPDATE profiles SET user_defaults = $2 WHERE id = $1`, [
    USER,
    JSON.stringify({ notifications: { daily_briefing: value } }),
  ]);

describe.skipIf(!url)('Groalas Tageslauf gegen Postgres', () => {
  const dbName = `assistenzrun_${randomUUID().replace(/-/g, '')}`;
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
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    for (const table of [
      'friend_runs',
      'friend_hints',
      'friend_prefs',
      'notifications',
      'chat_threads',
    ] as const) {
      await pool.query(`DELETE FROM ${table} WHERE user_id = $1`, [USER]);
    }
    await storedNotificationPrefs({});
    vi.clearAllMocks();
    acquireThreadRun.mockResolvedValue({ release: async () => {} });
    // Ohne Auftrag: feste Sätze, kein Modell.
    getInternalFriendPrompt.mockReturnValue(null);
    listMyOpenCards.mockResolvedValue([
      {
        boardId: 'b1',
        boardTitle: 'Ratsarbeit',
        cardId: 'k1',
        title: 'Geheime Klausur',
        dueDate: DAY,
      },
    ]);
    loadUpcomingEvents.mockResolvedValue({
      calendars: 1,
      failed: 0,
      events: [
        {
          title: 'Arzt',
          start: `${DAY}T17:00:00.000Z`,
          end: `${DAY}T18:00:00.000Z`,
          allDay: false,
        },
      ],
    });
    loadProjectPosts.mockResolvedValue([
      {
        id: 'p1',
        author: 'Alex',
        group_name: 'Haushalt 2027',
        group_id: 'g1',
        share_id: 's1',
      },
    ]);
    await updateFriendPrefs(USER, 'assistenz', { proactive: true, readCalendar: true });
  });

  it('legt den Chat an, wenn das Briefing an ist und er fehlt', async () => {
    await updateFriendPrefs(USER, 'assistenz', { proactive: false });
    expect(await run()).toBeNull();
    expect(await findFriendThread(USER, 'assistenz')).toBeNull();
    expect(await ledger()).toBeUndefined();

    await updateFriendPrefs(USER, 'assistenz', { proactive: true });
    expect(await run()).toMatchObject({ outcome: 'posted' });
    expect((await messages()).map((m) => m.intent)).toEqual([
      'friend_greeting',
      'friend_proactive',
    ]);
    expect((await notes())[0]!.metadata).toEqual({
      threadId: await threadId(),
      friendId: 'assistenz',
      day: DAY,
      messageId: (await briefings())[0]!.id,
    });
  });

  it('nennt Termine aus dem Grünerator-Kalender im Chat, nicht in der Glocke', async () => {
    loadUpcomingEvents.mockResolvedValue({ calendars: 0, failed: 0, events: [] });
    await pool.query(
      `INSERT INTO calendar_events (user_id, title, starts_at, ends_at)
       VALUES ($1, 'Fraktionsklausur', $2, $3)`,
      [USER, `${DAY}T17:00:00.000Z`, `${DAY}T18:00:00.000Z`]
    );
    await pool.query(`UPDATE profiles SET is_admin = true WHERE id = $1`, [USER]);
    try {
      expect(await run()).toMatchObject({ outcome: 'posted' });
    } finally {
      await pool.query(`UPDATE profiles SET is_admin = false WHERE id = $1`, [USER]);
      await pool.query(`DELETE FROM calendar_events`);
    }
    expect((await briefings())[0]!.content).toContain('Fraktionsklausur');
    expect(JSON.stringify(await notes())).not.toContain('Fraktionsklausur');
  });

  it('führt einen nicht anlegbaren Chat als gescheiterten Lauf', async () => {
    ensureFriendThread.mockRejectedValueOnce(new Error('kein Slug'));
    expect(await run()).toEqual({ outcome: 'failed', reason: 'kein Slug', shared: false });
    expect(await ledger()).toMatchObject({ outcome: 'failed', attempts: 1 });
    expect(await findFriendThread(USER, 'assistenz')).toBeNull();
  });

  it('ergibt bei drei gleichzeitigen Läufen genau eine Nachricht', async () => {
    const results = await Promise.all([run(), run(), run()]);
    expect(results.filter((r) => r !== 'deferred' && r?.outcome === 'posted')).toHaveLength(1);
    expect(await briefings()).toHaveLength(1);
    expect(await messages()).toHaveLength(2);
    expect(await notes()).toHaveLength(1);
  });

  it('ersetzt nur die unbeantwortete, unbewertete Nachricht und ihre Glocke', async () => {
    await run();
    const thread = await threadId();
    const old = (await briefings())[0]!;
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, content, tool_results)
       VALUES ($1, 'assistant', 'Erinnerung', '{"intent":"direct"}')`,
      [thread]
    );
    const other = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, slug_suffix) VALUES ($1, 'Anderer', $2) RETURNING id`,
      [USER, randomUUID().slice(0, 6)]
    );
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, content, tool_results)
       VALUES ($1, 'assistant', 'fremd', '{"intent":"friend_proactive"}')`,
      [other.rows[0]!.id]
    );
    await pool.query(
      `INSERT INTO notifications (user_id, type, title) VALUES ($1, 'daily_briefing', 'andere')`,
      [USER]
    );
    const before = await messages();

    expect(await run(NEXT)).toMatchObject({ outcome: 'posted' });

    const after = await messages();
    expect(after).toHaveLength(before.length);
    expect(after.map((m) => m.id)).not.toContain(old.id);
    expect(after.map((m) => m.content)).toContain('Erinnerung');
    expect(after[0]!.intent).toBe('friend_greeting');
    expect(await threadId()).toBe(thread);
    expect(
      await rows(`SELECT 1 FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id
                       WHERE t.user_id = $1 AND m.content = 'fremd'`)
    ).toHaveLength(1);
    const bells = await notes();
    expect(bells).toHaveLength(2);
    expect(bells.map((n) => n.metadata.messageId)).not.toContain(old.id);
    // Die Zeile von gestern bleibt, nur ohne Nachricht.
    expect(await ledger()).toEqual({ outcome: 'posted', attempts: 1, message_id: null });
  });

  it('lässt die alte Nachricht stehen, wenn das Einfügen scheitert', async () => {
    await run();
    const old = (await briefings())[0]!;
    const thread = await findFriendThread(USER, 'assistenz');
    await expect(
      appendMessage({
        thread: thread!,
        userId: USER,
        friendId: 'assistenz',
        day: NEXT,
        outcome: {
          outcome: 'posted',
          reason: 'x',
          content: 'neu',
          refs: [],
          seen: [],
          expectedLast: old.id,
          traits: {},
          onInsert: async () => {
            throw new Error('kaputt');
          },
          notice: { type: 'daily_briefing', title: 't', body: 'b', push: true, mail: null },
        },
      })
    ).rejects.toThrow('kaputt');
    expect((await briefings()).map((m) => m.id)).toEqual([old.id]);
    expect(await notes()).toHaveLength(1);
  });

  it('lässt ein beantwortetes und ein bewertetes Briefing stehen', async () => {
    await run();
    const answered = (await briefings())[0]!;
    await answer();
    await run(NEXT);
    const rated = (await briefings())[1]!;
    await rate(rated.id, 'positive');
    expect((await briefings())[1]!.rated).toBe('true');

    await run('2027-01-09');
    const kept = await briefings();
    expect(kept).toHaveLength(3);
    expect(kept.map((m) => m.id).slice(0, 2)).toEqual([answered.id, rated.id]);

    // Ohne Bewertung ist es wieder eine gewöhnliche unbeantwortete Nachricht.
    await rate(rated.id, null);
    expect((await briefings())[1]!.rated).toBeNull();
    await run('2027-01-10');
    const left = (await briefings()).map((m) => m.id);
    expect(left).toHaveLength(2);
    expect(left[0]).toBe(answered.id);
    expect(left).not.toContain(rated.id);
  });

  it('nimmt beim erzwungenen Lauf das heutige Briefing zurück', async () => {
    await run();
    const first = (await briefings())[0]!;
    expect(await run(DAY, true)).toMatchObject({ outcome: 'posted' });
    const after = await briefings();
    expect(after).toHaveLength(1);
    expect(after[0]!.id).not.toBe(first.id);
    expect((await notes()).map((n) => n.metadata.messageId)).toEqual([after[0]!.id]);
  });

  it('lässt ein bewertetes Briefing auch beim erzwungenen Lauf stehen', async () => {
    await run();
    const first = (await briefings())[0]!;
    await rate(first.id, 'positive');
    await run(DAY, true);
    expect((await briefings()).map((m) => m.id)).toContain(first.id);
    expect(await briefings()).toHaveLength(2);
  });

  it('zeigt offene Karten am nächsten Tag wieder, denselben Beitrag nicht', async () => {
    await run();
    const today = (await briefings())[0]!.content;
    expect(today).toContain('Geheime Klausur');
    expect(today).toContain('Beitrag von Alex');
    await run(NEXT);
    const tomorrow = (await briefings())[0]!.content;
    expect(tomorrow).toContain('Geheime Klausur');
    expect(tomorrow).not.toContain('Beitrag von Alex');
  });

  it('versucht es nach einem laufenden Turn wieder, ohne Fehlversuch', async () => {
    acquireThreadRun.mockResolvedValueOnce(null);
    expect(await run()).toBe('deferred');
    expect(await ledger()).toEqual({ outcome: 'pending', attempts: 0, message_id: null });
    expect(await briefings()).toEqual([]);
    expect(await notes()).toEqual([]);
    expect(await run()).toBeNull();

    await pool.query(
      `UPDATE friend_runs SET updated_at = NOW() - INTERVAL '11 minutes' WHERE user_id = $1`,
      [USER]
    );
    expect(await run()).toMatchObject({ outcome: 'posted' });
    expect(await ledger()).toMatchObject({ outcome: 'posted', attempts: 1 });
  });

  it('wartet auch, wenn die Person während des Baus geschrieben hat', async () => {
    getInternalFriendPrompt.mockReturnValue('Auftrag');
    aiObject.mockImplementation(async () => {
      await answer();
      throw new Error('down');
    });
    expect(await run()).toBe('deferred');
    expect(await ledger()).toEqual({ outcome: 'pending', attempts: 0, message_id: null });
    expect(await briefings()).toEqual([]);
  });

  it('schickt Push und Mail ohne Inhalte', async () => {
    await updateFriendPrefs(USER, 'assistenz', { email: true });
    await run();
    expect(deliverPush).toHaveBeenCalledTimes(1);
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
    expect((await briefings())[0]!.content).toContain('Arzt');
    const sent = JSON.stringify([deliverPush.mock.calls, sendNotificationEmail.mock.calls]);
    expect(sent).toContain('1 Aufgabe · 1 Termin · 1 Neuigkeit');
    for (const secret of ['Geheime Klausur', 'Arzt', 'Ratsarbeit', 'Alex', 'Haushalt']) {
      expect(sent).not.toContain(secret);
    }
  });

  it('schaltet Push nur ab, nie an', async () => {
    await updateFriendPrefs(USER, 'assistenz', { push: false });
    await run();
    expect(deliverPush).not.toHaveBeenCalled();
    expect(await notes()).toHaveLength(1);

    await updateFriendPrefs(USER, 'assistenz', { push: true });
    await storedNotificationPrefs({ push: false });
    await run(NEXT);
    expect(deliverPush).not.toHaveBeenCalled();
    expect(await notes()).toHaveLength(1);

    // Den Typ ganz abgeschaltet: keine Glocke, kein Push.
    await storedNotificationPrefs({ in_app: false, push: false, email: false });
    await run('2027-01-09');
    expect(deliverPush).not.toHaveBeenCalled();
    expect(await notes()).toEqual([]);

    await storedNotificationPrefs({});
    await run('2027-01-10');
    expect(deliverPush).toHaveBeenCalledTimes(1);
  });

  it('schreibt Briefing und Hinweise in dieser Reihenfolge', async () => {
    twoFinds();
    hintModel(true);
    expect(await run()).toMatchObject({ outcome: 'posted' });

    const [, briefing, first, second, ...rest] = await messages();
    expect(rest).toEqual([]);
    expect(briefing).toMatchObject({ intent: 'friend_proactive', hint: null });
    expect([first!.hint, second!.hint]).toEqual(['ueberschneidung', 'karte_liegt']);
    expect(first!.content).toContain('Vorstand');
    expect(await hintRows()).toEqual([
      { kind: 'ueberschneidung', outcome: 'posted', message_id: first!.id, feedback: null },
      { kind: 'karte_liegt', outcome: 'posted', message_id: second!.id, feedback: null },
    ]);
    expect(await ledger()).toMatchObject({ outcome: 'posted', message_id: briefing!.id });
    const bells = await notes();
    expect(bells).toHaveLength(1);
    expect(bells[0]!.body).toContain('· 2 Hinweise');
    expect(bells[0]!.metadata.messageId).toBe(briefing!.id);
    expect(JSON.stringify(bells)).not.toMatch(/Vorstand|Geheime Klausur/);
    expect(
      await rows(
        `SELECT 1 FROM chat_threads WHERE user_id = $1 AND friend_id = 'assistenz'
                                     AND holds_private_content`
      )
    ).toHaveLength(1);
  });

  it('lässt die Hinweise von gestern stehen und wiederholt keinen Fund', async () => {
    twoFinds();
    hintModel(true);
    await run();
    const old = (await briefings())[0]!;
    const hints = (await hintMessages()).map((m) => m.id);

    await run(NEXT);

    expect((await briefings()).map((m) => m.id)).not.toContain(old.id);
    expect((await hintMessages()).map((m) => m.id)).toEqual(hints);
    expect(await hintRows()).toHaveLength(2);
  });

  it.each([
    ['geschriebene', true],
    ['verschwiegene', false],
  ])(
    'bringt beim erzwungenen Lauf %s Funde nicht noch einmal, nur das Briefing neu',
    async (_, write) => {
      twoFinds();
      // Heute etwas fürs Briefing, auch nachdem die Karte schon dran war.
      hintModel(write);
      await run();
      const first = (await briefings())[0]!;
      const hints = (await hintMessages()).map((m) => m.id);
      const verbucht = await hintRows();
      expect(verbucht).toHaveLength(2);

      expect(await run(DAY, true)).toMatchObject({ outcome: 'posted' });

      const after = await briefings();
      expect(after).toHaveLength(1);
      expect(after[0]!.id).not.toBe(first.id);
      expect((await hintMessages()).map((m) => m.id)).toEqual(hints);
      expect(await hintRows()).toEqual(verbucht);
      expect(aiObject).toHaveBeenCalledTimes(1);
    }
  );

  it('schreibt einen Hinweis auch ohne Briefing', async () => {
    twoFinds();
    listMyOpenCards.mockResolvedValue([]);
    loadProjectPosts.mockResolvedValue([]);
    hintModel(true);

    expect(await run()).toMatchObject({ outcome: 'silent', reason: '1 Hinweis', hinted: true });

    expect(await briefings()).toEqual([]);
    expect(await hintMessages()).toHaveLength(1);
    expect(await ledger()).toMatchObject({ outcome: 'silent', message_id: null });
    expect(await notes()).toEqual([
      {
        title: 'Groala hat einen Hinweis für dich',
        body: 'Terminüberschneidung',
        metadata: { threadId: await threadId(), friendId: 'assistenz', day: DAY },
      },
    ]);
    expect(
      await rows(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'friend_message'`)
    ).toHaveLength(1);
    expect(sendNotificationEmail).not.toHaveBeenCalled();
  });

  it('verbucht nichts, solange die Person schreibt, und danach jeden Hinweis einmal', async () => {
    twoFinds();
    await run(DAY); // legt den Chat an
    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [USER]);
    await pool.query(`DELETE FROM notifications WHERE user_id = $1`, [USER]);
    await pool.query(
      `DELETE FROM chat_messages WHERE tool_results->>'intent' = 'friend_proactive'`
    );
    hintModel(true, answer);

    expect(await run()).toBe('deferred');
    expect(await hintMessages()).toEqual([]);
    expect(await briefings()).toEqual([]);
    expect(await hintRows()).toEqual([]);
    expect(await notes()).toEqual([]);

    await pool.query(
      `UPDATE friend_runs SET updated_at = NOW() - INTERVAL '11 minutes' WHERE user_id = $1`,
      [USER]
    );
    hintModel(true);
    expect(await run()).toMatchObject({ outcome: 'posted' });
    expect((await hintMessages()).map((m) => m.hint)).toEqual(['ueberschneidung', 'karte_liegt']);
    expect(await hintRows()).toHaveLength(2);
  });

  it('nimmt die Bewertung eines Hinweises an', async () => {
    twoFinds();
    hintModel(true);
    await run();
    const hint = (await hintMessages())[0]!;

    await rate(hint.id, 'positive');

    expect((await hintRows())[0]!.feedback).toBe('positive');
    expect((await hintMessages())[0]!.rated).toBe('true');
    await rate(hint.id, null);
    expect((await hintRows())[0]!.feedback).toBeNull();
    expect((await hintMessages())[0]!.rated).toBeNull();
  });
});
