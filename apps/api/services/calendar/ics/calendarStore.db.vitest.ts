/**
 * The tables behind subscribed calendars and subscription links. Runs only with
 * `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests"), in a database of its own.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;
const query = async <T>(text: string, params?: unknown[]): Promise<T[]> =>
  (await pool.query(text, params)).rows as T[];

vi.mock('../../../database/services/PostgresService.js', async (original) => ({
  ...(await original<object>()),
  getPostgresInstance: () => ({
    query,
    transaction: async <T>(run: (tx: pg.PoolClient) => Promise<T>): Promise<T> => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await run(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  }),
}));
vi.mock('../../../utils/redis/index.js', () => ({ redisClient: { del: async () => 0 } }));
vi.mock('../../../config/env.js', async (original) => {
  const actual = await original<{ env: object }>();
  return { ...actual, env: { ...actual.env, SESSION_SECRET: 'test' } };
});

const subscriptions = await import('./subscriptionRepository.js');
const feeds = await import('./feedRepository.js');
const { isActiveMember } = await import('../events/eventAccess.js');

const [OWNER, FRIEND] = [randomUUID(), randomUUID()];
const PROJECT = randomUUID();
const LINK = 'https://cal.example/geheim.ics';

const add = (user: string, name = 'Verein') =>
  subscriptions.insertSubscription(user, { name, kind: 'link', content: LINK });
const feed = (hash: string) => ({
  sources: ['poll' as const],
  token_hash: hash,
  token_encrypted: `enc-${hash}`,
});

describe.skipIf(!url)('calendar store', () => {
  const dbName = `calendar_ics_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [OWNER, FRIEND]) {
      await query(`INSERT INTO profiles (id, display_name, email) VALUES ($1, 'Person', $2)`, [
        id,
        `${id}@example.org`,
      ]);
    }
    await query(
      `INSERT INTO groups (id, name, created_by, join_token) VALUES ($1, 'Fraktion', $2, $3)`,
      [PROJECT, OWNER, PROJECT]
    );
    await query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active)
       VALUES ($1, $2, 'member', TRUE)`,
      [PROJECT, FRIEND]
    );
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('keeps the content only encrypted', async () => {
    await add(OWNER);
    const rows = await query<{ content_encrypted: string }>(
      'SELECT * FROM calendar_subscriptions WHERE user_id = $1',
      [OWNER]
    );
    expect(JSON.stringify(rows)).not.toContain('geheim');
    const [stored] = await subscriptions.listSubscriptions(OWNER);
    expect(stored).toMatchObject({ name: 'Verein', kind: 'link' });
  });

  it('touches only the own calendars', async () => {
    const id = (await add(OWNER))!;
    expect(await subscriptions.renameSubscription(FRIEND, id, 'x')).toBe(false);
    expect(await subscriptions.removeSubscription(FRIEND, id)).toBe(false);
    expect(await subscriptions.removeSubscription(OWNER, 'keine-id')).toBe(false);
    expect(await subscriptions.renameSubscription(OWNER, id, 'neu')).toBe(true);
    expect(await subscriptions.removeSubscription(OWNER, id)).toBe(true);
  });

  it('takes 20 calendars and no more, also when added at once', async () => {
    await query('DELETE FROM calendar_subscriptions');
    const added = await Promise.all(Array.from({ length: 23 }, (_, i) => add(FRIEND, `${i}`)));
    expect(added.filter(Boolean)).toHaveLength(20);
  });

  it('has one link per person and calendar; a new one ends the old one', async () => {
    const mine = { userId: OWNER, groupId: null };
    await feeds.upsertFeed(mine, feed('a'));
    await feeds.upsertFeed(mine, feed('b'));
    expect(await feeds.findFeedByHash('a')).toBeNull();
    expect(await feeds.findFeedByHash('b')).toMatchObject({
      user_id: OWNER,
      group_id: null,
      sources: ['poll'],
    });
    await feeds.upsertFeed({ userId: OWNER, groupId: PROJECT }, feed('c'));
    expect(await feeds.getFeed(mine)).toMatchObject({ token_encrypted: 'enc-b' });
    await feeds.deleteFeed(mine);
    expect(await feeds.findFeedByHash('b')).toBeNull();
    expect(await feeds.findFeedByHash('c')).not.toBeNull();
  });

  it('knows who is in a project', async () => {
    expect(await isActiveMember(FRIEND, PROJECT)).toBe(true);
    expect(await isActiveMember(OWNER, PROJECT)).toBe(false);
    await query('UPDATE group_memberships SET is_active = FALSE WHERE user_id = $1', [FRIEND]);
    expect(await isActiveMember(FRIEND, PROJECT)).toBe(false);
  });

  it('goes with the account', async () => {
    await add(OWNER);
    await feeds.upsertFeed({ userId: OWNER, groupId: null }, feed('d'));
    await query('DELETE FROM groups WHERE id = $1', [PROJECT]);
    await query('DELETE FROM profiles WHERE id = $1', [OWNER]);
    for (const table of ['calendar_subscriptions', 'calendar_feeds']) {
      expect(await query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [OWNER])).toEqual([]);
    }
  });
});
