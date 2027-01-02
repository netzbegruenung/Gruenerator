/**
 * `sharepic_quality_samples` gegen ein echtes PostgreSQL: Einwilligung,
 * fremde und temporäre Chats, Widerruf, Papierkorb, Kaskaden, Frist, Seiten.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests") und legt sich
 * dafür eine eigene Wegwerf-Datenbank an.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

import type { SharepicVariant } from '@gruenerator/contracts';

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

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const {
  captureSharepicSample,
  deleteSharepicSamplesOf,
  listSharepicSamples,
  sweepExpiredSharepicSamples,
  PAGE_SIZE,
} = await import('./sharepicQuality.js');

const variant = (id: string, slides?: unknown[]): SharepicVariant => ({
  id,
  canvasType: 'freeform',
  initialProps: {
    creatorSpec: {
      locale: 'de-DE',
      format: 'post-portrait',
      slides: slides ?? [
        {
          background: { kind: 'farbe', color: 'tanne' },
          position: 'mitte',
          align: 'links',
          items: [{ type: 'headline', lines: ['Busse statt Stau'] }],
          logo: false,
        },
      ],
    },
    attributions: [null],
  },
});

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADklEQVQImWPoAAMGCAUALK4GYSSeFPoAAAAASUVORK5CYII=';

/** No photo in the default variant, so the face gate never runs. */
const deps = {
  loadPhoto: () => Promise.resolve(null),
  detector: () => Promise.reject(new Error('detector must not run')),
};

