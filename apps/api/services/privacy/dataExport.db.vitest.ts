/**
 * What an export carries, against a real PostgreSQL: of chat attachments (#7173) only
 * the person's own, only from chats that are not in the trash, never the bytes; and
 * what Groala and Soli keep about the person.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests“).
 */
import { randomUUID } from 'node:crypto';

import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));
vi.mock('../memory/index.js', () => ({ memoryService: { list: async () => [] } }));
vi.mock('../usage/userUsageStats.js', () => ({ computeUserUsage: async () => ({}) }));
vi.mock('./shareInventory.js', () => ({ listSharedContent: async () => ({}) }));

const { collectExportData } = await import('./dataExport.js');

describe.skipIf(!url)('collectExportData gegen Postgres', () => {
  const dbName = `dataexport_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });
  const owner = randomUUID();
  const other = randomUUID();

  const thread = async (title: string, trashed = false): Promise<string> =>
    (
      await pool.query<{ id: string }>(
        `INSERT INTO chat_threads (user_id, title, deleted_at)
         VALUES ($1, $2, CASE WHEN $3 THEN NOW() END) RETURNING id`,
        [owner, title, trashed]
      )
    ).rows[0].id;
  const attach = (threadId: string, userId: string | null, name: string, text: string | null) =>
    pool.query(
      `INSERT INTO chat_thread_attachments
         (thread_id, user_id, name, mime_type, size_bytes, extracted_text, file_data)
       VALUES ($1, $2, $3, 'text/plain', 42, $4, 'R0VIRUlN')`,
      [threadId, userId, name, text]
    );

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2), ($3, $4)', [
      owner,
      'Ada',
      other,
      'Bo',
    ]);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('exports own attachments of live chats with their text, without the bytes', async () => {
    const live = await thread('Kita');
    await attach(live, owner, 'Eingefügter Text', 'Der lange Text');
    await attach(live, owner, 'foto.png', null);
    await attach(live, other, 'von-bo.txt', 'gehört Bo');
    await attach(await thread('Gelöscht', true), owner, 'weg.txt', 'im Papierkorb');

    const data = await collectExportData(owner);

    expect(data.chats.map((c) => c.title)).toEqual(['Kita']);
    expect(data.chats[0].attachments).toEqual([
      {
        name: 'Eingefügter Text',
        mimeType: 'text/plain',
        sizeBytes: 42,
        createdAt: expect.any(String),
        text: 'Der lange Text',
      },
      {
        name: 'foto.png',
        mimeType: 'text/plain',
        sizeBytes: 42,
        createdAt: expect.any(String),
        text: null,
      },
    ]);
    expect(JSON.stringify(data)).not.toContain('R0VIRUlN');
  });
  it('keeps an attachment whose row names no person', async () => {
    const live = await thread('Alt');
    await attach(live, null, 'ohne-person.txt', 'Altbestand');

    const chat = (await collectExportData(owner)).chats.find((c) => c.title === 'Alt');

    expect(chat?.attachments.map((a) => a.name)).toEqual(['ohne-person.txt']);
  });

  it('exports what the friends keep about the person, and nobody else’s', async () => {
    for (const [userId, topic] of [
      [owner, 'klima'],
      [other, 'verkehr'],
    ]) {
      await pool.query(
        `INSERT INTO friend_runs (user_id, friend_id, day, outcome, topic)
         VALUES ($1, 'social', '2027-01-01', 'posted', $2)`,
        [userId, topic]
      );
      await pool.query(
        `INSERT INTO friend_signals (user_id, friend_id, day, kind)
         VALUES ($1, 'social', '2027-01-01', 'copied_text')`,
        [userId]
      );
      await pool.query(
        `INSERT INTO friend_prefs (user_id, friend_id, proactive) VALUES ($1, 'social', FALSE)`,
        [userId]
      );
    }

    const { friends } = await collectExportData(owner);

    expect(friends.einstellungen).toEqual([
      expect.objectContaining({ friend: 'social', meldetSich: false }),
    ]);
    expect(friends.laeufe).toEqual([
      expect.objectContaining({ tag: '2027-01-01', thema: 'klima', reaktionen: ['copied_text'] }),
    ]);
  });
});
