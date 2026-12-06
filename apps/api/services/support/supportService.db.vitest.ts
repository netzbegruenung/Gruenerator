/**
 * Support-Chat gegen ein echtes PostgreSQL: ein Chat je Person, Lesestände,
 * die Bündelung der Benachrichtigungen (eine je ungelesener Folge), der
 * Screenshot nur für die eigene Person und die Kaskade beim Löschen des Profils.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests") und legt sich
 * wie `contentReportsService.db.vitest.ts` eine eigene Datenbank an.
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
const createNotificationsForUsers = vi.hoisted(() =>
  vi.fn(async (_ids: string[], _p: Record<string, unknown>) => [])
);
const markGroupAsRead = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../notifications/NotificationService.js', () => ({
  createNotification,
  createNotificationsForUsers,
  markGroupAsRead,
}));

const person = randomUUID();
const other = randomUUID();
const admin = randomUUID();
const envAdmin = randomUUID();

vi.mock('../../utils/adminAuthz.js', () => ({
  listInstanceAdminIds: async () => [admin, envAdmin],
}));

const {
  countUnansweredChats,
  countUnreadReplies,
  listChats,
  ownAttachment,
  readChatAsAdmin,
  readOwnChat,
  replyAsAdmin,
  sendUserMessage,
} = await import('./supportService.js');

// 1×1 JPEG header bytes are enough: the service checks the media type, not the image.
const JPEG = `data:image/jpeg;base64,${Buffer.from('jpeg-bytes').toString('base64')}`;
const ctx = {
  url: 'https://gruenerator.eu/chat',
  pathname: '/chat',
  userAgent: 'vitest',
  viewport: { width: 1280, height: 800 },
};

/** Let the fire-and-forget notifications settle. */
const settle = () => new Promise((r) => setTimeout(r, 20));

describe.skipIf(!url)('Support-Chat (supportService)', () => {
  const dbName = `support_chat_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [person, other, admin, envAdmin]) {
      await pool.query('INSERT INTO profiles (id, display_name, email) VALUES ($1, $2, $3)', [
        id,
        id === person ? 'Eva' : id === admin ? 'Ada' : 'Jemand',
        `${id}@example.org`,
      ]);
    }
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM support_chats');
    createNotification.mockClear();
    createNotificationsForUsers.mockClear();
    markGroupAsRead.mockClear();
  });

  it('creates one chat per person and keeps every message in it', async () => {
    await sendUserMessage({ id: person, name: 'Eva' }, { message: 'Erste Frage' });
    await sendUserMessage({ id: person, name: 'Eva' }, { message: 'Noch etwas' });

    const chats = await pool.query('SELECT id FROM support_chats WHERE user_id = $1', [person]);
    expect(chats.rowCount).toBe(1);
    expect((await readOwnChat(person)).map((m) => m.body)).toEqual(['Erste Frage', 'Noch etwas']);
    expect(await countUnansweredChats()).toBe(1);
  });

  it('notifies the admins once per unread burst, and again once they have read', async () => {
    const eva = { id: person, name: 'Eva' };
    await sendUserMessage(eva, { message: 'Eins' });
    await sendUserMessage(eva, { message: 'Zwei' });
    await sendUserMessage(eva, { message: 'Drei' });
    await settle();
    expect(createNotificationsForUsers).toHaveBeenCalledTimes(1);
    const [ids, params] = createNotificationsForUsers.mock.calls[0]!;
    expect(ids).toEqual([admin, envAdmin]);
    expect(params).toMatchObject({ type: 'support_message', body: 'Eins' });

    const [summary] = await listChats();
    await readChatAsAdmin(admin, summary!.id);
    await sendUserMessage(eva, { message: 'Vier' });
    await settle();
    expect(createNotificationsForUsers).toHaveBeenCalledTimes(2);
  });

  it('marks the chat read for the admins and notifies the person once per reply burst', async () => {
    await sendUserMessage({ id: person, name: 'Eva' }, { message: 'Hilfe?' });
    const [summary] = await listChats();
    expect(summary).toMatchObject({ userName: 'Eva', unanswered: true, unread: true });

    const opened = await readChatAsAdmin(admin, summary!.id);
    expect(opened?.messages[0]).toMatchObject({ body: 'Hilfe?', role: 'user' });
    expect((await listChats())[0]).toMatchObject({ unanswered: true, unread: false });

    const ada = { id: admin, name: 'Ada' };
    await replyAsAdmin(ada, summary!.id, 'Gern!');
    await replyAsAdmin(ada, summary!.id, 'Und noch ein Tipp.');
    await settle();
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification.mock.calls[0]![0]).toMatchObject({
      userId: person,
      type: 'support_reply',
      actionUrl: '/?support=1',
    });
    expect(await countUnreadReplies(person)).toBe(2);
    expect(await countUnansweredChats()).toBe(0);

    // The person sees the support, never the admin's name.
    const own = await readOwnChat(person);
    expect(own.at(-1)).toMatchObject({ role: 'admin', senderName: null, pageContext: null });
    expect(await countUnreadReplies(person)).toBe(0);
    expect(markGroupAsRead).toHaveBeenCalledWith(`support:${summary!.id}`, person);
  });

  it('shows the screenshot only to its own person and keeps the page for the admins', async () => {
    const msg = await sendUserMessage(
      { id: person, name: 'Eva' },
      { message: 'Siehe Bild', pageContext: ctx, screenshot: JPEG }
    );
    expect(msg.attachmentId).not.toBeNull();
    expect(await ownAttachment(person, msg.attachmentId!)).toMatchObject({ mime: 'image/jpeg' });
    expect(await ownAttachment(other, msg.attachmentId!)).toBeNull();

    const [summary] = await listChats();
    const opened = await readChatAsAdmin(admin, summary!.id);
    expect(opened?.messages[0]?.pageContext?.pathname).toBe('/chat');
  });

  it('drops a screenshot that is not an image', async () => {
    const msg = await sendUserMessage(
      { id: person, name: 'Eva' },
      { message: 'Kein Bild', screenshot: 'data:text/html;base64,PGgxPkhpPC9oMT4=' }
    );
    expect(msg.attachmentId).toBeNull();
  });

  it('removes chat, messages and screenshots with the profile', async () => {
    const gone = randomUUID();
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [gone, 'Weg']);
    await sendUserMessage({ id: gone, name: 'Weg' }, { message: 'Hallo', screenshot: JPEG });
    await pool.query('DELETE FROM profiles WHERE id = $1', [gone]);

    const left = await pool.query(
      `SELECT (SELECT count(*) FROM support_chats WHERE user_id = $1)::int AS chats,
              (SELECT count(*) FROM support_attachments)::int AS attachments`,
      [gone]
    );
    expect(left.rows[0]).toEqual({ chats: 0, attachments: 0 });
  });
});
