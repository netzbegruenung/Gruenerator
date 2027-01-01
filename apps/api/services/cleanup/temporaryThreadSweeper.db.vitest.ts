/**
 * Der „Temporäre Chat" gegen ein echtes PostgreSQL: gelöscht wird 24 h nach
 * der LETZTEN NACHRICHT (nicht nach `updated_at`), wirklich und ohne
 * Papierkorb; normale und getrashte Threads bleiben unberührt.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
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
// Qdrant side stores are not under test here.
vi.mock('../chat/threadRecallEmbeddingService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  deleteThreadRecallPoint: vi.fn(async () => undefined),
  upsertThreadRecallPoint: vi.fn(async () => undefined),
}));
vi.mock('../ai/generate.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  aiText: vi.fn(async () => 'Radwege in Köln ausbauen'),
}));
vi.mock('../../routes/chat/services/attachmentPersistenceService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  deleteAttachmentVectors: vi.fn(async () => undefined),
}));

const { upsertThreadRecallPoint } = await import('../chat/threadRecallEmbeddingService.js');
const { TEMPORARY_THREAD_TITLE } = await import('../../routes/chat/services/temporaryThread.js');
const { sweepTemporaryThreads } = await import('./temporaryThreadSweeper.js');
const { trashThread, purgeTemporaryThread } =
  await import('../../routes/chat/services/threadTrashService.js');
const { keepTemporaryThread } = await import('../../routes/chat/services/temporaryThreadKeep.js');

const A = randomUUID();

/** A thread created `ageHours` ago, with messages `msgAgesHours` hours old. */
async function thread(opts: {
  temporary: boolean;
  ageHours: number;
  msgAgesHours?: number[];
  trashed?: boolean;
}): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO chat_threads (id, user_id, is_temporary, created_at, updated_at)
     VALUES ($1, $2, $3, now() - ($4 || ' hours')::interval, now())`,
    [id, A, opts.temporary, String(opts.ageHours)]
  );
  for (const h of opts.msgAgesHours ?? []) {
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, user_id, content, created_at)
       VALUES ($1, 'user', $2, 'x', now() - ($3 || ' hours')::interval)`,
      [id, A, String(h)]
    );
  }
  if (opts.trashed)
    await pool.query(`UPDATE chat_threads SET deleted_at = now() WHERE id = $1`, [id]);
  return id;
}

const exists = async (id: string): Promise<boolean> =>
  (await pool.query('SELECT 1 FROM chat_threads WHERE id = $1', [id])).rows.length > 0;

