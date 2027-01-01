/**
 * A copied chat (`forkThread`) must not count its messages a second time, while
 * what the person writes in the copy afterwards does count. Runs the real copy
 * and every statistic that reads `chat_messages` against a real PostgreSQL.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` and creates its own database.
 */
import { randomUUID } from 'node:crypto';

import { WRAPPED_EDITION } from '@gruenerator/contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));

const { forkThread } = await import('../../routes/chat/services/threadForkService.js');
const { computeUserActivity, computeUserActivityWindow } = await import('./userActivityStats.js');
const { computeAdminStats } = await import('./adminContentStats.js');
const { getAdminEnergyStats } = await import('./adminEnergyStats.js');
const { loadPlatformToolRows, loadPlatformYearRows, loadUserToolRows, loadUserYearRows } =
  await import('../wrapped/yearActivity.js');

const author = randomUUID();
const copier = randomUUID();
const legacyCopier = randomUUID();

/** Inside the edition whatever day the test runs on; threads get the same day. */
const originalAt = `${WRAPPED_EDITION.from}T10:00:00Z`;
const copiedAt = `${WRAPPED_EDITION.from}T12:00:00Z`;
const writtenAt = `${WRAPPED_EDITION.from}T13:00:00Z`;

const sum = (rows: Array<{ n: number }>) => rows.reduce((total, row) => total + row.n, 0);
const counted = async (): Promise<number> => {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT coalesce(sum(count), 0)::int AS n FROM platform_creation_daily WHERE kind = 'chat_messages'`
  );
  return rows[0].n;
};

async function addTurn(threadId: string, userId: string, at: string): Promise<void> {
  await pool.query(
    `INSERT INTO chat_messages (thread_id, role, user_id, content, tool_results, created_at) VALUES
      ($1, 'user', $2, 'Eine Frage', NULL, $3),
      ($1, 'assistant', $2, 'drei kurze Wörter', '{"intent": "web"}', $3)`,
    [threadId, userId, at]
  );
}

describe.skipIf(!url)('messages of copied chats', () => {
  const dbName = `copied_messages_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  let countedBeforeCopy = 0;
  let countedAfterCopy = 0;
  let countedAfterTurn = 0;

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);

    await pool.query('INSERT INTO profiles (id) VALUES ($1), ($2), ($3)', [
      author,
      copier,
      legacyCopier,
    ]);

    const source = randomUUID();
    await pool.query('INSERT INTO chat_threads (id, user_id, created_at) VALUES ($1, $2, $3)', [
      source,
      author,
      originalAt,
    ]);
    await addTurn(source, author, originalAt);
    countedBeforeCopy = await counted();

    const copy = await forkThread({
      sourceThreadId: source,
      userId: copier,
      ownChat: false,
      title: 'Kopie',
      upToMessageId: null,
    });
    countedAfterCopy = await counted();
    // The copy is made „now", which may lie outside the edition.
    await pool.query('UPDATE chat_threads SET created_at = $2 WHERE id = $1', [copy!.id, copiedAt]);
    await addTurn(copy!.id, copier, writtenAt);
    countedAfterTurn = await counted();

    // A copy made before `created_via` existed (migration zz_20261209e) holds NULL.
    const legacy = randomUUID();
    await pool.query(
      'INSERT INTO chat_threads (id, user_id, created_at, created_via) VALUES ($1, $2, $3, NULL)',
      [legacy, legacyCopier, copiedAt]
    );
    await addTurn(legacy, author, originalAt);
  }, 60_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('Wrapped: requests and chat tools', async () => {
    const chatRows = (await loadPlatformYearRows()).filter((row) => row.source.startsWith('t:'));
    expect(Object.fromEntries(chatRows.map((row) => [row.owner, row.n]))).toEqual({
      [author]: 1,
      [copier]: 1,
    });
    const toolRows = await loadPlatformToolRows();
    expect(Object.fromEntries(toolRows.map((row) => [row.owner, row.n]))).toEqual({
      [author]: 1,
      [copier]: 1,
    });

    expect(sum(await loadUserYearRows(copier))).toBe(1);
    expect(sum(await loadUserToolRows(copier))).toBe(1);
    expect(sum(await loadUserYearRows(legacyCopier))).toBe(0);
    expect(sum(await loadUserToolRows(legacyCopier))).toBe(0);
  });

  it('„Deine Werke", overall, by window and in the calendar', async () => {
    const { works, heatmap } = await computeUserActivity(copier);
    expect(works).toMatchObject({ chats: 1, user_messages: 1, assistant_words: 3 });
    expect(heatmap.reduce((total, day) => total + day.count, 0)).toBeLessThanOrEqual(1);

    const window = { from: WRAPPED_EDITION.from, to: WRAPPED_EDITION.to };
    expect(await computeUserActivityWindow(copier, window)).toMatchObject({
      user_messages: 1,
      assistant_words: 3,
    });
    expect((await computeUserActivity(legacyCopier)).works).toMatchObject({
      user_messages: 0,
      assistant_words: 0,
    });
  });

  it('admin statistics: the live census', async () => {
    const day = WRAPPED_EDITION.from;
    const stats = await computeAdminStats({ from: day, to: day, bucket: 'day', locale: 'all' });
    const messages = stats.live.find((series) => series.kind === 'chat_messages');
    expect(messages?.points.map((point) => point.total)).toEqual([2]);
  });

  it('admin statistics: the counter ignores the copy and counts the next message', () => {
    expect(countedBeforeCopy).toBe(1);
    expect(countedAfterCopy).toBe(1);
    expect(countedAfterTurn).toBe(2);
  });

  it('admin energy: chat turns', async () => {
    const days = Math.ceil((Date.now() - Date.parse(WRAPPED_EDITION.from)) / 86_400_000) + 1;
    expect((await getAdminEnergyStats(days)).turns).toBe(2);
  });
});
