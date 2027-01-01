/** Chatbots, their day counters and the limits against the real schema: the limits hold under the SQL. */
import { randomUUID } from 'node:crypto';

import { SITE_CHATBOT_LIMITS } from '@gruenerator/contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
};

vi.mock('../../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => drizzle(pool),
}));

const store = await import('./siteChatbots.js');

const owner = randomUUID();
let n = 0;

/** A Chatbot of its own (no Website); returns its id. */
async function mkSite(): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO chatbots (id, owner_user_id, slug_suffix, name) VALUES ($1, $2, $3, 'Frag mich')`,
    [id, owner, `s${n++}`.padEnd(6, 'x')]
  );
  return id;
}

/** Puts `count` questions on today's row of `siteId`, as earlier visitors would have. */
async function asked(siteId: string, count: number) {
  await pool.query(
    `INSERT INTO chatbot_usage_daily (chatbot_id, day, owner_user_id, questions)
     VALUES ($1, (now() AT TIME ZONE 'Europe/Berlin')::date, $2, $3)
     ON CONFLICT (chatbot_id, day) DO UPDATE SET questions = $3`,
    [siteId, owner, count]
  );
}

describe.skipIf(!url)('site chatbot counters (DB)', () => {
  const dbName = `site_chatbots_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [owner]);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  }, 60_000);

  it('books questions up to the limit per Chatbot, and not one more', async () => {
    const site = await mkSite();
    expect(await store.claimChatbotQuestion(site, owner)).toBe(true);
    await asked(site, SITE_CHATBOT_LIMITS.perBotPerDay - 1);
    expect(await store.claimChatbotQuestion(site, owner)).toBe(true);
    expect(await store.claimChatbotQuestion(site, owner)).toBe(false);
    const { rows } = await pool.query(
      'SELECT questions FROM chatbot_usage_daily WHERE chatbot_id = $1',
      [site]
    );
    expect(rows[0].questions).toBe(SITE_CHATBOT_LIMITS.perBotPerDay);
  });

  it('stops a new Chatbot once the owner has used the day across all of theirs', async () => {
    const full = await mkSite();
    const other = await mkSite();
    await pool.query('DELETE FROM chatbot_usage_daily WHERE owner_user_id = $1', [owner]);
    await asked(full, SITE_CHATBOT_LIMITS.perOwnerPerDay);
    expect(await store.claimChatbotQuestion(other, owner)).toBe(false);
  });

  it('stops every Chatbot once the instance has used the day', async () => {
    await pool.query('DELETE FROM chatbot_usage_daily');
    const site = await mkSite();
    const someoneElse = randomUUID();
    const theirs = randomUUID();
    await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'Q')", [someoneElse]);
    await pool.query(
      `INSERT INTO chatbot_usage_daily (chatbot_id, day, owner_user_id, questions)
       VALUES ($1, (now() AT TIME ZONE 'Europe/Berlin')::date, $2, $3)`,
      [theirs, someoneElse, SITE_CHATBOT_LIMITS.perInstancePerDay]
    );
    expect(await store.claimChatbotQuestion(site, owner)).toBe(false);
    await pool.query('DELETE FROM chatbot_usage_daily WHERE chatbot_id = $1', [theirs]);
    expect(await store.claimChatbotQuestion(site, owner)).toBe(true);
  });

  it('counts unanswered questions and reports the last seven days', async () => {
    const site = await mkSite();
    await pool.query(
      `INSERT INTO chatbot_usage_daily (chatbot_id, day, owner_user_id, questions)
       VALUES ($1, (now() AT TIME ZONE 'Europe/Berlin')::date - 10, $2, 9)`,
      [site, owner]
    );
    await pool.query(
      'DELETE FROM chatbot_usage_daily WHERE owner_user_id = $1 AND chatbot_id <> $2',
      [owner, site]
    );
    expect(await store.claimChatbotQuestion(site, owner)).toBe(true);
    await store.markChatbotUnanswered(site);
    const usage = await store.recentChatbotUsage(site);
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ questions: 1, unanswered: 1 });
  });

  it('counts thumbs as daily counters without touching the question counters', async () => {
    const site = await mkSite();
    await store.recordChatbotVote(site, owner, 'helpful');
    await store.recordChatbotVote(site, owner, 'helpful');
    await store.recordChatbotVote(site, owner, 'not_helpful');
    const usage = await store.recentChatbotUsage(site);
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ questions: 0, helpful: 2, not_helpful: 1 });
  });

  it('removing the Chatbot removes older counters but keeps today’s', async () => {
    const bot = await mkSite();
    await store.claimChatbotQuestion(bot, owner);
    await pool.query(
      `INSERT INTO chatbot_usage_daily (chatbot_id, day, owner_user_id, questions)
       VALUES ($1, (now() AT TIME ZONE 'Europe/Berlin')::date - 1, $2, 4)`,
      [bot, owner]
    );
    expect(await store.removeChatbot(bot)).toBe(true);
    expect(await store.removeChatbot(bot)).toBe(false);
    const left = await pool.query('SELECT day FROM chatbot_usage_daily WHERE chatbot_id = $1', [
      bot,
    ]);
    expect(left.rows).toHaveLength(1);
  });

  it('delete and recreate does not reset the owner’s daily limit', async () => {
    await pool.query('DELETE FROM chatbot_usage_daily');
    const first = await mkSite();
    await asked(first, SITE_CHATBOT_LIMITS.perOwnerPerDay);
    await store.removeChatbot(first);
    const second = await mkSite();
    expect(await store.claimChatbotQuestion(second, owner)).toBe(false);
  });

  it('a Website’s Chatbot goes with the Website; at most one per Website', async () => {
    const siteId = randomUUID();
    await pool.query(
      `INSERT INTO user_sites (id, user_id, subdomain, site_title) VALUES ($1, $2, $3, 'T')`,
      [siteId, owner, `c-${randomUUID().slice(0, 8)}-${n++}`]
    );
    await pool.query(
      `INSERT INTO chatbots (owner_user_id, slug_suffix, site_id, name) VALUES ($1, 'sitebt', $2, 'B')`,
      [owner, siteId]
    );
    await expect(
      pool.query(
        `INSERT INTO chatbots (owner_user_id, slug_suffix, site_id, name) VALUES ($1, 'sitebu', $2, 'C')`,
        [owner, siteId]
      )
    ).rejects.toThrow();
    expect((await store.chatbotForSite(siteId))?.slug_suffix).toBe('sitebt');
    await pool.query('DELETE FROM user_sites WHERE id = $1', [siteId]);
    expect(await store.chatbotForSite(siteId)).toBeNull();
  });
});
