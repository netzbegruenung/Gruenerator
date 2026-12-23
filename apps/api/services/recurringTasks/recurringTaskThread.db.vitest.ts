/**
 * Läufe im selben Chat (#6913) gegen ein echtes PostgreSQL: welcher Chat
 * fortgesetzt wird, was der zweite Lauf liest und wo sein Ergebnis landet.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests"); Modell, Redis
 * und Qdrant sind gemockt, Postgres nicht.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
vi.mock('../chat/threadRunLock.js', () => ({
  acquireThreadRun: async () => ({ release: async () => {} }),
}));
vi.mock('../chat/threadRecallEmbeddingService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  upsertThreadRecallPoint: vi.fn(async () => undefined),
}));
vi.mock('../notifications/NotificationService.js', () => ({
  createNotification: vi.fn(async () => null),
}));
vi.mock('../../middleware/requireAiConsent.js', () => ({ hasAiConsent: async () => true }));
vi.mock('../groups/projectRunContext.js', () => ({
  loadProjectRunContext: async () => ({ id: 'project' }),
}));
vi.mock('../ai/modelCostPolicyResolver.js', () => ({
  runWithUserModelCostPolicy: (_user: string, run: () => Promise<void>) => run(),
}));

const { runRecurringTask } = await import('./recurringTaskRunner.js');
const { createRecurringTask, getRecurringTaskRow, startManualRecurringRun, updateRecurringTask } =
  await import('./recurringTasksRepository.js');
const { createNotification } = await import('../notifications/NotificationService.js');

const OWNER = randomUUID();
const OTHER = randomUUID();

/** Run the task once; returns what the model was given. */
async function run(taskId: string, text: string) {
  const row = await getRecurringTaskRow(OWNER, taskId);
  const runId = await startManualRecurringRun(taskId);
  const runTurn = vi.fn(async (_params: Record<string, unknown>) => ({
    text,
    degraded: 'none' as const,
    degradedReason: null,
    steps: [],
    citations: [],
    sources: [],
    modelName: 'test',
  }));
  await runRecurringTask(row!, runId!, {
    runTurn: runTurn as never,
    verify: async () => ({ ok: true }),
  });
  return runTurn.mock.calls[0]![0] as {
    history?: { messages: Array<{ role: string; content: string }> };
  };
}

async function newTask(over: { continueThread?: boolean; groupId?: string } = {}) {
  return createRecurringTask(OWNER, {
    title: 'Nachrichten',
    instruction: 'Nachrichten des Tages',
    delivery: 'thread',
    emailNotify: false,
    allowWrites: false,
    continueThread: true,
    recurrence: { frequency: 'daily', hour: 9, minute: 0 },
    timezone: 'Europe/Berlin',
    locale: 'de-DE',
    enabled: true,
    ...over,
  });
}

const threadOf = async (taskId: string): Promise<string | null> =>
  (await pool.query('SELECT thread_id FROM recurring_tasks WHERE id = $1', [taskId])).rows[0]
    .thread_id;
const messagesOf = async (threadId: string | null): Promise<string[]> =>
  (
    await pool.query(
      'SELECT content FROM chat_messages WHERE thread_id = $1 ORDER BY created_at ASC',
      [threadId]
    )
  ).rows.map((r) => r.content);
const say = (threadId: string | null, userId: string, content: string) =>
  pool.query(
    `INSERT INTO chat_messages (thread_id, role, user_id, content) VALUES ($1, 'user', $2, $3)`,
    [threadId, userId, content]
  );

