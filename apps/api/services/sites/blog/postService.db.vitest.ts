/**
 * Blog articles against a real PostgreSQL: the rev guard, roles, addresses, the frozen public
 * state, terms, the public readers and the trash. Runs only with `MIGRATIONS_TEST_DATABASE_URL`
 * and creates its own database, like `siteMembers.db.vitest.ts`.
 */
import { randomUUID } from 'node:crypto';
import { type AddressInfo, type Server } from 'node:net';
import { gzipSync } from 'node:zlib';

import { articleDocSchema, SITE_POST_CHANGED_CODE, sitePostSchema } from '@gruenerator/contracts';
import { blockNoteToHtml, docTextHash, PostgresPersistence } from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import express from 'express';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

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
  transactionQuery: async (client: pg.PoolClient, text: string, params?: unknown[]) =>
    (await client.query<Record<string, unknown>>(text, params)).rows,
  transactionExec: async (client: pg.PoolClient, text: string, params?: unknown[]) => {
    await client.query(text, params);
  },
};

/** What Hocuspocus shows of a document nobody has open: its loader, then its template. */
async function collabHtml(documentId: string): Promise<string> {
  const persistence = new PostgresPersistence(
    async (sql, params) => (await pool.query<Record<string, unknown>>(sql, params)).rows
  );
  const doc = new Y.Doc();
  const stored = await persistence.loadDocument(documentId);
  if (stored) Y.applyUpdate(doc, stored);
  const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  if (fragment.length === 0) await persistence.initializeWithTemplate(documentId, doc);
  return blockNoteToHtml(fragment);
}

const collab = {
  down: false,
  onRead: null as ((documentId: string) => Promise<void>) | null,
};

vi.mock('../../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock(
  '../../../database/services/PostgresService/PostgresService.js',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getPostgresInstance: () => adapter,
  })
);
// The collab service is not running: its read endpoint is rebuilt from the same functions.
vi.mock('../../docs/docContentService.js', async () => {
  const { HocuspocusInternalError } = await import('../../collab/hocuspocusInternal.js');
  return {
    readLiveDocument: async (documentId: string) => {
      await collab.onRead?.(documentId);
      if (collab.down) throw new HocuspocusInternalError('GET', documentId, 503, {});
      const html = await collabHtml(documentId);
      return { html, hash: docTextHash(html) };
    },
  };
});

const posts = await import('./postService.js');
const { publicArticle, publicPosts, publicTerm, hasPublicPosts } = await import('./publicBlog.js');
const { restoreSitePost, listTrashedSitePosts } = await import('./postTrash.js');
const { postOfDocument } = await import('./postDocument.js');
const { mountSiteBlogContractRouter } =
  await import('../../../routes/sites/siteBlogContractRouter.js');
const { default: documentController } = await import('../../../routes/docs/documentController.js');
const { siteRoleForDocument } = await import('../documentSiteRole.js');

const owner = randomUUID();
const editor = randomUUID();
const viewer = randomUUID();
const siteId = randomUUID();
const handle = `blog-${siteId.slice(0, 8)}`;

const body = articleDocSchema.parse({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ein Absatz.' }] }],
});

async function withServer(app: express.Express, run: (base: string) => Promise<void>) {
  const server = await new Promise<Server>((resolve) => {
    const listening: Server = app.listen(0, () => resolve(listening));
  });
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

function unwrap<T>(result: { ok: true; value: T } | { ok: false; reason: string }): T {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result)}`);
  return result.value;
}

const TEXT_IN_DOC = 'Den Text bearbeitest du jetzt im Dokument. Bitte aktualisiere die App.';

async function insertDoc(
  userId: string,
  { html = '', subtype = 'blank', title = 'Mein Doc', trashed = false } = {}
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO collaborative_documents
       (title, created_by, document_subtype, permissions, is_deleted, deleted_at)
     VALUES ($1, $2, $3, '{}', $4::boolean, CASE WHEN $4::boolean THEN now() END) RETURNING id`,
    [title, userId, subtype, trashed]
  );
  const id = rows[0]!.id;
  if (html) await writeText(id, html);
  return id;
}

