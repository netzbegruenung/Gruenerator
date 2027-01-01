/**
 * Copying a chat against a real PostgreSQL: what comes along up to an answer,
 * and that two chats can share an attachment's Qdrant chunks without one of
 * them taking the chunks away from the other.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` and creates its own database.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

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

vi.mock(
  '../../../database/services/PostgresService/PostgresService.js',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getPostgresInstance: () => adapter,
  })
);
vi.mock('../../../services/chat/threadRecallEmbeddingService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  deleteThreadRecallPoint: vi.fn(async () => undefined),
  upsertThreadRecallPoint: vi.fn(async () => undefined),
}));

/** The chunks in Qdrant: document id → `deleted_at` stamp; missing = deleted. */
const chunks = new Map<string, string | null>();
vi.mock(
  '../../../services/document-services/DocumentSearchService/DocumentSearchService.js',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getQdrantDocumentService: () => ({
      setDocumentVectorsDeletedAt: async (id: string, _user: string, at: string | null) => {
        if (chunks.has(id)) chunks.set(id, at);
      },
      deleteDocumentVectors: async (id: string) => {
        chunks.delete(id);
      },
    }),
  })
);

const { forkThread } = await import('./threadForkService.js');
const { trashThread, restoreThread, purgeThread, purgeDocThread } =
  await import('./threadTrashService.js');
const { deleteAttachmentVectors } = await import('./attachmentPersistenceService.js');

const A = randomUUID();
const B = randomUUID();

const one = async <T extends pg.QueryResultRow>(sql: string, params: unknown[]): Promise<T> =>
  (await pool.query<T>(sql, params)).rows[0]!;