describe.skipIf(!url)('temporaryThreadSweeper gegen Postgres', () => {
  const dbName = `tempsweep_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      A,
      `${A}@example.invalid`,
    ]);
  }, 120_000);
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('deletes a temporary thread whose last message is older than 24 h', async () => {
    const old = await thread({ temporary: true, ageHours: 50, msgAgesHours: [49, 25] });
    await sweepTemporaryThreads(new Date(Date.now() + 1000));
    expect(await exists(old)).toBe(false);
  });

  it('keeps one with a recent message even though it was created long ago', async () => {
    const alive = await thread({ temporary: true, ageHours: 50, msgAgesHours: [49, 2] });
    await sweepTemporaryThreads();
    expect(await exists(alive)).toBe(true);
  });

  it('measures an empty temporary thread from its creation', async () => {
    const emptyOld = await thread({ temporary: true, ageHours: 30 });
    const emptyNew = await thread({ temporary: true, ageHours: 1 });
    await sweepTemporaryThreads();
    expect(await exists(emptyOld)).toBe(false);
    expect(await exists(emptyNew)).toBe(true);
  });

  it('never touches a regular thread', async () => {
    const regular = await thread({ temporary: false, ageHours: 100, msgAgesHours: [99] });
    await sweepTemporaryThreads();
    expect(await exists(regular)).toBe(true);
  });

  it('deleting a temporary thread by hand skips the Papierkorb', async () => {
    const t = await thread({ temporary: true, ageHours: 1, msgAgesHours: [1] });
    await expect(trashThread(t, A)).resolves.toBe('deleted');
    expect(await exists(t)).toBe(false);
  });

  describe('„Chat behalten"', () => {
    const row = async (id: string) =>
      (
        await pool.query<{ is_temporary: boolean; kept_at: Date | null; title: string | null }>(
          'SELECT is_temporary, kept_at, title FROM chat_threads WHERE id = $1',
          [id]
        )
      ).rows[0];

    it('a kept thread survives the sweep, however old it is', async () => {
      const id = await thread({ temporary: true, ageHours: 50, msgAgesHours: [30] });
      await expect(keepTemporaryThread(id, A)).resolves.toMatchObject({ status: 'kept' });
      await sweepTemporaryThreads(new Date(Date.now() + 1000));
      expect(await row(id)).toMatchObject({ is_temporary: false });
      expect((await row(id))?.kept_at).toBeInstanceOf(Date);
    });

    it('answers not_found once the sweeper was faster', async () => {
      const id = await thread({ temporary: true, ageHours: 50, msgAgesHours: [30] });
      await sweepTemporaryThreads();
      await expect(keepTemporaryThread(id, A)).resolves.toEqual({ status: 'not_found' });
    });

    it('a sweep that already picked the thread waits for the keep and then spares it', async () => {
      const id = await thread({ temporary: true, ageHours: 50, msgAgesHours: [30] });
      const keeper = await pool.connect();
      try {
        // The keep holds the row lock, not committed yet; the DELETE starts now
        // and still sees `is_temporary = true` in its snapshot.
        await keeper.query('BEGIN');
        await keeper.query(
          `UPDATE chat_threads SET is_temporary = false, kept_at = now()
            WHERE id = $1 AND is_temporary = true AND deleted_at IS NULL`,
          [id]
        );
        const purge = purgeTemporaryThread(id, new Date());
        await vi.waitFor(async () => {
          const waiting = await pool.query(
            `SELECT 1 FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'`
          );
          expect(waiting.rows).toHaveLength(1);
        });
        await keeper.query('COMMIT');
        await expect(purge).resolves.toBe(false);
      } finally {
        keeper.release();
      }
      expect(await exists(id)).toBe(true);
    });

    it('is owner only and idempotent', async () => {
      const id = await thread({ temporary: true, ageHours: 1, msgAgesHours: [1] });
      await expect(keepTemporaryThread(id, randomUUID())).resolves.toEqual({
        status: 'not_found',
      });
      expect((await row(id))?.is_temporary).toBe(true);

      await keepTemporaryThread(id, A);
      const first = (await row(id))?.kept_at;
      await expect(keepTemporaryThread(id, A)).resolves.toMatchObject({ status: 'kept' });
      expect((await row(id))?.kept_at).toEqual(first);
    });

    it('replaces the fixed title by one from the conversation, then embeds for recall', async () => {
      const id = await thread({ temporary: true, ageHours: 1, msgAgesHours: [1] });
      await pool.query(`UPDATE chat_threads SET title = $2 WHERE id = $1`, [
        id,
        TEMPORARY_THREAD_TITLE,
      ]);
      await pool.query(
        `UPDATE chat_messages SET content = 'Schreib mir etwas über Radwege in Köln' WHERE thread_id = $1`,
        [id]
      );
      await pool.query(
        `INSERT INTO chat_messages (thread_id, role, content) VALUES ($1, 'assistant', 'Radwege …')`,
        [id]
      );
      const kept = await keepTemporaryThread(id, A);
      expect(kept).toMatchObject({ status: 'kept', title: expect.stringContaining('Radwege') });
      await vi.waitFor(() => expect(upsertThreadRecallPoint).toHaveBeenCalledWith(id));
      expect((await row(id))?.title).not.toBe(TEMPORARY_THREAD_TITLE);
    });

    it('keeps a title the person gave the chat', async () => {
      const id = await thread({ temporary: true, ageHours: 1, msgAgesHours: [1] });
      await pool.query(`UPDATE chat_threads SET title = 'Mein Name' WHERE id = $1`, [id]);
      await expect(keepTemporaryThread(id, A)).resolves.toEqual({
        status: 'kept',
        title: 'Mein Name',
      });
    });
  });
});