/** Replaces the stored state of a document, as if someone had edited and Hocuspocus saved it. */
async function writeText(documentId: string, html: string): Promise<void> {
  const doc = new Y.Doc();
  injectHtmlIntoFragment(doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME), html);
  await pool.query(
    `INSERT INTO collaborative_documents_init (document_id, init_data) VALUES ($1, $2)
     ON CONFLICT (document_id) DO UPDATE SET init_data = EXCLUDED.init_data`,
    [documentId, gzipSync(Y.encodeStateAsUpdate(doc))]
  );
}

async function count(
  table: 'collaborative_documents' | 'collaborative_documents_init' | 'site_posts'
) {
  const { rows } = await pool.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`);
  return Number(rows[0]!.n);
}

async function storedHashes(postId: string) {
  const { rows } = await pool.query<{
    document_id: string;
    text_hash: string | null;
    published_text_hash: string | null;
  }>('SELECT document_id, text_hash, published_text_hash FROM site_posts WHERE id = $1', [postId]);
  return rows[0]!;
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

  it('creates drafts without an address; a viewer cannot write', async () => {
    const first = unwrap(await posts.createSitePost(editor, siteId, { title: 'Der neue Radweg' }));
    expect(first).toMatchObject({ slug: '', status: 'draft', rev: 1, title: 'Der neue Radweg' });
    const refused = await posts.createSitePost(viewer, siteId, { title: 'X' });
    expect(refused).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('zwei Entwürfe ohne Adresse auf derselben Website sind erlaubt', async () => {
    const one = unwrap(await posts.createSitePost(owner, siteId, {}));
    const two = unwrap(await posts.createSitePost(owner, siteId, {}));
    expect([one.slug, two.slug]).toEqual(['', '']);
    expect(one.documentId).not.toBe(two.documentId);
  });

  it('veraltete rev: 409', async () => {
    const taken = unwrap(await posts.createSitePost(owner, siteId, { slug: 'belegt' }));
    expect(taken.slug).toBe('belegt');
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
      slug: 'belegt',
    });
    expect(clash).toMatchObject({ ok: false, reason: 'conflict' });
  });

  it('ohne documentId entsteht ein Doc der anlegenden Person, gefüllt mit title und body', async () => {
    const post = unwrap(
      await posts.createSitePost(editor, siteId, { title: 'Aus dem Blog', body })
    );
    const { rows } = await pool.query(
      `SELECT title, created_by, document_subtype, permissions, is_public
         FROM collaborative_documents WHERE id = $1`,
      [post.documentId]
    );
    expect(rows[0]).toMatchObject({
      title: 'Aus dem Blog',
      created_by: editor,
      document_subtype: 'blank',
      is_public: false,
    });
    expect((rows[0] as { permissions: object }).permissions).toHaveProperty(
      [editor, 'level'],
      'owner'
    );
    expect(post.title).toBe('Aus dem Blog');
    expect(JSON.stringify(post.body)).toContain('Ein Absatz.');
    const untitled = unwrap(await posts.createSitePost(editor, siteId, {}));
    expect(untitled.title).toBe('Neues Dokument');
  });

  it('text_hash steht direkt nach Anlegen und Verbinden', async () => {
    const created = [
      unwrap(await posts.createSitePost(owner, siteId, { title: 'Mit Text', body })),
      unwrap(await posts.createSitePost(owner, siteId, {})),
      unwrap(await posts.createSitePost(owner, siteId, { title: 'Nur Titel' })),
    ];
    const connected = [
      await insertDoc(owner, { html: '<h2>A</h2><p>B</p>' }),
      await insertDoc(owner),
      // Never opened: Hocuspocus fills it from the template of its kind.
      await insertDoc(owner, { subtype: 'antrag' }),
    ];
    for (const documentId of connected) {
      created.push(unwrap(await posts.createSitePost(owner, siteId, { documentId })));
    }
    for (const post of created) {
      const stored = await storedHashes(post.id);
      expect(stored.text_hash).toBe(docTextHash(await collabHtml(stored.document_id)));
      expect(stored.published_text_hash).toBeNull();
    }
  });

  it('scheitert das Einfügen des Artikels, bleibt auch kein Doc zurück', async () => {
    unwrap(await posts.createSitePost(owner, siteId, { slug: 'einmalig' }));
    const before = [
      await count('collaborative_documents'),
      await count('collaborative_documents_init'),
    ];
    const clash = await posts.createSitePost(owner, siteId, {
      slug: 'einmalig',
      title: 'Zweiter',
      body,
    });
    expect(clash).toMatchObject({ ok: false, reason: 'conflict' });
    expect([
      await count('collaborative_documents'),
      await count('collaborative_documents_init'),
    ]).toEqual(before);
  });

  it('does not hold the document row while it asks the collab service', async () => {
    const documentId = await insertDoc(owner, { html: '<p>Frei</p>' });
    let locked: boolean | null = null;
    collab.onRead = async (id) => {
      if (locked !== null) return;
      locked = await pool
        .query('SELECT 1 FROM collaborative_documents WHERE id = $1 FOR UPDATE NOWAIT', [id])
        .then(
          () => false,
          () => true
        );
    };
    try {
      unwrap(await posts.createSitePost(owner, siteId, { documentId }));
    } finally {
      collab.onRead = null;
    }
    expect(locked).toBe(false);
  });

  it('answers who may not connect with the access refusal, even without the collab service', async () => {
    const documentId = await insertDoc(owner);
    collab.down = true;
    try {
      expect(await posts.createSitePost(viewer, siteId, { documentId })).toMatchObject({
        ok: false,
        reason: 'forbidden',
      });
      expect(await posts.createSitePost(editor, siteId, { documentId })).toMatchObject({
        ok: false,
        reason: 'not_found',
      });
    } finally {
      collab.down = false;
    }
  });

  it("answers someone else's unreadable document like a missing one", async () => {
    const documentId = await insertDoc(owner);
    const foreign = await posts.createSitePost(editor, siteId, { documentId });
    expect(foreign).toEqual(
      await posts.createSitePost(editor, siteId, { documentId: randomUUID() })
    );
    expect(foreign).toMatchObject({ ok: false, reason: 'not_found' });
  });

  it('finds an article for the chat without the collab service, with the same rights', async () => {
    const post = unwrap(await posts.createSitePost(owner, siteId, { title: 'Für den Chat' }));
    collab.down = true;
    try {
      expect(unwrap(await posts.findSitePost(viewer, siteId, post.id))).toEqual({
        id: post.id,
        title: 'Für den Chat',
      });
      expect(await posts.findSitePost(randomUUID(), siteId, post.id)).toMatchObject({ ok: false });
      unwrap(await posts.trashSitePost(owner, siteId, post.id));
      expect(await posts.findSitePost(owner, siteId, post.id)).toMatchObject({
        ok: false,
        reason: 'not_found',
      });
    } finally {
      collab.down = false;
    }
  });

  it('nur wer das Doc besitzt, verbindet es; Website-Viewer bekommen 403', async () => {
    const documentId = await insertDoc(owner, { html: '<p>Meins</p>' });
    await pool.query(`UPDATE collaborative_documents SET permissions = $2 WHERE id = $1`, [
      documentId,
      JSON.stringify({ [editor]: { level: 'editor' } }),
    ]);
    const before = await count('site_posts');
    expect(await posts.createSitePost(editor, siteId, { documentId })).toMatchObject({
      ok: false,
      reason: 'forbidden',
    });
    const own = await insertDoc(viewer);
    expect(await posts.createSitePost(viewer, siteId, { documentId: own })).toMatchObject({
      ok: false,
      reason: 'forbidden',
    });
    expect(await count('site_posts')).toBe(before);
    const post = unwrap(await posts.createSitePost(owner, siteId, { documentId }));
    expect(post).toMatchObject({ documentId, title: 'Mein Doc' });
    expect(JSON.stringify(post.body)).toContain('Meins');
  });

  it('refuses text together with a documentId instead of dropping it', async () => {
    const documentId = await insertDoc(owner);
    expect(await posts.createSitePost(owner, siteId, { documentId, title: 'X' })).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
  });

  it.each([
    ['sheets', false],
    ['tabelle', false],
    ['boards', false],
    ['canvas', false],
    ['blank', true],
  ])(
    'Tabellen, Boards und Docs im Papierkorb lassen sich nicht verbinden (%s)',
    async (subtype, trashed) => {
      const documentId = await insertDoc(owner, { subtype, trashed });
      expect(await posts.createSitePost(owner, siteId, { documentId })).toMatchObject({
        ok: false,
        reason: 'not_found',
      });
    }
  );

  it('zwei gleichzeitige Verbindungen desselben Docs: eine 201, eine 409, ein Artikel', async () => {
    const documentId = await insertDoc(owner, { html: '<p>Doppelt</p>' });
    const results = await Promise.all([
      posts.createSitePost(owner, siteId, { documentId }),
      posts.createSitePost(owner, siteId, { documentId }),
    ]);
    expect(results.map((r) => (r.ok ? 'ok' : r.reason)).sort()).toEqual(['conflict', 'ok']);
    // The row lock decides, not the unique index behind it.
    expect(results.find((r) => !r.ok)).toMatchObject({
      message: 'Dieses Dokument ist schon ein Artikel',
    });
    const { rows } = await pool.query('SELECT 1 FROM site_posts WHERE document_id = $1', [
      documentId,
    ]);
    expect(rows).toHaveLength(1);
  });

  it('updateSitePost mit title oder body: 400, nichts gespeichert', async () => {
    const post = unwrap(await posts.createSitePost(owner, siteId, { title: 'Fest', body }));
    for (const change of [{ title: 'Neu' }, { body }]) {
      expect(
        await posts.updateSitePost(owner, siteId, post.id, {
          rev: post.rev,
          excerpt: 'Auch nicht',
          ...change,
        })
      ).toMatchObject({ ok: false, reason: 'invalid', message: TEXT_IN_DOC });
    }
    const after = unwrap(await posts.getSitePost(owner, siteId, post.id));
    expect(after).toMatchObject({ rev: post.rev, excerpt: '', title: 'Fest' });
  });

  it('reads title and text from the live document and searches the document title', async () => {
    const post = unwrap(await posts.createSitePost(owner, siteId, { title: 'Alt' }));
    await pool.query('UPDATE collaborative_documents SET title = $2 WHERE id = $1', [
      post.documentId,
      'Zebrastreifen',
    ]);
    await writeText(post.documentId!, '<p>Nur im Dokument</p>');
    const read = unwrap(await posts.getSitePost(viewer, siteId, post.id));
    expect(read.title).toBe('Zebrastreifen');
    expect(JSON.stringify(read.body)).toContain('Nur im Dokument');
    const found = unwrap(await posts.listSitePosts(viewer, siteId, { q: 'zebra' }));
    expect(found.posts).toEqual([
      expect.objectContaining({ id: post.id, title: 'Zebrastreifen', documentId: post.documentId }),
    ]);
    expect(
      unwrap(await posts.listSitePosts(viewer, siteId, { q: 'Alt' })).posts
    ).not.toContainEqual(expect.objectContaining({ id: post.id }));
  });

  it('answers unavailable when the document cannot be read, and still lists', async () => {
    const post = unwrap(await posts.createSitePost(owner, siteId, { title: 'Unlesbar' }));
    const documentId = await insertDoc(owner);
    const before = await count('site_posts');
    collab.down = true;
    try {
      expect(await posts.getSitePost(owner, siteId, post.id)).toMatchObject({
        ok: false,
        reason: 'unavailable',
      });
      expect(
        await posts.updateSitePost(owner, siteId, post.id, { rev: post.rev, excerpt: 'Nein' })
      ).toMatchObject({ ok: false, reason: 'unavailable' });
      expect(await posts.createSitePost(owner, siteId, { documentId })).toMatchObject({
        ok: false,
        reason: 'unavailable',
      });
      expect(await count('site_posts')).toBe(before);
      expect(
        await posts.publishSitePost(owner, siteId, post.id, { action: 'publish', rev: post.rev })
      ).toMatchObject({ ok: false, reason: 'unavailable' });
      const offline = unwrap(
        await posts.publishSitePost(owner, siteId, post.id, { action: 'unpublish', rev: post.rev })
      );
      expect(offline).toMatchObject({ status: 'draft', rev: post.rev + 1 });
      expect(
        unwrap(await posts.listSitePosts(owner, siteId, { q: 'Unlesbar' })).posts
      ).toHaveLength(1);
      // Creating needs no collab service: the text is what was just written.
      expect((await posts.createSitePost(owner, siteId, { title: 'Ohne Dienst' })).ok).toBe(true);
    } finally {
      collab.down = false;
    }
    expect(unwrap(await posts.getSitePost(owner, siteId, post.id)).rev).toBe(post.rev + 1);
  });

  it('keeps an article without a document readable, listed and deletable', async () => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO site_posts (site_id, slug, title, body)
       VALUES ($1, 'von-frueher', 'Von früher', $2) RETURNING id`,
      [siteId, JSON.stringify(body)]
    );
    const id = rows[0]!.id;
    const read = unwrap(await posts.getSitePost(owner, siteId, id));
    expect(read).toMatchObject({ documentId: null, title: 'Von früher' });
    expect(JSON.stringify(read.body)).toContain('Ein Absatz.');
    expect(unwrap(await posts.listSitePosts(owner, siteId, { q: 'früher' })).posts).toHaveLength(1);
    expect(
      await posts.publishSitePost(owner, siteId, id, { action: 'publish', rev: read.rev })
    ).toMatchObject({
      ok: false,
      reason: 'invalid',
      message: 'Dieser Artikel hat noch kein Dokument.',
    });
    expect(
      await posts.updateSitePost(owner, siteId, id, { rev: read.rev, title: 'X' })
    ).toMatchObject({ ok: false, reason: 'invalid', message: TEXT_IN_DOC });
    unwrap(await posts.publishSitePost(owner, siteId, id, { action: 'unpublish', rev: read.rev }));
    unwrap(await posts.trashSitePost(owner, siteId, id));
  });

  it('ein Artikel mit 50.000 Zeichen lässt sich lesen und auflisten', async () => {
    const documentId = await insertDoc(owner, {
      title: 'Lang',
      html: `<p>${'a'.repeat(50_000)}</p>`,
    });
    const post = unwrap(await posts.createSitePost(owner, siteId, { documentId }));
    const read = unwrap(await posts.getSitePost(owner, siteId, post.id));
    expect(JSON.stringify(read.body).length).toBeGreaterThan(50_000);
    expect(sitePostSchema.safeParse(read).success).toBe(true);
    expect(unwrap(await posts.listSitePosts(owner, siteId, { q: 'Lang' })).posts).toHaveLength(1);
  });

  it('postOfDocument answers only people with a role on the site', async () => {
    const post = unwrap(await posts.createSitePost(editor, siteId, { title: 'Wo' }));
    expect(await postOfDocument(viewer, post.documentId!)).toEqual({
      siteId,
      postId: post.id,
      siteTitle: 'T',
      subdomain: handle,
      role: 'viewer',
    });
    expect(await postOfDocument(randomUUID(), post.documentId!)).toBeNull();
    expect(await postOfDocument(owner, randomUUID())).toBeNull();
    expect(await postOfDocument(owner, 'kein-doc')).toBeNull();
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    expect(await postOfDocument(viewer, post.documentId!)).toBeNull();
    const trashed = await listTrashedSitePosts(owner, { limit: 100, before: null });
    expect(trashed).toContainEqual(expect.objectContaining({ id: post.id, title: 'Wo' }));
  });

  it('die Kopie eines Docs mit Artikel hat keinen Artikel und keinen Teamzugriff', async () => {
    const post = unwrap(await posts.createSitePost(owner, siteId, { title: 'Original', body }));
    const app = express();
    app.use((req, _res, next) => {
      (req as { user?: { id: string } }).user = { id: owner };
      next();
    });
    app.use('/api/docs', documentController);
    await withServer(app, async (base) => {
      const res = await fetch(`${base}/api/docs/${post.documentId}/duplicate`, { method: 'POST' });
      expect(res.status).toBe(201);
      const copy = (await res.json()) as { id: string };
      expect(await postOfDocument(owner, copy.id)).toBeNull();
      expect(await siteRoleForDocument(copy.id, editor)).toBeNull();
      const { rows } = await pool.query('SELECT 1 FROM site_posts WHERE document_id = $1', [
        copy.id,
      ]);
      expect(rows).toHaveLength(0);
    });
  });

  it('serves documentId, by-document and 503 over HTTP', async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as { user?: { id: string } }).user = { id: owner };
      next();
    });
    mountSiteBlogContractRouter(app);
    await withServer(app, async (base) => {
      const documentId = await insertDoc(owner, { html: '<p>Per HTTP</p>' });
      const json = { 'content-type': 'application/json' };
      const created = await fetch(`${base}/api/sites/${siteId}/posts`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ documentId }),
      });
      expect(created.status).toBe(201);
      const { post } = (await created.json()) as { post: { id: string; documentId: string } };
      expect(post.documentId).toBe(documentId);
      const found = await fetch(`${base}/api/sites/by-document/${documentId}`);
      expect(await found.json()).toMatchObject({ post: { postId: post.id, role: 'admin' } });
      const none = await fetch(`${base}/api/sites/by-document/${randomUUID()}`);
      expect([none.status, await none.json()]).toEqual([200, { post: null }]);
      const textWrite = await fetch(`${base}/api/sites/${siteId}/posts/${post.id}`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ rev: 1, body: { type: 'doc' } }),
      });
      expect([textWrite.status, await textWrite.json()]).toEqual([400, { error: TEXT_IN_DOC }]);
      collab.down = true;
      try {
        const down = await fetch(`${base}/api/sites/${siteId}/posts/${post.id}`);
        expect(down.status).toBe(503);
      } finally {
        collab.down = false;
      }
    });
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
    const changedNow = async () =>
      unwrap(await posts.getSitePost(editor, siteId, draft.id)).hasUnpublishedChanges;
    await pool.query('UPDATE collaborative_documents SET title = $2 WHERE id = $1', [
      draft.documentId,
      'Entwurf',
    ]);
    expect(await changedNow()).toBe(true);
    await pool.query('UPDATE collaborative_documents SET title = $2 WHERE id = $1', [
      draft.documentId,
      'Schulhof',
    ]);
    expect(await changedNow()).toBe(false);
    // The store hook of the collab service writes the new hash.
    const { text_hash } = await storedHashes(draft.id);
    await pool.query(`UPDATE site_posts SET text_hash = 'anders' WHERE id = $1`, [draft.id]);
    expect(await changedNow()).toBe(true);
    await pool.query('UPDATE site_posts SET text_hash = $2 WHERE id = $1', [draft.id, text_hash]);
    const edited = unwrap(
      await posts.updateSitePost(editor, siteId, draft.id, { rev: live.rev, excerpt: 'Neu' })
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
