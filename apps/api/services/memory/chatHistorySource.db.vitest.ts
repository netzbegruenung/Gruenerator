/**
 * „Aus meinen Chats" reads only the person's own private, living, unfiled
 * chats — checked against a real PostgreSQL, one case per exclusion.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` and creates its own database
 * like `entityCommentsService.db.vitest.ts`.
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
  exec: async (text: string, params?: unknown[]) => {
    const res = await pool.query(text, params);
    return { changes: res.rowCount ?? 0 };
  },
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const { fetchRecentTypedMessages } = await import('./chatHistorySource.js');

const person = randomUUID();
const other = randomUUID();

interface ThreadOpts {
  owner?: string;
  columns?: Record<string, unknown>;
  updatedAt?: Date;
}

/** A thread with one user message whose text names the case. */
async function thread(label: string, opts: ThreadOpts = {}): Promise<string> {
  const cols = { user_id: opts.owner ?? person, ...(opts.columns ?? {}) };
  const names = Object.keys(cols);
  const values = Object.values(cols);
  const res = await pool.query<{ id: string }>(
    `INSERT INTO chat_threads (${names.join(', ')}, updated_at)
     VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')}, $${names.length + 1})
     RETURNING id`,
    [...values, opts.updatedAt ?? new Date()]
  );
  const id = res.rows[0]!.id;
  await pool.query(
    `INSERT INTO chat_messages (thread_id, role, user_id, content) VALUES ($1, 'user', $2, $3)`,
    [id, cols.user_id, label]
  );
  return id;
}

const texts = async (): Promise<string[]> =>
  (await fetchRecentTypedMessages(person)).map((r) => r.content ?? '');

describe.skipIf(!url)('chatHistorySource.fetchRecentTypedMessages', () => {
  const dbName = `chat_history_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  let groupId: string;

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const [id, name] of [
      [person, 'Anna'],
      [other, 'Ben'],
    ] as const) {
      await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [id, name]);
    }
    const g = await pool.query<{ id: string }>(
      `INSERT INTO groups (name, created_by) VALUES ('Projekt', $1) RETURNING id`,
      [person]
    );
    groupId = g.rows[0]!.id;
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM group_content_shares');
    await pool.query('DELETE FROM chat_messages');
    await pool.query('DELETE FROM chat_threads');
  });

  it('reads a private chat', async () => {
    await thread('privat');
    expect(await texts()).toEqual(['privat']);
  });

  it.each([
    ['trashed', { deleted_at: new Date() }],
    ['temporary', { is_temporary: true }],
    ['friend', { friend_id: 'social' }],
    ['doc', { doc_id: randomUUID() }],
    ['link-shared', { share_mode: 'authenticated' }],
    ['public', { is_public: true }],
    ['with permissions', { permissions: { read: true } }],
  ])('leaves out a %s chat', async (label, columns) => {
    await thread('privat');
    await thread(label, { columns });
    expect(await texts()).toEqual(['privat']);
  });

  it('reads a kept „Temporärer Chat" only from the moment it was kept', async () => {
    const id = await thread('vorher', { columns: { kept_at: new Date(Date.now() + 60_000) } });
    expect(await texts()).toEqual([]);
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, user_id, content, created_at)
       VALUES ($1, 'user', $2, 'nachher', now() + interval '2 minutes')`,
      [id, person]
    );
    expect(await texts()).toEqual(['nachher']);
  });

  it('counts for the review only own turns written with memory allowed', async () => {
    const { countReviewableTurns } =
      await import('../../routes/chat/streamStages/memoryReviewStage.js');
    const say = async (id: string, by: string | null, minutes: number): Promise<void> => {
      await pool.query(
        `INSERT INTO chat_messages (thread_id, role, user_id, content, created_at)
         VALUES ($1, 'user', $2, 'x', now() + ($3 || ' minutes')::interval)`,
        [id, by, String(minutes)]
      );
    };
    const kept = await thread('vorher', { columns: { kept_at: new Date(Date.now() + 60_000) } });
    expect(await countReviewableTurns(kept, person)).toBe(0);
    await say(kept, person, 2);
    expect(await countReviewableTurns(kept, person)).toBe(1);

    // A copy: the turns of somebody else end what may be read.
    const copy = await thread('meins');
    await say(copy, other, 1);
    expect(await countReviewableTurns(copy, person)).toBe(0);
    await say(copy, person, 2);
    await say(copy, person, 3);
    expect(await countReviewableTurns(copy, person)).toBe(2);
    await say(copy, null, 4);
    expect(await countReviewableTurns(copy, person)).toBe(0);
  });

  it.each([
    ['private', {}, false],
    ['document or board', { doc_id: randomUUID() }, true],
    // One website chat per person, nobody else reads it.
    ['website', { site_id: randomUUID() }, false],
    ['link-shared', { share_mode: 'authenticated' }, true],
    ['public', { is_public: true }, true],
    ['opened to named people', { permissions: { read: true } }, true],
    ['trashed', { deleted_at: new Date() }, true],
  ])('tells whether others may read a chat: %s', async (label, columns, shared) => {
    const { isSharedThread } = await import('../../routes/chat/streamStages/memoryReviewStage.js');
    expect(await isSharedThread(await thread(label, { columns }))).toBe(shared);
  });

  it('counts a chat shared into a project, and one that does not exist, as shared', async () => {
    const { isSharedThread } = await import('../../routes/chat/streamStages/memoryReviewStage.js');
    const id = await thread('geteilt');
    await pool.query(
      `INSERT INTO group_content_shares (group_id, shared_by_user_id, content_type, content_id)
       VALUES ($1, $2, 'chat_threads', $3)`,
      [groupId, person, id]
    );
    expect(await isSharedThread(id)).toBe(true);
    expect(await isSharedThread(randomUUID())).toBe(true);
  });

  it('leaves out a project chat', async () => {
    await thread('privat');
    await thread('projekt', { columns: { group_id: groupId } });
    expect(await texts()).toEqual(['privat']);
  });

  it('leaves out a chat shared into a project', async () => {
    await thread('privat');
    const id = await thread('geteilt');
    await pool.query(
      `INSERT INTO group_content_shares (group_id, shared_by_user_id, content_type, content_id)
       VALUES ($1, $2, 'chat_threads', $3)`,
      [groupId, person, id]
    );
    expect(await texts()).toEqual(['privat']);
  });

  it("leaves out another person's chat", async () => {
    await thread('privat');
    await thread('fremd', { owner: other });
    expect(await texts()).toEqual(['privat']);
  });

  it('returns only user messages', async () => {
    const id = await thread('frage');
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, content) VALUES ($1, 'assistant', 'antwort')`,
      [id]
    );
    expect(await texts()).toEqual(['frage']);
  });

  it("leaves out someone else's messages in a chat that was shared before", async () => {
    const id = await thread('meins');
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, user_id, content) VALUES ($1, 'user', $2, 'fremd')`,
      [id, other]
    );
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, user_id, content) VALUES ($1, 'user', NULL, 'ohne autor')`,
      [id]
    );
    expect(await texts()).toEqual(['meins']);
  });

  it('reads at most the 50 most recent chats', async () => {
    const start = Date.now() - 1_000_000;
    for (let i = 0; i < 51; i++) {
      await thread(`chat-${i}`, { updatedAt: new Date(start + i * 1000) });
    }
    const got = await texts();
    expect(got).toHaveLength(50);
    expect(got).not.toContain('chat-0');
  });
});
