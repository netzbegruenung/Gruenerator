/**
 * `friend_community_posts` gegen ein echtes PostgreSQL: Einwilligung, fremde,
 * temporäre und Friend-Chats, Widerruf, Papierkorb, Kaskaden, Frist, Seiten.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests") und legt sich
 * dafür eine eigene Wegwerf-Datenbank an.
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
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const {
  captureCommunityPost,
  deleteCommunityPostsOf,
  listCommunityPosts,
  sweepCommunityPosts,
  PAGE_SIZE,
} = await import('./communityPosts.js');

describe.skipIf(!url)('friend_community_posts gegen Postgres', () => {
  const dbName = `communityposts_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  async function newUser(consent: boolean | null, old: boolean | null = null): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO profiles (id, email, friends_share_consent, sharepic_quality_consent)
       VALUES ($1, $2, $3, $4)`,
      [id, `${id}@example.invalid`, consent, old]
    );
    return id;
  }

  async function newThread(
    user: string,
    opts: { temporary?: boolean; friend?: string } = {}
  ): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, is_temporary, friend_id)
       VALUES ($1, 'P', $2, $3) RETURNING id`,
      [user, opts.temporary ?? false, opts.friend ?? null]
    );
    return rows[0]!.id;
  }

  async function newMessage(
    user: string,
    opts: {
      thread?: string;
      role?: string;
      content?: string;
      recipes?: Array<{ mention: string; title: string; source?: string }>;
    } = {}
  ): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO chat_messages (thread_id, role, user_id, content, tool_results)
       VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING id`,
      [
        opts.thread ?? (await newThread(user)),
        opts.role ?? 'assistant',
        user,
        opts.content ?? 'Hier ist dein Post: Mehr Bäume für alle!',
        JSON.stringify({
          recipesUsed: opts.recipes ?? [{ mention: 'instagram', title: 'Instagram' }],
        }),
      ]
    );
    return rows[0]!.id;
  }

  const capture = async (user: string, opts: Parameters<typeof newMessage>[1] = {}) =>
    captureCommunityPost({ userId: user, messageId: await newMessage(user, opts) });
  const count = async () =>
    Number(
      (await pool.query<{ n: string }>(`SELECT count(*) AS n FROM friend_community_posts`)).rows[0]!
        .n
    );
  const revoke = (user: string) =>
    pool.query(`UPDATE profiles SET friends_share_consent = false WHERE id = $1`, [user]);

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_community_posts`);
  });

  it('stores only with the Friends consent, never with the old one', async () => {
    expect(await capture(await newUser(true))).toBe('stored');
    expect(await capture(await newUser(null, true))).toBe('not_shareable');
    expect(await capture(await newUser(false, true))).toBe('not_shareable');
    expect(await count()).toBe(1);
  });

  it('skips temporary chats, Friend chats, the Papierkorb and other people', async () => {
    const user = await newUser(true);
    const other = await newUser(true);
    const trashed = await newThread(user);
    await pool.query(`UPDATE chat_threads SET deleted_at = NOW() WHERE id = $1`, [trashed]);
    for (const thread of [
      await newThread(user, { temporary: true }),
      await newThread(user, { friend: 'social' }),
      await newThread(other),
      trashed,
    ]) {
      expect(await capture(user, { thread })).toBe('not_shareable');
    }
    // A shared chat: the owner copies an answer another person asked for.
    const own = await newThread(user);
    const theirs = await newMessage(other, { thread: own });
    expect(await captureCommunityPost({ userId: user, messageId: theirs })).toBe('not_shareable');
    expect(await capture(user, { role: 'user' })).toBe('not_shareable');
    expect(await count()).toBe(0);
  });

  it('needs a shipped social recipe and no contact data', async () => {
    const user = await newUser(true);
    expect(await capture(user, { recipes: [] })).toBe('no_social_recipe');
    expect(
      await capture(user, {
        recipes: [{ mention: 'instagram', title: 'Meins', source: 'user' }],
      })
    ).toBe('no_social_recipe');
    expect(await capture(user, { content: 'Meldet euch: anna@example.org' })).toBe('contact_data');
    expect(await count()).toBe(0);
  });

  it('keeps one row when a post is copied twice', async () => {
    const user = await newUser(true);
    const messageId = await newMessage(user);
    expect(await captureCommunityPost({ userId: user, messageId })).toBe('stored');
    expect(await captureCommunityPost({ userId: user, messageId })).toBe('not_stored');
    expect(await count()).toBe(1);
  });

  it('a revocation committing while the INSERT runs wins', async () => {
    const user = await newUser(true);
    const revoker = await pool.connect();
    try {
      await revoker.query('BEGIN');
      await revoker.query(`UPDATE profiles SET friends_share_consent = false WHERE id = $1`, [
        user,
      ]);
      const pending = capture(user);
      for (let i = 0; i < 100; i++) {
        const waiting = await pool.query(
          `SELECT 1 FROM pg_stat_activity
           WHERE wait_event_type = 'Lock' AND query LIKE 'INSERT INTO friend_community_posts%'`
        );
        if (waiting.rowCount) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await revoker.query('COMMIT');
      expect(await pending).toBe('not_stored');
    } finally {
      revoker.release();
    }
    expect(await count()).toBe(0);
  });

  it('lists newest first without the person, and pages by cursor', async () => {
    const user = await newUser(true);
    for (let i = 0; i < PAGE_SIZE + 2; i++) await capture(user);
    const first = await listCommunityPosts(null);
    expect(first.items).toHaveLength(PAGE_SIZE);
    expect(JSON.stringify(first)).not.toContain(user);
    const second = await listCommunityPosts(first.nextCursor);
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const ids = new Set([...first.items, ...second.items].map((i) => i.messageId));
    expect(ids.size).toBe(PAGE_SIZE + 2);
  });

  it('hides a post whose chat is in the Papierkorb and drops it with the message', async () => {
    const user = await newUser(true);
    const thread = await newThread(user);
    await capture(user, { thread });
    await pool.query(`UPDATE chat_threads SET deleted_at = NOW() WHERE id = $1`, [thread]);
    expect((await listCommunityPosts(null)).items).toHaveLength(0);
    await pool.query(`DELETE FROM chat_messages WHERE thread_id = $1`, [thread]);
    expect(await count()).toBe(0);
  });

  it('deletes on revocation and with the account; the sweep catches the rest', async () => {
    const a = await newUser(true);
    const b = await newUser(true);
    const c = await newUser(true);
    for (const u of [a, a, b, c, c]) await capture(u);
    await revoke(a);
    expect(await deleteCommunityPostsOf(a)).toBe(2);
    await pool.query(`DELETE FROM profiles WHERE id = $1`, [b]);
    expect(await count()).toBe(2);
    await pool.query(
      `UPDATE friend_community_posts SET created_at = NOW() - INTERVAL '91 days'
       WHERE message_id = (SELECT message_id FROM friend_community_posts LIMIT 1)`
    );
    expect(await sweepCommunityPosts()).toBe(1);
    // A revocation whose delete failed.
    await revoke(c);
    expect((await listCommunityPosts(null)).items).toHaveLength(0);
    expect(await sweepCommunityPosts()).toBe(1);
  });
});
