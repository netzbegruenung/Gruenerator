/**
 * `loadReactionRates` gegen ein echtes PostgreSQL: Gruppierung, Mindestgrößen
 * und Stufen entscheidet die Abfrage, nicht ein Mock.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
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

vi.mock('../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const { loadReactionRates } = await import('./reactionRates.js');

const people: string[] = [];
const q = {
  friendId: 'social' as const,
  locale: 'de-DE' as const,
  landesverband: null,
  since: '2000-01-01',
  until: '2100-01-01',
};

async function suggest(
  userId: string,
  extra: {
    kind?: string | null;
    topic?: string | null;
    locale?: string;
    landesverband?: string | null;
    signal?: string | undefined;
    feedback?: string | undefined;
    daysAgo?: number;
  } = {}
): Promise<void> {
  const daysAgo = extra.daysAgo ?? 0;
  await pool.query(
    `INSERT INTO friend_runs (user_id, friend_id, day, outcome, kind, topic, locale, landesverband, feedback)
     VALUES ($1, 'social', CURRENT_DATE - $2::int, 'posted', $3, $4, $5, $6, $7)`,
    [
      userId,
      daysAgo,
      extra.kind === undefined ? 'jahrestag' : extra.kind,
      extra.topic === undefined ? 'klima' : extra.topic,
      extra.locale ?? 'de-DE',
      extra.landesverband ?? null,
      extra.feedback ?? null,
    ]
  );
  if (extra.signal) {
    await pool.query(
      `INSERT INTO friend_signals (user_id, friend_id, day, kind)
       VALUES ($1, 'social', CURRENT_DATE - $2::int, $3)`,
      [userId, daysAgo, extra.signal]
    );
  }
}

describe.skipIf(!url)('loadReactionRates gegen Postgres', () => {
  const dbName = `reactionrates_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (let i = 0; i < 6; i++) {
      const id = randomUUID();
      people.push(id);
      await pool.query(
        `INSERT INTO profiles (id, email, ai_consent_at, is_admin) VALUES ($1, $2, NOW(), true)`,
        [id, `${id}@example.invalid`]
      );
    }
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_signals`);
    await pool.query(`DELETE FROM friend_runs`);
  });

  it('rates group by kind and topic', async () => {
    for (let i = 0; i < 5; i++) {
      await suggest(people[i]!, {
        signal: i < 2 ? 'copied_text' : i === 2 ? 'posted_detected' : undefined,
        feedback: i === 4 ? 'negative' : undefined,
      });
    }
    expect(await loadReactionRates(q)).toEqual([
      {
        kind: 'jahrestag',
        topic: 'klima',
        suggestions: 5,
        people: 5,
        reacted: 3,
        rejected: 1,
        posted: 1,
      },
    ]);
  });

  it('drops a row below five people', async () => {
    for (let i = 0; i < 4; i++) await suggest(people[i]!);
    expect(await loadReactionRates(q)).toEqual([]);
  });

  it('drops an LV row below twenty suggestions', async () => {
    for (let d = 0; d < 4; d++) {
      for (let i = 0; i < 6; i++) {
        if (d * 6 + i >= 19) continue;
        await suggest(people[i]!, { landesverband: 'HE', daysAgo: d });
      }
    }
    expect(await loadReactionRates({ ...q, landesverband: 'HE' })).toEqual([]);
    const national = await loadReactionRates(q);
    expect(national).toHaveLength(1);
    expect(national[0]!.suggestions).toBe(19);
  });

  it('counts a run with several signals once', async () => {
    for (let i = 0; i < 5; i++) await suggest(people[i]!, { signal: 'replied' });
    await pool.query(
      `INSERT INTO friend_signals (user_id, friend_id, day, kind)
       VALUES ($1, 'social', CURRENT_DATE, 'copied_text')`,
      [people[0]]
    );
    const [row] = await loadReactionRates(q);
    expect(row).toMatchObject({ suggestions: 5, reacted: 5, posted: 0 });
  });

  it('a thumbs-up alone counts as reaction', async () => {
    for (let i = 0; i < 5; i++) {
      await suggest(people[i]!, { feedback: i === 0 ? 'positive' : undefined });
    }
    const [row] = await loadReactionRates(q);
    expect(row).toMatchObject({ suggestions: 5, reacted: 1, rejected: 0 });
  });

  it('an LV row with exactly 20 suggestions is shown', async () => {
    for (let d = 0; d < 4; d++) {
      for (let i = 0; i < 6; i++) {
        if (d * 6 + i >= 20) continue;
        await suggest(people[i]!, { landesverband: 'HE', daysAgo: d });
      }
    }
    const [row] = await loadReactionRates({ ...q, landesverband: 'HE' });
    expect(row).toMatchObject({ suggestions: 20, people: 6 });
  });

  it('keeps de-AT apart from de-DE', async () => {
    for (let i = 0; i < 5; i++) await suggest(people[i]!, { locale: 'de-AT' });
    expect(await loadReactionRates(q)).toEqual([]);
    expect(await loadReactionRates({ ...q, locale: 'de-AT' })).toHaveLength(1);
  });

  it('ignores runs without kind', async () => {
    for (let i = 0; i < 5; i++) await suggest(people[i]!, { kind: null, topic: null });
    expect(await loadReactionRates(q)).toEqual([]);
  });
});
