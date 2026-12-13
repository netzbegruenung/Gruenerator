/**
 * `friend_sharepics` gegen ein echtes PostgreSQL: Merkmale, Doppelschreiben, Kaskade,
 * Galerie (Keyset-Seiten, Stufe) und die Mindestgröße der Trends.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

import type { SharepicSpec, SharepicVariant } from '@gruenerator/contracts';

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

const { sharepicFeatures, logFriendSharepic, loadSharepicGallery, loadSharepicTrends } =
  await import('./friendSharepicLog.js');

const SPEC: SharepicSpec = {
  locale: 'de-DE',
  format: 'story-portrait',
  slides: [
    {
      background: { kind: 'farbe', color: 'tanne' },
      position: 'mitte',
      align: 'links',
      items: [
        { type: 'headline', lines: ['Busse statt Stau'] },
        { type: 'text', text: 'Mehr Takt, mehr Linien.' },
      ],
      logo: false,
    },
    {
      background: { kind: 'farbe', color: 'tanne' },
      position: 'mitte',
      align: 'links',
      items: [{ type: 'headline', lines: ['Jetzt'] }],
      logo: false,
    },
  ],
};

const variantOf = (id: string, spec: SharepicSpec | null = SPEC): SharepicVariant => ({
  id,
  canvasType: 'freeform',
  initialProps: spec ? { creatorSpec: spec } : {},
});

const DAY = '2026-12-10';

/** Wie `appendMessage`: der Aufruf läuft in der Transaktion der Nachricht. */
async function logInTx(
  key: { userId: string; friendId: string; day: string },
  variant: SharepicVariant
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await logFriendSharepic(client, key, variant);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

describe('sharepicFeatures', () => {
  it('reads the features of the creator spec', () => {
    expect(sharepicFeatures(variantOf('v1'))).toMatchObject({
      brand: null,
      format: 'story-portrait',
      thema: null,
      slideCount: 2,
      backgroundKind: 'farbe',
      itemTypes: ['headline', 'text'],
      text: 'Busse statt Stau Mehr Takt, mehr Linien.',
      textChars: 'Busse statt Stau Mehr Takt, mehr Linien.'.length,
    });
  });

  it('returns null without a creator spec or with one that does not parse', () => {
    expect(sharepicFeatures(variantOf('v1', null))).toBeNull();
    expect(
      sharepicFeatures({ ...variantOf('v1', null), initialProps: { creatorSpec: { slides: 3 } } })
    ).toBeNull();
  });
});

describe.skipIf(!url)('friend_sharepics gegen Postgres', () => {
  const dbName = `friendsharepics_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  /** A run of `user` on `day`, posted, with its sharepic logged. */
  async function seed(opts: {
    user: string;
    variantId: string;
    day?: string;
    topic?: string | null;
    lv?: string | null;
    createdAt?: string;
    signal?: string | undefined;
    spec?: SharepicSpec;
  }): Promise<void> {
    const day = opts.day ?? DAY;
    // Die Galerie zeigt nur Entwürfe, deren Nachricht und Thread es noch gibt.
    const thread = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, friend_id) VALUES ($1, 'S', 'social')
       ON CONFLICT DO NOTHING RETURNING id`,
      [opts.user]
    );
    const threadId =
      thread.rows[0]?.id ??
      (
        await pool.query<{ id: string }>(
          `SELECT id FROM chat_threads WHERE user_id = $1 AND friend_id = 'social'`,
          [opts.user]
        )
      ).rows[0]!.id;
    const message = await pool.query<{ id: string }>(
      `INSERT INTO chat_messages (thread_id, role, content) VALUES ($1, 'assistant', 'x') RETURNING id`,
      [threadId]
    );
    await pool.query(
      `INSERT INTO friend_runs (user_id, friend_id, day, outcome, refs, seen, kind, topic,
         landesverband, locale, sharepic_variant_id, thread_id, message_id)
       VALUES ($1, 'social', $2, 'posted', '[]', '[]', 'bund', $3, $4, 'de-DE', $5, $6, $7)
       ON CONFLICT DO NOTHING`,
      [
        opts.user,
        day,
        opts.topic ?? null,
        opts.lv ?? null,
        opts.variantId,
        threadId,
        message.rows[0]!.id,
      ]
    );
    await logInTx(
      { userId: opts.user, friendId: 'social', day },
      variantOf(opts.variantId, opts.spec ?? SPEC)
    );
    if (opts.createdAt) {
      await pool.query(`UPDATE friend_sharepics SET created_at = $2 WHERE variant_id = $1`, [
        opts.variantId,
        opts.createdAt,
      ]);
    }
    if (opts.signal) {
      await pool.query(
        `INSERT INTO friend_signals (user_id, friend_id, day, kind) VALUES ($1, 'social', $2, $3)`,
        [opts.user, day, opts.signal]
      );
    }
  }

  async function newUser(): Promise<string> {
    const id = randomUUID();
    await pool.query(`INSERT INTO profiles (id, email) VALUES ($1, $2)`, [
      id,
      `${id}@example.invalid`,
    ]);
    return id;
  }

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
    await pool.query(`DELETE FROM friend_runs`);
  });

  it('logs one row per drafted sharepic with its features', async () => {
    const user = await newUser();
    await seed({ user, variantId: 'v1', topic: 'verkehr' });
    const { rows } = await pool.query(`SELECT * FROM friend_sharepics WHERE variant_id = 'v1'`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      canvas_type: 'freeform',
      brand: null,
      format: 'story-portrait',
      thema: null,
      slide_count: 2,
      background_kind: 'farbe',
      item_types: ['headline', 'text'],
      text: 'Busse statt Stau Mehr Takt, mehr Linien.',
      text_chars: 40,
    });
    expect(rows[0].variant.id).toBe('v1');
  });

  it('ignores a second write of the same variant', async () => {
    const user = await newUser();
    await seed({ user, variantId: 'v1' });
    await logInTx(
      { userId: user, friendId: 'social', day: DAY },
      variantOf('v1', { ...SPEC, format: 'profile-square' })
    );
    const { rows } = await pool.query(`SELECT format FROM friend_sharepics`);
    expect(rows).toEqual([{ format: 'story-portrait' }]);
  });

  it('skips a variant without creator spec', async () => {
    const user = await newUser();
    await pool.query(
      `INSERT INTO friend_runs (user_id, friend_id, day, outcome, refs, seen)
       VALUES ($1, 'social', $2, 'posted', '[]', '[]')`,
      [user, DAY]
    );
    await logInTx({ userId: user, friendId: 'social', day: DAY }, variantOf('v9', null));
    expect((await pool.query(`SELECT 1 FROM friend_sharepics`)).rows).toHaveLength(0);
  });

  it('a failing write does not abort the surrounding transaction', async () => {
    const user = await newUser(); // keine friend_runs-Zeile: der Fremdschlüssel schlägt fehl
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await logFriendSharepic(
        client,
        { userId: user, friendId: 'social', day: DAY },
        variantOf('v7')
      );
      const still = await client.query('SELECT 1 AS ok');
      await client.query('COMMIT');
      expect(still.rows).toEqual([{ ok: 1 }]);
    } finally {
      client.release();
    }
    expect((await pool.query(`SELECT 1 FROM friend_sharepics`)).rows).toHaveLength(0);
  });

  it('rows disappear when the run is deleted', async () => {
    const user = await newUser();
    await seed({ user, variantId: 'v1' });
    await pool.query(`DELETE FROM friend_runs WHERE user_id = $1`, [user]);
    expect((await pool.query(`SELECT 1 FROM friend_sharepics`)).rows).toHaveLength(0);
  });

  it('hides drafts whose thread was deleted or trashed, or whose message is gone', async () => {
    // Ein Friend-Thread je Person: jeder Fall bekommt seine eigene Person.
    for (const id of ['keep', 'deleted', 'trashed', 'nomessage']) {
      await seed({ user: await newUser(), variantId: id });
    }
    const threadOf = async (variant: string): Promise<string> =>
      (
        await pool.query<{ thread_id: string }>(
          `SELECT thread_id FROM friend_runs WHERE sharepic_variant_id = $1`,
          [variant]
        )
      ).rows[0]!.thread_id;
    await pool.query(`DELETE FROM chat_threads WHERE id = $1`, [await threadOf('deleted')]);
    await pool.query(`UPDATE chat_threads SET deleted_at = NOW() WHERE id = $1`, [
      await threadOf('trashed'),
    ]);
    await pool.query(`DELETE FROM chat_messages WHERE thread_id = $1`, [
      await threadOf('nomessage'),
    ]);
    const { items } = await loadSharepicGallery({
      locale: null,
      landesverband: null,
      topic: null,
      days: 90,
      cursor: null,
    });
    expect(items.map((i) => i.variantId)).toEqual(['keep']);
  });

  it('pages the gallery by keyset, newest first, with the stage of the run', async () => {
    const user = await newUser();
    const ids: string[] = [];
    for (let i = 0; i < 26; i++) {
      const id = `g${String(i).padStart(2, '0')}`;
      ids.push(id);
      await seed({
        user,
        variantId: id,
        day: `2026-11-${String(i + 1).padStart(2, '0')}`,
        createdAt: new Date(Date.now() - (30 - i) * 60_000).toISOString(),
        topic: 'verkehr',
        signal: i === 25 ? 'copied_text' : undefined,
      });
    }
    const q = { locale: null, landesverband: null, topic: null, days: 90, cursor: null } as const;
    const first = await loadSharepicGallery(q);
    expect(first.items).toHaveLength(24);
    expect(first.items[0]).toMatchObject({ variantId: 'g25', stage: 2, topic: 'verkehr' });
    expect(first.nextCursor).not.toBeNull();
    const second = await loadSharepicGallery({ ...q, cursor: first.nextCursor });
    expect(second.items.map((i) => i.variantId)).toEqual(['g01', 'g00']);
    expect(second.nextCursor).toBeNull();
    // Keine Person verlässt die API.
    expect(JSON.stringify(first)).not.toContain(user);
    expect(Object.keys(first.items[0]!)).not.toContain('user_id');
  });

  it('trend rows below 5 people are dropped', async () => {
    const users = await Promise.all([1, 2, 3, 4, 5].map(newUser));
    // 5 Personen mit Thema verkehr, nur 4 mit klima.
    for (const [i, user] of users.entries()) {
      await seed({
        user,
        variantId: `t${i}`,
        topic: i < 4 ? 'klima' : 'verkehr',
        signal: i === 0 ? 'replied' : undefined,
      });
    }
    // Eine fünfte Person mit Thema verkehr fehlt noch: nur 1 → weg; klima hat 4 → weg.
    const q = { locale: 'de-DE', landesverband: null, days: 30, dimension: 'topic' } as const;
    expect(await loadSharepicTrends(q)).toEqual([]);

    // Format hat bei allen 5 denselben Wert: bleibt, Quote 1/5.
    const byFormat = await loadSharepicTrends({ ...q, dimension: 'format' });
    expect(byFormat).toHaveLength(1);
    expect(byFormat[0]).toMatchObject({
      value: 'story-portrait',
      drafts: 5,
      people: 5,
      reactionRate: 0.2,
    });
    // Je Baustein einmal; der Wochenwert ist ein Montag.
    const byItem = await loadSharepicTrends({ ...q, dimension: 'item_type' });
    expect(byItem.map((r) => r.value)).toEqual(['headline', 'text']);
    expect(new Date(`${byItem[0]!.week}T00:00:00Z`).getUTCDay()).toBe(1);
  });
});