/** Four turns' rows, one minute apart: user 0, answer 1, user 2, answer 3. */
async function chat(columns: Record<string, unknown> = {}): Promise<{ id: string; m: string[] }> {
  const cols = { user_id: A, title: 'Radwege', agent_id: 'gruenerator-universal', ...columns };
  const names = Object.keys(cols);
  const { id } = await one<{ id: string }>(
    `INSERT INTO chat_threads (${names.join(', ')})
     VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(cols)
  );
  const m: string[] = [];
  for (const [i, text] of ['Frage 1', 'Antwort 1', 'Frage 2', 'Antwort 2'].entries()) {
    const row = await one<{ id: string }>(
      `INSERT INTO chat_messages (thread_id, role, user_id, content, created_at)
       VALUES ($1, $2, $3, $4, now() - interval '1 hour' + make_interval(mins => $5)) RETURNING id`,
      [id, i % 2 === 0 ? 'user' : 'assistant', A, text, i]
    );
    m.push(row.id);
  }
  return { id, m };
}

async function attach(
  threadId: string,
  name: string,
  opts: { messageId?: string; minute?: number; documentId?: string; userId?: string } = {}
): Promise<string> {
  if (opts.documentId) chunks.set(opts.documentId, null);
  const row = await one<{ id: string }>(
    `INSERT INTO chat_thread_attachments
       (thread_id, message_id, user_id, name, mime_type, size_bytes, extracted_text, file_data,
        document_id, content_hash, created_at)
     VALUES ($1, $2, $3, $4, 'application/pdf', 3, 'Text', 'Ynl0ZXM=', $5, md5($4),
             now() - interval '1 hour' + make_interval(secs => $6)) RETURNING id`,
    [
      threadId,
      opts.messageId ?? null,
      opts.userId ?? A,
      name,
      opts.documentId ?? null,
      (opts.minute ?? 0) * 60,
    ]
  );
  return row.id;
}

const fork = (sourceThreadId: string, over: Partial<Parameters<typeof forkThread>[0]> = {}) =>
  forkThread({
    sourceThreadId,
    userId: A,
    ownChat: true,
    title: 'Kopie von Radwege',
    upToMessageId: null,
    ...over,
  });

const texts = async (id: string) =>
  (
    await pool.query<{ content: string }>(
      'SELECT content FROM chat_messages WHERE thread_id = $1 ORDER BY created_at',
      [id]
    )
  ).rows.map((r) => r.content);

const files = async (id: string) =>
  (
    await pool.query<{ name: string; content: string | null; document_id: string | null }>(
      `SELECT a.name, m.content, a.document_id FROM chat_thread_attachments a
         LEFT JOIN chat_messages m ON m.id = a.message_id AND m.thread_id = a.thread_id
        WHERE a.thread_id = $1 ORDER BY a.name`,
      [id]
    )
  ).rows;

describe.skipIf(!url)('threadForkService gegen Postgres', () => {
  const dbName = `threadfork_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [A, B]) {
      await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [id, id]);
    }
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(() => chunks.clear());

  describe('up to an answer', () => {
    it('copies the messages up to and including it and leaves the original alone', async () => {
      const { id, m } = await chat();
      const copy = await fork(id, { upToMessageId: m[1]! });
      expect(await texts(copy!.id)).toEqual(['Frage 1', 'Antwort 1']);
      expect(await texts(id)).toEqual(['Frage 1', 'Antwort 1', 'Frage 2', 'Antwort 2']);
    });

    it('copies everything without an anchor', async () => {
      const { id } = await chat();
      expect(await texts((await fork(id))!.id)).toHaveLength(4);
    });

    it('copies nothing for an answer that is not in this chat', async () => {
      const { id } = await chat();
      const other = await chat();
      const before = await one<{ n: number }>('SELECT count(*)::int AS n FROM chat_threads', []);
      expect(await fork(id, { upToMessageId: other.m[1]! })).toBeNull();
      expect(await fork(id, { upToMessageId: randomUUID() })).toBeNull();
      expect(await one('SELECT count(*)::int AS n FROM chat_threads', [])).toEqual(before);
    });

    it.each([
      ['temporary', { is_temporary: true }],
      ['friend', { friend_id: 'social' }],
      ['trashed', { deleted_at: new Date() }],
    ])('never copies a %s chat', async (_label, columns) => {
      const { id } = await chat(columns);
      expect(await fork(id)).toBeNull();
    });
  });

  describe('attachments', () => {
    it('come along up to the answer, tied to the copied message', async () => {
      const { id, m } = await chat();
      const doc = randomUUID();
      await attach(id, 'a-erste.pdf', { messageId: m[0]!, documentId: doc });
      await attach(id, 'b-ohne-nachricht.pdf', { minute: 1.5 });
      await attach(id, 'c-zweite.pdf', { messageId: m[2]!, minute: 2 });
      await attach(id, 'd-spaeter.pdf', { minute: 2.5 });

      const copy = await fork(id, { upToMessageId: m[1]! });
      expect(await files(copy!.id)).toEqual([
        { name: 'a-erste.pdf', content: 'Frage 1', document_id: doc },
        { name: 'b-ohne-nachricht.pdf', content: null, document_id: null },
      ]);
      expect(await files(id)).toHaveLength(4);
      expect(await files((await fork(id))!.id)).toHaveLength(4);
    });

    it("stay behind when it is someone else's chat, like project and settings", async () => {
      const { id, m } = await chat({ custom_system_prompt: 'geheim' });
      await attach(id, 'a.pdf', { messageId: m[0]! });
      const copy = await fork(id, { userId: B, ownChat: false });
      expect(await files(copy!.id)).toEqual([]);
      expect(
        await one('SELECT user_id, group_id, custom_system_prompt FROM chat_threads WHERE id=$1', [
          copy!.id,
        ])
      ).toEqual({ user_id: B, group_id: null, custom_system_prompt: null });
    });
  });

  it('keeps settings and kept_at of an own chat, but no share and no compaction', async () => {
    const keptAt = new Date('2026-12-01T10:00:00Z');
    const { id } = await chat({
      custom_system_prompt: 'Kurz',
      kept_at: keptAt,
      share_mode: 'authenticated',
      compaction_summary: 'x',
      holds_private_content: true,
    });
    expect(
      await one(
        `SELECT custom_system_prompt, kept_at, share_mode, compaction_summary, created_via,
                holds_private_content
           FROM chat_threads WHERE id = $1`,
        [(await fork(id))!.id]
      )
    ).toEqual({
      custom_system_prompt: 'Kurz',
      kept_at: keptAt,
      share_mode: 'private',
      compaction_summary: null,
      created_via: 'copy',
      holds_private_content: true,
    });
  });

  it('stays in the project only while the person is an active member', async () => {
    const { id: groupId } = await one<{ id: string }>(
      `INSERT INTO groups (name, created_by) VALUES ('Projekt', $1) RETURNING id`,
      [B]
    );
    await pool.query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active) VALUES ($1, $2, 'member', true)`,
      [groupId, A]
    );
    const { id } = await chat({ group_id: groupId });
    const home = async (threadId: string) =>
      (
        await one<{ group_id: string | null }>('SELECT group_id FROM chat_threads WHERE id = $1', [
          threadId,
        ])
      ).group_id;
    expect(await home((await fork(id))!.id)).toBe(groupId);

    await pool.query('UPDATE group_memberships SET is_active = false WHERE group_id = $1', [
      groupId,
    ]);
    expect(await home((await fork(id))!.id)).toBeNull();
  });

  describe('chunks shared by two chats', () => {
    async function pair() {
      const doc = randomUUID();
      const { id, m } = await chat();
      await attach(id, 'gross.pdf', { messageId: m[0]!, documentId: doc });
      return { doc, original: id, copy: (await fork(id))!.id };
    }

    it('trashing one leaves them searchable for the other; trashing both hides them', async () => {
      const { doc, original, copy } = await pair();
      await trashThread(original, A);
      expect(chunks.get(doc)).toBeNull();
      await trashThread(copy, A);
      expect(chunks.get(doc)).toEqual(expect.any(String));
      await restoreThread(original, A);
      expect(chunks.get(doc)).toBeNull();
    });

    it('purging one keeps them until the last chat is purged', async () => {
      const { doc, original, copy } = await pair();
      await trashThread(original, A);
      await purgeThread(original, null);
      expect(chunks.get(doc)).toBeNull();
      await trashThread(copy, A);
      await purgeThread(copy, null);
      expect(chunks.has(doc)).toBe(false);
    });

    it('a purge inside an open transaction does not mistake its own row for another chat', async () => {
      const doc = randomUUID();
      const { id } = await chat();
      await attach(id, 'gross.pdf', { documentId: doc });
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await purgeDocThread(
          id,
          async <T>(sql: string, params?: unknown[]) =>
            (await client.query(sql, params)).rows as T[]
        );
        expect(chunks.has(doc)).toBe(false);
        await client.query('COMMIT');
      } finally {
        client.release();
      }
    });

    it('deleting the file in one chat hides them when the other is in the Papierkorb', async () => {
      const { doc, original, copy } = await pair();
      await trashThread(copy, A);
      await pool.query('DELETE FROM chat_thread_attachments WHERE thread_id = $1', [original]);
      await deleteAttachmentVectors(original, [{ documentId: doc, userId: A }]);
      expect(chunks.get(doc)).toEqual(expect.any(String));
      await restoreThread(copy, A);
      expect(chunks.get(doc)).toBeNull();
    });
  });
});
