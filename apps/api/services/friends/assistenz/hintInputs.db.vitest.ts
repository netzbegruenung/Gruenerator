/**
 * Was die Hinweise zusätzlich lesen, gegen ein echtes PostgreSQL: verbuchte
 * Funde, liegengebliebene Erwähnungen und die eigenen offenen Terminumfragen.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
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

const { loadDealtHints, loadMentions, loadOpenOwnPolls, loadRecentHints } =
  await import('./hintInputs.js');

const NOW = new Date('2027-01-07T06:30:00Z');
const DAY = '2027-01-07';
const ME = randomUUID();
const ALEX = randomUUID();
const PROJECT = randomUUID();

const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const hint = (
  key: string,
  day: string,
  over: { kind?: string; outcome?: string; feedback?: string; user?: string; friend?: string } = {}
) =>
  pool.query(
    `INSERT INTO friend_hints (user_id, friend_id, key, kind, day, outcome, feedback)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      over.user ?? ME,
      over.friend ?? 'assistenz',
      key,
      over.kind ?? 'umfrage',
      day,
      over.outcome ?? 'posted',
      over.feedback ?? null,
    ]
  );

async function mention({
  age = 3,
  read = false,
  type = 'group_user_mentioned',
  body = 'Alex: Kannst du die Zahlen prüfen?',
  user = ME,
}: { age?: number; read?: boolean; type?: string; body?: string; user?: string } = {}) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO notifications (id, user_id, type, title, body, action_url, metadata, is_read, created_at)
     VALUES ($1, $2, $3, 'Alex hat dich erwähnt', $4, '/projekte/p?beitrag=s', $5, $6, $7)`,
    [id, user, type, body, JSON.stringify({ groupId: PROJECT }), read, daysAgo(age)]
  );
  return id;
}

describe.skipIf(!url)('Hinweise: Eingaben', () => {
  const dbName = `hintinputs_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const [id, name] of [
      [ME, 'Kim'],
      [ALEX, 'Alex'],
    ]) {
      await pool.query(`INSERT INTO profiles (id, display_name) VALUES ($1, $2)`, [id, name]);
    }
    await pool.query(`INSERT INTO groups (id, name) VALUES ($1, 'Haushalt 2027')`, [PROJECT]);
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM friend_hints`);
    await pool.query(`DELETE FROM notifications`);
    await pool.query(`DELETE FROM schedule_polls`);
    await pool.query(`DELETE FROM group_content_shares`);
    await pool.query(`UPDATE groups SET deleted_at = NULL, archived_at = NULL WHERE id = $1`, [
      PROJECT,
    ]);
    await pool.query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active)
       VALUES ($1, $2, 'member', true)
       ON CONFLICT (group_id, user_id) DO UPDATE SET is_active = true`,
      [PROJECT, ME]
    );
  });

  describe('loadDealtHints', () => {
    it('nennt je Schlüssel den jüngsten Tag und den letzten geschriebenen Karten-Hinweis', async () => {
      await hint('karte_liegt:a', '2026-11-01', { kind: 'karte_liegt' });
      await hint('karte_liegt:a', '2026-12-05', { kind: 'karte_liegt' });
      await hint('karte_liegt:b', '2026-12-20', { kind: 'karte_liegt', outcome: 'silent' });
      await hint('umfrage:c', '2027-01-06');
      await hint('umfrage:fremd', '2027-01-06', { user: ALEX });
      await hint('umfrage:anderer', '2027-01-06', { friend: 'social' });

      const dealt = await loadDealtHints(ME, DAY);
      expect(Object.fromEntries(dealt.byKey)).toEqual({
        'karte_liegt:a': '2026-12-05',
        'karte_liegt:b': '2026-12-20',
        'umfrage:c': '2027-01-06',
      });
      expect(dealt.lastCardHintDay).toBe('2026-12-05');
    });

    it('ist leer ohne Zeilen', async () => {
      expect(await loadDealtHints(ME, DAY)).toEqual({ byKey: new Map(), lastCardHintDay: null });
    });
  });

  describe('loadRecentHints', () => {
    it('liest die geschriebenen Hinweise, jüngste zuerst', async () => {
      await hint('a', '2027-01-03', { kind: 'ueberschneidung', feedback: 'negative' });
      await hint('b', '2027-01-05');
      await hint('c', '2027-01-06', { outcome: 'silent' });
      await hint('d', '2027-01-01');
      expect(await loadRecentHints(ME, 2)).toEqual([
        { kind: 'umfrage', day: '2027-01-05', feedback: null },
        { kind: 'ueberschneidung', day: '2027-01-03', feedback: 'negative' },
      ]);
    });
  });

  describe('loadMentions', () => {
    it('liest eine drei Tage alte, ungelesene Erwähnung mit Auszug', async () => {
      const id = await mention();
      expect(await loadMentions(ME, NOW)).toEqual([
        {
          notificationId: id,
          author: 'Alex',
          project: 'Haushalt 2027',
          createdDay: '2027-01-04',
          excerpt: 'Kannst du die Zahlen prüfen?',
          url: '/projekte/p?beitrag=s',
        },
      ]);
    });

    it('lässt frische, alte, gelesene, fremde und andere Benachrichtigungen weg', async () => {
      await mention({ age: 1 });
      await mention({ age: 15 });
      await mention({ read: true });
      await mention({ user: ALEX });
      await mention({ type: 'group_mention_all' });
      expect(await loadMentions(ME, NOW)).toEqual([]);
    });

    it('nimmt höchstens fünf, jüngste zuerst, und kommt ohne Text aus', async () => {
      for (const age of [8, 7, 6, 5, 4, 3]) await mention({ age, body: '' });
      const mentions = await loadMentions(ME, NOW);
      expect(mentions.map((m) => m.createdDay)).toEqual([
        '2027-01-04',
        '2027-01-03',
        '2027-01-02',
        '2027-01-01',
        '2026-12-31',
      ]);
      expect(mentions[0]?.excerpt).toBeNull();
    });

    it('schweigt über Projekte im Papierkorb, im Archiv oder nach dem Austritt', async () => {
      await mention();
      await pool.query(`UPDATE groups SET deleted_at = NOW() WHERE id = $1`, [PROJECT]);
      expect(await loadMentions(ME, NOW)).toEqual([]);
      await pool.query(`UPDATE groups SET deleted_at = NULL, archived_at = NOW() WHERE id = $1`, [
        PROJECT,
      ]);
      expect(await loadMentions(ME, NOW)).toEqual([]);
      await pool.query(`UPDATE groups SET archived_at = NULL WHERE id = $1`, [PROJECT]);
      await pool.query(`UPDATE group_memberships SET is_active = false WHERE user_id = $1`, [ME]);
      expect(await loadMentions(ME, NOW)).toEqual([]);
    });
  });

  describe('loadOpenOwnPolls', () => {
    async function poll(owner: string, title: string, closesOn: string | null = null) {
      const id = randomUUID();
      await pool.query(
        `INSERT INTO schedule_polls (id, user_id, share_token, title, closes_on)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, owner, `tok-${id}`, title, closesOn]
      );
      await pool.query(
        `INSERT INTO schedule_poll_options (poll_id, day) VALUES ($1, '2027-01-20')`,
        [id]
      );
      return id;
    }

    it('liest nur eigene offene Umfragen, keine geteilten fremden', async () => {
      await poll(ME, 'Klausur');
      await poll(ME, 'Vorbei', '2027-01-06');
      const shared = await poll(ALEX, 'Fremd');
      await pool.query(
        `INSERT INTO group_content_shares (group_id, shared_by_user_id, content_type, content_id)
         VALUES ($1, $2, 'schedule_polls', $3)`,
        [PROJECT, ALEX, shared]
      );
      expect((await loadOpenOwnPolls(ME, DAY)).map((p) => p.title)).toEqual(['Klausur']);
    });
  });
});
