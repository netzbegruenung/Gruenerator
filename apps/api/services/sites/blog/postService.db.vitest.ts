/**
 * Blog articles against a real PostgreSQL: the rev guard, roles, addresses, the frozen public
 * state, terms, the public readers and the trash. Runs only with `MIGRATIONS_TEST_DATABASE_URL`
 * and creates its own database, like `siteMembers.db.vitest.ts`.
 */
import { randomUUID } from 'node:crypto';

import { articleDocSchema, SITE_POST_CHANGED_CODE } from '@gruenerator/contracts';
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
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
  async transaction<T>(callback: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};

vi.mock('../../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const posts = await import('./postService.js');
const { publicArticle, publicPosts, publicTerm, hasPublicPosts } = await import('./publicBlog.js');
const { restoreSitePost } = await import('./postTrash.js');

const owner = randomUUID();
const editor = randomUUID();
const viewer = randomUUID();
const siteId = randomUUID();
const handle = `blog-${siteId.slice(0, 8)}`;

const body = articleDocSchema.parse({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ein Absatz.' }] }],
});

function unwrap<T>(result: { ok: true; value: T } | { ok: false; reason: string }): T {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result)}`);
  return result.value;
}

describe.skipIf(!url)('Blog-Artikel (postService)', () => {
  const dbName = `site_posts_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [owner, editor, viewer]) {
      await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [id, 'P']);
    }
    await pool.query(
      `INSERT INTO user_sites (id, user_id, subdomain, site_title) VALUES ($1, $2, $3, 'T')`,
      [siteId, owner, handle]
    );
    for (const [user, role] of [
      [owner, 'admin'],
      [editor, 'editor'],
      [viewer, 'viewer'],
    ] as const) {
      await pool.query('INSERT INTO site_members (site_id, user_id, role) VALUES ($1, $2, $3)', [
        siteId,
        user,
        role,
      ]);
    }
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  it('creates drafts with a free address from the title; a viewer cannot write', async () => {
    const first = unwrap(await posts.createSitePost(editor, siteId, { title: 'Der neue Radweg' }));
    expect(first).toMatchObject({ slug: 'der-neue-radweg', status: 'draft', rev: 1 });
    const second = unwrap(await posts.createSitePost(owner, siteId, { title: 'Der neue Radweg' }));
    expect(second.slug).toBe('der-neue-radweg-2');
    const refused = await posts.createSitePost(viewer, siteId, { title: 'X' });
    expect(refused).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('lets the address follow the title until someone chooses one', async () => {
    const empty = unwrap(await posts.createSitePost(owner, siteId, {}));
    expect(empty.slug).toMatch(/^artikel(-\d+)?$/);
    const titled = unwrap(
      await posts.updateSitePost(owner, siteId, empty.id, { rev: empty.rev, title: 'Tempo 30' })
    );
    expect(titled.slug).toBe('tempo-30');
    const renamed = unwrap(
      await posts.updateSitePost(owner, siteId, empty.id, { rev: titled.rev, title: 'Tempo 20' })
    );
    expect(renamed.slug).toBe('tempo-20');
    const chosen = unwrap(
      await posts.updateSitePost(owner, siteId, empty.id, { rev: renamed.rev, slug: 'mein-weg' })
    );
    const kept = unwrap(
      await posts.updateSitePost(owner, siteId, empty.id, { rev: chosen.rev, title: 'Anders' })
    );
    expect(kept.slug).toBe('mein-weg');
  });

  it('refuses a write on a stale rev and an address another article holds', async () => {
    const post = unwrap(await posts.createSitePost(owner, siteId, { title: 'Rev' }));
    const saved = unwrap(
      await posts.updateSitePost(owner, siteId, post.id, { rev: post.rev, excerpt: 'Neu' })
    );
    expect(saved.rev).toBe(post.rev + 1);
    const stale = await posts.updateSitePost(owner, siteId, post.id, {
      rev: post.rev,
      excerpt: 'Alt',
    });
    expect(stale).toMatchObject({ ok: false, reason: 'conflict', code: SITE_POST_CHANGED_CODE });
    const clash = await posts.updateSitePost(owner, siteId, post.id, {
      rev: saved.rev,
      slug: 'der-neue-radweg',
    });
    expect(clash).toMatchObject({ ok: false, reason: 'conflict' });
  });

  it('only an admin publishes; the public state stays frozen until the next publish', async () => {
    const draft = unwrap(
      await posts.createSitePost(editor, siteId, {
        title: 'Schulhof',
        body,
        categories: ['Bildung'],
        tags: ['Schule', 'Grün'],
      })
    );
    expect(draft.categories.map((c) => c.name)).toEqual(['Bildung']);
    const byEditor = await posts.publishSitePost(editor, siteId, draft.id, {
      action: 'publish',
      rev: draft.rev,
    });
    expect(byEditor).toMatchObject({ ok: false, reason: 'forbidden' });

    const empty = unwrap(await posts.createSitePost(owner, siteId, { title: 'Leer' }));
    const refused = await posts.publishSitePost(owner, siteId, empty.id, {
      action: 'publish',
      rev: empty.rev,
    });
    expect(refused).toMatchObject({ ok: false, reason: 'invalid' });

    const live = unwrap(
      await posts.publishSitePost(owner, siteId, draft.id, { action: 'publish', rev: draft.rev })
    );
    expect(live).toMatchObject({ status: 'published', hasUnpublishedChanges: false });
    const edited = unwrap(
      await posts.updateSitePost(editor, siteId, draft.id, { rev: live.rev, title: 'Entwurf' })
    );
    expect(edited.hasUnpublishedChanges).toBe(true);
    expect((await publicArticle(handle, 'schulhof'))?.post.title).toBe('Schulhof');
    expect(await publicTerm(handle, 'tag', 'schule')).toEqual({ slug: 'schule', name: 'Schule' });
    expect(await publicTerm(handle, 'category', 'unbekannt')).toBeNull();
  });

  it('lists newest first with neighbours, and the trash brings an article back as a draft', async () => {
    const make = async (title: string) => {
      const p = unwrap(await posts.createSitePost(owner, siteId, { title, body }));
      return unwrap(
        await posts.publishSitePost(owner, siteId, p.id, { action: 'publish', rev: p.rev })
      );
    };
    await make('Eins');
    const zwei = await make('Zwei');
    await make('Drei');
    const page = await publicPosts(handle, { limit: 2 });
    expect(page.posts.map((p) => p.slug)).toEqual(['drei', 'zwei']);
    expect(page.total).toBeGreaterThanOrEqual(4);
    const article = await publicArticle(handle, 'zwei');
    expect(article?.newer?.slug).toBe('drei');
    expect(article?.older?.slug).toBe('eins');

    unwrap(await posts.trashSitePost(owner, siteId, zwei.id));
    expect(await publicArticle(handle, 'zwei')).toBeNull();
    expect((await publicArticle(handle, 'drei'))?.older?.slug).toBe('eins');
    expect(await restoreSitePost(owner, zwei.id)).toBe('ok');
    const back = unwrap(await posts.getSitePost(owner, siteId, zwei.id));
    expect(back).toMatchObject({ status: 'draft' });
    expect(await publicArticle(handle, 'zwei')).toBeNull();
    expect(await hasPublicPosts(handle)).toBe(true);
  });
});
