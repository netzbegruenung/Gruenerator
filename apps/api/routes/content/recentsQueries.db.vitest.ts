/**
 * „Zuletzt" against a real PostgreSQL: the statement is assembled from arms,
 * which neither TypeScript nor `sqlPrepare.db.vitest.ts` checks.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => ({
    ensureInitialized: async () => {},
    query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
      (await pool.query<Record<string, unknown>>(text, params)).rows,
  }),
}));

const qdrant = vi.hoisted(() => ({ list: vi.fn(async (): Promise<unknown[]> => []) }));
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    getUserNotebookCollectionsLight = qdrant.list;
  },
}));

// Reads through its own Drizzle pool, not the one of this test.
vi.mock('../../services/usage/ItemUsageService.js', () => ({
  getUsageMap: async () => new Map(),
}));

const { listRecents } = await import('./recentsQueries.js');
const { threadHasSharepicSql } = await import('../../services/groups/projectThreadScope.js');

const owner = randomUUID();
const stranger = randomUUID();
const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}T10:00:00.000Z`;

async function newDoc(
  title: string,
  subtype: string,
  date: string,
  { by = owner, trashed = false }: { by?: string; trashed?: boolean } = {}
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO collaborative_documents
       (title, created_by, last_edited_by, document_subtype, is_public, is_deleted, deleted_at, updated_at)
     VALUES ($1, $2, $2, $3, false, $4, CASE WHEN $4 THEN NOW() END, $5) RETURNING id`,
    [title, by, subtype, trashed, date]
  );
  const id = rows[0]!.id;
  if (subtype === 'canvas') {
    await pool.query(
      `INSERT INTO canvas_documents (document_id, template_type, format, page_count)
       VALUES ($1, 'freeform', 'post-portrait', 1)`,
      [id]
    );
  }
  return id;
}

async function newChat(title: string, date: string, tool: string | null): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO chat_threads (user_id, title, updated_at) VALUES ($1, $2, $3) RETURNING id`,
    [owner, title, date]
  );
  const id = rows[0]!.id;
  const results = tool
    ? { toolCalls: [{ toolName: tool, result: { variants: [{ id: 'v1' }] } }] }
    : { toolCalls: [{ toolName: 'sharepic', result: { error: 'x' } }] };
  await pool.query(
    `INSERT INTO chat_messages (thread_id, role, content, tool_results) VALUES ($1, 'assistant', '', $2)`,
    [id, JSON.stringify(results)]
  );
  await pool.query('UPDATE chat_threads SET updated_at = $2 WHERE id = $1', [id, date]);
  return id;
}

const titles = async (query: Parameters<typeof listRecents>[1] = {}) =>
  (await listRecents(owner, query)).items.map((item) => item.title);

describe.skipIf(!url)('listRecents gegen Postgres', () => {
  const dbName = `recents_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  let chatSharepic: string;

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [owner, stranger]) {
      await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [id, 'Ada']);
    }
    await newDoc('Antrag', 'docs', day(1));
    await newDoc('Kampagne', 'boards', day(2));
    await newDoc('Plakat', 'canvas', day(3));
    await newDoc('Haushalt', 'sheets', day(4));
    await newDoc('Folien', 'presentations', day(4));
    await newDoc('Gelöscht', 'docs', day(5), { trashed: true });
    await newDoc('Fremd', 'docs', day(5), { by: stranger });
    await newChat('Nur Text', day(6), null);
    const chat = await newChat('Mit Sharepic', day(7), 'sharepic');
    await newChat('Überarbeitet', day(8), 'edit_sharepic');
    chatSharepic = await newDoc('Aus dem Chat', 'canvas', day(9));
    await pool.query(
      `INSERT INTO chat_thread_canvases (thread_id, variant_id, canvas_id, canvas_type)
       VALUES ($1, 'v1', $2, 'freeform')`,
      [chat, chatSharepic]
    );
    await pool.query(
      `INSERT INTO subtitler_projects (user_id, title, status, video_path, video_filename, video_size, subtitled_video_path, last_edited_at)
       VALUES ($1, 'Reel', 'exported', 'a', 'a.mp4', 1, 'b', $2)`,
      [owner, day(5)]
    );
  }, 120_000);

  beforeEach(() => {
    qdrant.list.mockResolvedValue([
      {
        id: 'nb-1',
        name: 'Verkehr',
        slug_suffix: 'abc234',
        updated_at: day(2).replace('10', '11'),
      },
    ]);
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('mixes the formats by date and leaves out the rest', async () => {
    expect(await titles()).toEqual(['Reel', 'Plakat', 'Verkehr', 'Kampagne', 'Antrag']);
  });

  it('pages without gaps or repeats, across both stores', async () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listRecents(owner, { limit: '2', cursor });
      seen.push(...page.items.map((item) => item.title));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual(['Reel', 'Plakat', 'Verkehr', 'Kampagne', 'Antrag']);
  });

  it('narrows to one format; Sharepics include the chats they were made in', async () => {
    expect(await titles({ typ: 'doc' })).toEqual(['Antrag']);
    expect(await titles({ typ: 'board' })).toEqual(['Kampagne']);
    expect(await titles({ typ: 'video' })).toEqual(['Reel']);
    expect(await titles({ typ: 'notebook' })).toEqual(['Verkehr']);
    expect(await titles({ typ: 'sharepic' })).toEqual(['Überarbeitet', 'Mit Sharepic', 'Plakat']);
  });

  it('lists a chat sharepic on its own once it was opened', async () => {
    await pool.query(
      `INSERT INTO user_item_usage (user_id, item_type, item_id, use_count, last_used_at)
       VALUES ($1, 'canvas', $2, 1, $3)`,
      [owner, chatSharepic, day(10)]
    );
    const [first] = (await listRecents(owner, {})).items;
    expect(first).toMatchObject({ kind: 'sharepic', id: chatSharepic, date: day(10) });
    await pool.query('DELETE FROM user_item_usage WHERE item_id = $1', [chatSharepic]);
  });

  it('still answers when the notebook store is down, and says so', async () => {
    qdrant.list.mockRejectedValue(new Error('qdrant down'));
    const page = await listRecents(owner, {});
    expect(page.notebooksMissing).toBe(true);
    expect(page.items).toHaveLength(4);
  });

  it('rejects a broken cursor', async () => {
    await expect(listRecents(owner, { cursor: 'kaputt' })).rejects.toThrow();
  });

  it('answers the sharepic mark from the partial index', async () => {
    const client = await pool.connect();
    try {
      await client.query('SET enable_seqscan = off');
      const { rows } = await client.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN SELECT ${threadHasSharepicSql('t')} FROM chat_threads t`
      );
      expect(rows.map((r) => r['QUERY PLAN']).join('\n')).toContain('idx_chat_messages_sharepic');
    } finally {
      client.release();
    }
  });
});
