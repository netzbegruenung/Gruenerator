/**
 * Die Projektliste gegen ein echtes PostgreSQL: ein Friend-Chat, der mit einem
 * Projekt verknüpft ist, schiebt das Projekt nicht nach oben — seine tägliche
 * Nachricht würde es sonst jeden Tag zum aktivsten machen. Ein gewöhnlicher
 * Chat im Projekt hebt es weiterhin.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../../database/services/PostgresService/migrations.js';

import type { Request } from 'express';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  ensureInitialized: async () => {},
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
};

vi.mock('../../../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../../../../utils/adminAuthz.js', () => ({ isInstanceAdmin: vi.fn(async () => false) }));

const { coreRoutes } = await import('./core.js');

type Handler = (args: Record<string, unknown>) => Promise<{
  status: number;
  body: { groups: { id: string; last_activity_at: string | Date | null }[] };
}>;

const USER = randomUUID();
const WITH_FRIEND = randomUUID();
const WITH_CHAT = randomUUID();

const list = async () => {
  const res = await (coreRoutes.listUserGroups as unknown as Handler)({
    req: { user: { id: USER } } as unknown as Request,
  });
  expect(res.status).toBe(200);
  return res.body.groups;
};
const activityOf = (groups: Awaited<ReturnType<typeof list>>, id: string) => {
  const value = groups.find((g) => g.id === id)?.last_activity_at;
  return value ? new Date(value).getTime() : null;
};

describe.skipIf(!url)('project list activity against Postgres', () => {
  // A database of its own: migrations.db.vitest.ts needs the shared one empty.
  const dbName = `groupactivity_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      USER,
      `${USER}@example.invalid`,
    ]);
    // Beide Projekte gleich alt, damit nur die Chats über die Reihenfolge entscheiden.
    await pool.query(
      `INSERT INTO groups (id, name, created_by, created_at, updated_at) VALUES
         ($1, 'Projekt mit Friend', $3, NOW() - INTERVAL '30 days', NOW() - INTERVAL '30 days'),
         ($2, 'Projekt mit Chat',   $3, NOW() - INTERVAL '30 days', NOW() - INTERVAL '30 days')`,
      [WITH_FRIEND, WITH_CHAT, USER]
    );
    await pool.query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active, joined_at) VALUES
         ($1, $3, 'admin', true, NOW() - INTERVAL '30 days'),
         ($2, $3, 'admin', true, NOW() - INTERVAL '30 days')`,
      [WITH_FRIEND, WITH_CHAT, USER]
    );
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('ignores a fresh friend thread and still counts an older normal chat', async () => {
    const before = activityOf(await list(), WITH_FRIEND);

    await pool.query(
      `INSERT INTO chat_threads (id, user_id, group_id, friend_id, title, updated_at) VALUES
         ($1, $3, $4, 'social', 'Social Media', NOW()),
         ($2, $3, $5, NULL,     'Pressemitteilung', NOW() - INTERVAL '2 days')`,
      [randomUUID(), randomUUID(), USER, WITH_FRIEND, WITH_CHAT]
    );

    const groups = await list();
    expect(activityOf(groups, WITH_FRIEND)).toBe(before);
    expect(activityOf(groups, WITH_CHAT)).toBeGreaterThan(activityOf(groups, WITH_FRIEND) ?? 0);
    expect(groups.map((g) => g.id).indexOf(WITH_CHAT)).toBeLessThan(
      groups.map((g) => g.id).indexOf(WITH_FRIEND)
    );
  });

  it('lifts the project again once the same thread is a normal chat', async () => {
    await pool.query(`UPDATE chat_threads SET friend_id = NULL WHERE group_id = $1`, [WITH_FRIEND]);
    const groups = await list();
    expect(groups[0]?.id).toBe(WITH_FRIEND);
  });
});