describe.skipIf(!url)('sharepic_quality_samples gegen Postgres', () => {
  const dbName = `sharepicquality_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  async function newUser(consent: boolean | null): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO profiles (id, email, sharepic_quality_consent) VALUES ($1, $2, $3)`,
      [id, `${id}@example.invalid`, consent]
    );
    return id;
  }

  async function newThread(user: string, temporary = false): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, is_temporary) VALUES ($1, 'S', $2) RETURNING id`,
      [user, temporary]
    );
    return rows[0]!.id;
  }

  async function newCanvas(user: string): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO collaborative_documents (title, created_by, last_edited_by, document_subtype, is_public)
       VALUES ('Sharepic', $1, $1, 'canvas', false) RETURNING id`,
      [user]
    );
    return rows[0]!.id;
  }

  async function capture(user: string, opts: { thread?: string; v?: SharepicVariant } = {}) {
    const threadId = opts.thread ?? (await newThread(user));
    const canvasId = await newCanvas(user);
    const out = await captureSharepicSample(
      { userId: user, threadId, canvasId, variant: opts.v ?? variant(randomUUID()) },
      deps
    );
    return { out, canvasId };
  }

  const count = async () =>
    Number(
      (await pool.query<{ n: string }>(`SELECT count(*) AS n FROM sharepic_quality_samples`))
        .rows[0]!.n
    );

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
  });
  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });
  beforeEach(async () => {
    await pool.query(`DELETE FROM sharepic_quality_samples`);
  });

  it('stores only with consent', async () => {
    expect((await capture(await newUser(true))).out).toBe('stored');
    expect((await capture(await newUser(null))).out).toBe('no_consent');
    expect((await capture(await newUser(false))).out).toBe('no_consent');
    expect(await count()).toBe(1);
  });

  it('skips temporary chats and chats of someone else', async () => {
    const user = await newUser(true);
    const other = await newUser(true);
    expect((await capture(user, { thread: await newThread(user, true) })).out).toBe('no_consent');
    expect((await capture(user, { thread: await newThread(other) })).out).toBe('no_consent');
    expect(await count()).toBe(0);
  });

  it('stores and lists under the Friends consent alone', async () => {
    const user = await newUser(false);
    await pool.query(`UPDATE profiles SET friends_share_consent = true WHERE id = $1`, [user]);
    expect((await capture(user)).out).toBe('stored');
    expect((await listSharepicSamples(null)).items).toHaveLength(1);
    expect(await sweepExpiredSharepicSamples()).toBe(0);
  });

  it('keeps copies under the old consent when the Friends question is declined', async () => {
    const user = await newUser(true);
    await capture(user);
    await pool.query(`UPDATE profiles SET friends_share_consent = false WHERE id = $1`, [user]);
    expect(await deleteSharepicSamplesOf(user)).toBe(0);
    expect(await count()).toBe(1);
  });

  it('skips the chat with a Friend', async () => {
    const user = await newUser(true);
    const thread = await newThread(user);
    await pool.query(`UPDATE chat_threads SET friend_id = 'social' WHERE id = $1`, [thread]);
    expect((await capture(user, { thread })).out).toBe('no_consent');
  });

  it('skips own photos before any detector runs', async () => {
    const user = await newUser(true);
    const own = variant(randomUUID(), [
      {
        background: { kind: 'foto', filename: 'upload:1', textSeite: 'unten' },
        position: 'mitte',
        align: 'links',
        items: [{ type: 'headline', lines: ['Hallo'] }],
        logo: false,
      },
    ]);
    expect((await capture(user, { v: own })).out).toBe('own_photo');
  });

  it('lists newest first without the person, and pages by cursor', async () => {
    const user = await newUser(true);
    for (let i = 0; i < PAGE_SIZE + 2; i++) await capture(user);
    const first = await listSharepicSamples(null);
    expect(first.items).toHaveLength(PAGE_SIZE);
    expect(JSON.stringify(first.items)).not.toContain(user);
    expect(first.nextCursor).not.toBeNull();
    const second = await listSharepicSamples(first.nextCursor);
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const ids = new Set([...first.items, ...second.items].map((i) => i.canvasId));
    expect(ids.size).toBe(PAGE_SIZE + 2);
  });

  it('hides a sharepic in the Papierkorb and drops it with the canvas', async () => {
    const user = await newUser(true);
    const { canvasId } = await capture(user);
    await pool.query(
      `UPDATE collaborative_documents SET deleted_at = NOW(), is_deleted = true WHERE id = $1`,
      [canvasId]
    );
    expect((await listSharepicSamples(null)).items).toHaveLength(0);
    await pool.query(`DELETE FROM collaborative_documents WHERE id = $1`, [canvasId]);
    expect(await count()).toBe(0);
  });

  it('deletes every copy on revocation and with the account', async () => {
    const a = await newUser(true);
    const b = await newUser(true);
    await capture(a);
    await capture(a);
    await capture(b);
    await pool.query(`UPDATE profiles SET sharepic_quality_consent = false WHERE id = $1`, [a]);
    expect(await deleteSharepicSamplesOf(a)).toBe(2);
    await pool.query(`DELETE FROM profiles WHERE id = $1`, [b]);
    expect(await count()).toBe(0);
  });

  it('a revocation during the checks wins', async () => {
    const user = await newUser(true);
    const threadId = await newThread(user);
    const canvasId = await newCanvas(user);
    const out = await captureSharepicSample(
      {
        userId: user,
        threadId,
        canvasId,
        variant: variant(randomUUID(), [
          {
            background: { kind: 'foto', filename: 'stock.jpg', textSeite: 'unten' },
            position: 'mitte',
            align: 'links',
            items: [{ type: 'headline', lines: ['Hallo'] }],
            logo: false,
          },
        ]),
      },
      {
        loadPhoto: async () => {
          await pool.query(`UPDATE profiles SET sharepic_quality_consent = false WHERE id = $1`, [
            user,
          ]);
          return Buffer.from(PNG, 'base64');
        },
        detector: () => Promise.resolve({ detect: () => Promise.resolve([]) }),
      }
    );
    expect(out).toBe('no_consent');
    expect(await count()).toBe(0);
  });

  it('a revocation committing while the INSERT runs wins', async () => {
    const user = await newUser(true);
    const revoker = await pool.connect();
    try {
      await revoker.query('BEGIN');
      await revoker.query(`UPDATE profiles SET sharepic_quality_consent = false WHERE id = $1`, [
        user,
      ]);
      // The capture's first read still sees consent; its INSERT has to wait for the lock.
      const pending = capture(user);
      for (let i = 0; i < 100; i++) {
        const waiting = await pool.query(
          `SELECT 1 FROM pg_stat_activity
           WHERE wait_event_type = 'Lock' AND query LIKE 'INSERT INTO sharepic_quality_samples%'`
        );
        if (waiting.rowCount) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await revoker.query('COMMIT');
      expect((await pending).out).toBe('no_consent');
    } finally {
      revoker.release();
    }
    expect(await count()).toBe(0);
  });

  it('hides and sweeps copies whose person no longer consents', async () => {
    const user = await newUser(true);
    await capture(user);
    // A revocation whose delete failed: consent is off, the copy is still there.
    await pool.query(`UPDATE profiles SET sharepic_quality_consent = false WHERE id = $1`, [user]);
    expect((await listSharepicSamples(null)).items).toHaveLength(0);
    expect(await sweepExpiredSharepicSamples()).toBe(1);
    expect(await count()).toBe(0);
  });

  it('sweeps copies older than the retention period', async () => {
    const user = await newUser(true);
    const { canvasId } = await capture(user);
    await capture(user);
    await pool.query(
      `UPDATE sharepic_quality_samples SET created_at = NOW() - INTERVAL '91 days' WHERE canvas_id = $1`,
      [canvasId]
    );
    expect(await sweepExpiredSharepicSamples()).toBe(1);
    expect(await count()).toBe(1);
  });
});