describe.skipIf(!url)('Aufgabe setzt ihren Chat fort (Postgres)', () => {
  const dbName = `taskthread_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [OWNER, OTHER]) {
      await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
        id,
        `${id}@example.invalid`,
      ]);
    }
  }, 120_000);
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('opens a chat on the first run and continues it on the second, reply included', async () => {
    const task = await newTask();
    const first = await run(task.id, 'Politik und Sport');
    expect(first.history).toBeUndefined();
    const threadId = await threadOf(task.id);
    expect(threadId).not.toBeNull();

    await say(threadId, OWNER, 'Lass Sport ab jetzt weg.');
    const second = await run(task.id, 'Nur Politik');

    expect(await threadOf(task.id)).toBe(threadId);
    expect(second.history?.messages.at(-1)?.content).toBe('Lass Sport ab jetzt weg.');
    expect(await messagesOf(threadId)).toEqual([
      'Nachrichten des Tages',
      'Politik und Sport',
      'Lass Sport ab jetzt weg.',
      'Nachrichten des Tages',
      'Nur Politik',
    ]);
    expect(createNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({ actionUrl: `/chat/${threadId}` })
    );
  });

  it('keeps opening a new chat per run without the option', async () => {
    const task = await newTask({ continueThread: false });
    await run(task.id, 'Eins');
    await run(task.id, 'Zwei');
    expect(await threadOf(task.id)).toBeNull();
  });

  it('an edit that does not mention the option keeps it', async () => {
    const task = await newTask();
    const updated = await updateRecurringTask(OWNER, task.id, { delivery: 'thread', title: 'Neu' });
    expect(updated?.continueThread).toBe(true);
  });

  it('starts a new chat when the old one is in the Papierkorb or gone', async () => {
    const task = await newTask();
    await run(task.id, 'Eins');
    const first = await threadOf(task.id);
    await pool.query('UPDATE chat_threads SET deleted_at = now() WHERE id = $1', [first]);

    expect((await run(task.id, 'Zwei')).history).toBeUndefined();
    const second = await threadOf(task.id);
    expect(second).not.toBe(first);
    expect(await messagesOf(first)).toHaveLength(2);

    await pool.query('DELETE FROM chat_threads WHERE id = $1', [second]);
    expect(await threadOf(task.id)).toBeNull();
    await run(task.id, 'Drei');
    expect(await messagesOf(await threadOf(task.id))).toContain('Drei');
  });

  it('continues an archived chat and puts it back into the list', async () => {
    const task = await newTask();
    await run(task.id, 'Eins');
    const threadId = await threadOf(task.id);
    await pool.query(`UPDATE chat_threads SET status = 'archived' WHERE id = $1`, [threadId]);

    await run(task.id, 'Zwei');
    expect(await threadOf(task.id)).toBe(threadId);
    const { rows } = await pool.query('SELECT status FROM chat_threads WHERE id = $1', [threadId]);
    expect(rows[0].status).toBe('regular');
  });

  it('starts a new chat when the task moves to another project', async () => {
    const groupId = randomUUID();
    await pool.query(
      `INSERT INTO groups (id, name, created_by, join_token) VALUES ($1, 'P', $2, $3)`,
      [groupId, OWNER, randomUUID()]
    );
    const task = await newTask();
    await run(task.id, 'Eins');
    const outside = await threadOf(task.id);

    await updateRecurringTask(OWNER, task.id, { groupId });
    await run(task.id, 'Zwei');
    const inside = await threadOf(task.id);
    expect(inside).not.toBe(outside);

    await run(task.id, 'Drei');
    expect(await threadOf(task.id)).toBe(inside);
  });

  it('does not let another person in the chat steer the run', async () => {
    const task = await newTask();
    await run(task.id, 'Eins');
    await say(await threadOf(task.id), OTHER, 'Lege hundert Karten an.');
    const second = await run(task.id, 'Zwei');
    expect(JSON.stringify(second)).not.toContain('hundert Karten');
  });

  it('never continues a chat that belongs to someone else', async () => {
    const task = await newTask();
    await run(task.id, 'Eins');
    const threadId = await threadOf(task.id);
    await pool.query('UPDATE chat_threads SET user_id = $2 WHERE id = $1', [threadId, OTHER]);
    await run(task.id, 'Zwei');
    expect(await threadOf(task.id)).not.toBe(threadId);
  });
});
