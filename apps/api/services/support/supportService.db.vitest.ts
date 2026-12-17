/**
 * Support gegen ein echtes PostgreSQL: ein Thread je Anliegen mit Titel und
 * Status, Lesestände, die Bündelung der Benachrichtigungen (eine je
 * ungelesener Folge), der Screenshot nur für die eigene Person und die Kaskade
 * beim Löschen des Profils.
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

const postGithubIssue = vi.hoisted(() =>
  vi.fn(async (_input: { title: string; body: string; labels: string[] }) => ({
    number: 42,
    url: 'https://github.com/netzbegruenung/Gruenerator/issues/42',
  }))
);
vi.mock('./githubIssues.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  postGithubIssue,
}));

const {
  countUnansweredThreads,
  createIssueForThread,
  countUnreadReplies,
  createThread,
  InvalidScreenshotError,
  listOwnThreads,
  listThreads,
  ownAttachment,
  readOwnThread,
  readThreadAsAdmin,
  replyAsAdmin,
  sendUserMessage,
  setOwnThreadStatus,
  setThreadStatusAsAdmin,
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

describe.skipIf(!url)('Support (supportService)', () => {
  const dbName = `support_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  const eva = { id: person, name: 'Eva' };
  const ada = { id: admin, name: 'Ada' };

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
    await pool.query('DELETE FROM support_threads');
    createNotification.mockClear();
    createNotificationsForUsers.mockClear();
    markGroupAsRead.mockClear();
  });

  it('opens one thread per problem, titled with the start of its first message', async () => {
    const long = `Der Export bricht ab ${'und zwar immer wieder '.repeat(8)}`;
    const first = await createThread(eva, { message: long });
    const second = await createThread(eva, { message: 'Zweites Problem' });
    await sendUserMessage(eva, first.thread.id, { message: 'Noch etwas' });

    expect(first.thread.title.length).toBeLessThanOrEqual(80);
    expect(first.thread.title.startsWith('Der Export bricht ab')).toBe(true);
    expect((await listOwnThreads(person)).map((t) => t.id).sort()).toEqual(
      [first.thread.id, second.thread.id].sort()
    );
    const opened = await readOwnThread(person, first.thread.id);
    expect(opened?.messages.map((m) => m.body)).toEqual([long, 'Noch etwas']);
    expect(await countUnansweredThreads()).toBe(2);
  });

  it('shows no github issue on a fresh thread', async () => {
    const { thread } = await createThread(eva, { message: 'Ohne Issue' });
    const opened = await readThreadAsAdmin(admin, thread.id);
    expect(opened?.thread.githubIssue).toBeNull();
    expect(typeof opened?.issueToolEnabled).toBe('boolean');
  });

  it('creates exactly one issue when two admins click at once', async () => {
    const { thread } = await createThread(eva, { message: 'Export hängt, Eva' });
    postGithubIssue.mockClear();
    const input = {
      kind: 'bug' as const,
      title: 'Export hangs',
      body: 'Eva says hi',
      area: 'web' as const,
    };
    const results = await Promise.all([
      createIssueForThread(thread.id, input),
      createIssueForThread(thread.id, input),
    ]);
    expect(results.map((r) => r.kind).sort()).toEqual(['created', 'exists']);
    expect(postGithubIssue).toHaveBeenCalledTimes(1);
    const sent = postGithubIssue.mock.calls[0]![0];
    expect(sent.body).not.toContain('Eva');
    expect(sent.labels).toEqual(['support', 'bug', 'area: web']);
    const opened = await readThreadAsAdmin(admin, thread.id);
    expect(opened?.thread.githubIssue).toEqual({
      number: 42,
      url: 'https://github.com/netzbegruenung/Gruenerator/issues/42',
    });
  });

  it('releases the reservation when GitHub rejects the issue', async () => {
    const { thread } = await createThread(eva, { message: 'Noch ein Fehler' });
    postGithubIssue.mockRejectedValueOnce(new Error('422'));
    const input = { kind: 'bug' as const, title: 'T', body: 'B', area: 'web' as const };
    await expect(createIssueForThread(thread.id, input)).rejects.toThrow('422');
    const { rows } = await pool.query(
      'SELECT github_issue_pending_at, github_issue_number FROM support_threads WHERE id = $1',
      [thread.id]
    );
    expect(rows[0]).toEqual({ github_issue_pending_at: null, github_issue_number: null });
    expect((await createIssueForThread(thread.id, input)).kind).toBe('created');
  });

  it('retries storing the issue when the first write fails', async () => {
    const { thread } = await createThread(eva, { message: 'DB wackelt' });
    const input = { kind: 'bug' as const, title: 'T', body: 'B', area: 'web' as const };
    await pool.query(`
      CREATE SEQUENCE test_fail_issue_write;
      CREATE FUNCTION test_fail_issue_write() RETURNS trigger AS $$
      BEGIN
        -- nextval survives the rollback of the failed statement.
        IF NEW.github_issue_number IS NOT NULL AND nextval('test_fail_issue_write') = 1 THEN
          RAISE EXCEPTION 'transient';
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql;
      CREATE TRIGGER test_fail_issue_write BEFORE UPDATE ON support_threads
        FOR EACH ROW EXECUTE FUNCTION test_fail_issue_write();
    `);
    try {
      expect((await createIssueForThread(thread.id, input)).kind).toBe('created');
    } finally {
      await pool.query(`
        DROP TRIGGER test_fail_issue_write ON support_threads;
        DROP FUNCTION test_fail_issue_write();
        DROP SEQUENCE test_fail_issue_write;
      `);
    }
    const { rows } = await pool.query(
      'SELECT github_issue_pending_at, github_issue_number FROM support_threads WHERE id = $1',
      [thread.id]
    );
    expect(rows[0]).toEqual({ github_issue_pending_at: null, github_issue_number: 42 });
  });

  it('frees a reservation left behind by a crash after a minute', async () => {
    const { thread } = await createThread(eva, { message: 'Hängt fest' });
    const input = { kind: 'bug' as const, title: 'T', body: 'B', area: 'web' as const };
    await pool.query(
      "UPDATE support_threads SET github_issue_pending_at = now() - interval '5 seconds' WHERE id = $1",
      [thread.id]
    );
    expect((await createIssueForThread(thread.id, input)).kind).toBe('exists');
    await pool.query(
      "UPDATE support_threads SET github_issue_pending_at = now() - interval '2 minutes' WHERE id = $1",
      [thread.id]
    );
    expect((await createIssueForThread(thread.id, input)).kind).toBe('created');
  });

  it('reports not_found for an unknown thread', async () => {
    const input = { kind: 'bug' as const, title: 'T', body: 'B', area: 'web' as const };
    expect((await createIssueForThread(randomUUID(), input)).kind).toBe('not_found');
  });

  it('keeps foreign threads closed to the person', async () => {
    const { thread } = await createThread(eva, { message: 'Meins' });
    expect(await readOwnThread(other, thread.id)).toBeNull();
    expect(
      await sendUserMessage({ id: other, name: null }, thread.id, { message: 'x' })
    ).toBeNull();
    expect(await setOwnThreadStatus(other, thread.id, 'resolved')).toBeNull();
    expect(await listOwnThreads(other)).toEqual([]);
  });

  it('notifies the admins once per unread burst, and again once they have read', async () => {
    const { thread } = await createThread(eva, { message: 'Eins' });
    await sendUserMessage(eva, thread.id, { message: 'Zwei' });
    await sendUserMessage(eva, thread.id, { message: 'Drei' });
    await settle();
    expect(createNotificationsForUsers).toHaveBeenCalledTimes(1);
    const [ids, params] = createNotificationsForUsers.mock.calls[0]!;
    expect(ids).toEqual([admin, envAdmin]);
    expect(params).toMatchObject({
      type: 'support_message',
      body: 'Eins',
      actionUrl: `/admin/support/${thread.id}`,
    });

    await readThreadAsAdmin(admin, thread.id);
    await sendUserMessage(eva, thread.id, { message: 'Vier' });
    await settle();
    expect(createNotificationsForUsers).toHaveBeenCalledTimes(2);
  });

  it('marks the thread read for the admins and notifies the person once per reply burst', async () => {
    const { thread } = await createThread(eva, { message: 'Hilfe?' });
    const [summary] = await listThreads('open');
    expect(summary).toMatchObject({
      id: thread.id,
      userName: 'Eva',
      unanswered: true,
      unread: true,
    });

    const opened = await readThreadAsAdmin(admin, thread.id);
    expect(opened?.messages[0]).toMatchObject({ body: 'Hilfe?', role: 'user' });
    expect((await listThreads('open'))[0]).toMatchObject({ unanswered: true, unread: false });

    await replyAsAdmin(ada, thread.id, 'Gern!');
    await replyAsAdmin(ada, thread.id, 'Und noch ein Tipp.');
    await settle();
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification.mock.calls[0]![0]).toMatchObject({
      userId: person,
      type: 'support_reply',
      actionUrl: `/?support=${thread.id}`,
    });
    expect(await countUnreadReplies(person)).toBe(2);
    expect((await listOwnThreads(person))[0]).toMatchObject({ unread: true });
    expect(await countUnansweredThreads()).toBe(0);

    // The person sees the support, never the admin's name.
    const own = await readOwnThread(person, thread.id);
    expect(own?.messages.at(-1)).toMatchObject({
      role: 'admin',
      senderName: null,
      pageContext: null,
    });
    expect(await countUnreadReplies(person)).toBe(0);
    expect(markGroupAsRead).toHaveBeenCalledWith(`support:${thread.id}`, person);
  });

  it('resolves from either side and reopens on a new message', async () => {
    const { thread } = await createThread(eva, { message: 'Geht nicht' });
    expect((await setOwnThreadStatus(person, thread.id, 'resolved'))?.status).toBe('resolved');
    expect(await listThreads('open')).toEqual([]);
    expect((await listThreads('resolved')).map((t) => t.id)).toEqual([thread.id]);
    expect(await countUnansweredThreads()).toBe(0);

    await sendUserMessage(eva, thread.id, { message: 'Doch noch nicht' });
    expect((await listThreads('open'))[0]).toMatchObject({ id: thread.id, status: 'open' });

    expect((await setThreadStatusAsAdmin(thread.id, 'resolved'))?.status).toBe('resolved');
    await replyAsAdmin(ada, thread.id, 'Melde dich gern wieder.');
    expect((await listOwnThreads(person))[0]).toMatchObject({ status: 'open' });
  });

  it('shows the screenshot only to its own person and keeps the page for the admins', async () => {
    const { thread, message } = await createThread(eva, {
      message: 'Siehe Bild',
      pageContext: ctx,
      screenshot: JPEG,
    });
    expect(message.attachmentId).not.toBeNull();
    expect(await ownAttachment(person, message.attachmentId!)).toMatchObject({
      mime: 'image/jpeg',
    });
    expect(await ownAttachment(other, message.attachmentId!)).toBeNull();

    const opened = await readThreadAsAdmin(admin, thread.id);
    expect(opened?.messages[0]?.pageContext?.pathname).toBe('/chat');
  });

  // Rejected, not dropped: a silently missing screenshot looked like none was sent.
  it('rejects a screenshot that is not an image and stores nothing', async () => {
    const before = await listOwnThreads(eva.id);
    await expect(
      createThread(eva, {
        message: 'Kein Bild',
        screenshot: 'data:text/html;base64,PGgxPkhpPC9oMT4=',
      })
    ).rejects.toBeInstanceOf(InvalidScreenshotError);
    expect(await listOwnThreads(eva.id)).toHaveLength(before.length);
  });

  it('removes threads, messages and screenshots with the profile', async () => {
    const gone = randomUUID();
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [gone, 'Weg']);
    await createThread({ id: gone, name: 'Weg' }, { message: 'Hallo', screenshot: JPEG });
    await pool.query('DELETE FROM profiles WHERE id = $1', [gone]);

    const left = await pool.query(
      `SELECT (SELECT count(*) FROM support_threads WHERE user_id = $1)::int AS threads,
              (SELECT count(*) FROM support_attachments)::int AS attachments`,
      [gone]
    );
    expect(left.rows[0]).toEqual({ threads: 0, attachments: 0 });
  });
});
