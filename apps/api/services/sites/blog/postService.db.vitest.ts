/**
 * Blog articles against a real PostgreSQL: the rev guard, roles, addresses, the frozen public
 * state, terms, the public readers and the trash. Runs only with `MIGRATIONS_TEST_DATABASE_URL`
 * and creates its own database, like `siteMembers.db.vitest.ts`.
 */
import { randomUUID } from 'node:crypto';
import { type AddressInfo, type Server } from 'node:net';
import { gzipSync } from 'node:zlib';

import {
  SITE_POST_CHANGED_CODE,
  sitePostPreviewSchema,
  sitePostSchema,
} from '@gruenerator/contracts';
import {
  blockNoteToHtml,
  docSignals,
  type DocSignals,
  docTextHash,
  PostgresPersistence,
} from '@gruenerator/hocuspocus';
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
async function collabFragment(documentId: string): Promise<Y.XmlFragment> {
  const persistence = new PostgresPersistence(
    async (sql, params) => (await pool.query<Record<string, unknown>>(sql, params)).rows
  );
  const doc = new Y.Doc();
  const stored = await persistence.loadDocument(documentId);
  if (stored) Y.applyUpdate(doc, stored);
  const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  if (fragment.length === 0) await persistence.initializeWithTemplate(documentId, doc);
  return fragment;
}

const collabHtml = async (documentId: string): Promise<string> =>
  blockNoteToHtml(await collabFragment(documentId));

const collab = {
  down: false,
  onRead: null as ((documentId: string) => Promise<void>) | null,
  /** Runs after the text was read, before the caller gets it. */
  afterRead: null as ((documentId: string, hash: string) => Promise<void>) | null,
  /** Text an open editor holds that the store hook has not saved yet. */
  unsaved: new Map<string, string>(),
  /** Signals on top of what the stored document gives. */
  signals: new Map<string, Partial<DocSignals>>(),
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
      const fragment = await collabFragment(documentId);
      const html = collab.unsaved.get(documentId) ?? blockNoteToHtml(fragment);
      const hash = docTextHash(html);
      const signals = { ...docSignals(fragment), ...collab.signals.get(documentId) };
      await collab.afterRead?.(documentId, hash);
      return { html, hash, signals };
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

const HTML = '<p>Ein Absatz.</p>';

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

/** An app that answers as `userId`, listening while `run` runs. */
async function asUser(
  userId: string,
  mount: (app: express.Express) => void,
  run: (base: string) => Promise<void>
) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as { user?: { id: string } }).user = { id: userId };
    next();
  });
  mount(app);
  await withServer(app, run);
}

/** While the collab service is not answering. */
async function whileDown(run: () => Promise<void>) {
  collab.down = true;
  try {
    await run();
  } finally {
    collab.down = false;
  }
}

function unwrap<T>(result: { ok: true; value: T } | { ok: false; reason: string }): T {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result)}`);
  return result.value;
}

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

  /** An article of the owner with a title and a text, ready to publish. */
  const draft = async (title: string) =>
    unwrap(await posts.createSitePost(owner, siteId, { title }, HTML));
  const publish = (post: { id: string; rev: number }, user = owner) =>
    posts.publishSitePost(user, siteId, post.id, { action: 'publish', rev: post.rev });
  const unpublish = (post: { id: string; rev: number }) =>
    posts.publishSitePost(owner, siteId, post.id, { action: 'unpublish', rev: post.rev });
  const read = async (postId: string, user = owner) =>
    unwrap(await posts.getSitePost(user, siteId, postId));
  const preview = async (postId: string, user = owner) =>
    unwrap(await posts.previewSitePost(user, siteId, postId));
  const storedPublished = async (postId: string) => {
    const { rows } = await pool.query<{ published: unknown; status: string; rev: number }>(
      'SELECT published, status, rev FROM site_posts WHERE id = $1',
      [postId]
    );
    return rows[0]!;
  };
  const setTitle = (documentId: string, title: string) =>
    pool.query('UPDATE collaborative_documents SET title = $2 WHERE id = $1', [documentId, title]);
  /** What the store hook of the collab service does. */
  const storeHash = (documentId: string, hash: string) =>
    pool.query('UPDATE site_posts SET text_hash = $2 WHERE document_id = $1', [documentId, hash]);

  it('creates a draft with a document of the creating person; a viewer cannot write', async () => {
    const post = unwrap(
      await posts.createSitePost(editor, siteId, { title: 'Aus dem Blog' }, HTML)
    );
    expect(post).toMatchObject({ slug: '', status: 'draft', rev: 1, title: 'Aus dem Blog' });
    expect(JSON.stringify((await preview(post.id)).post.body)).toContain('Ein Absatz.');
    const { rows } = await pool.query<{ permissions: object }>(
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
    expect(rows[0]!.permissions).toHaveProperty([editor, 'level'], 'owner');
    expect(unwrap(await posts.createSitePost(editor, siteId, {})).title).toBe('Neues Dokument');
    expect(await posts.createSitePost(viewer, siteId, { title: 'X' })).toMatchObject({
      ok: false,
      reason: 'forbidden',
    });
  });

  it('text_hash steht direkt nach Anlegen und Verbinden', async () => {
    const created = [await draft('Mit Text')];
    // The second one was never opened: Hocuspocus fills it from the template of its kind.
    for (const documentId of [
      await insertDoc(owner, { html: '<h2>A</h2><p>B</p>' }),
      await insertDoc(owner, { subtype: 'antrag' }),
    ]) {
      created.push(unwrap(await posts.createSitePost(owner, siteId, { documentId })));
    }
    for (const post of created) {
      const stored = await storedHashes(post.id);
      expect(stored.text_hash).toBe(docTextHash(await collabHtml(stored.document_id)));
      expect(stored.published_text_hash).toBeNull();
    }
  });

  it('veraltete rev und vergebene Adresse: 409', async () => {
    unwrap(await posts.createSitePost(owner, siteId, { slug: 'belegt' }));
    const post = await draft('Rev');
    const update = (rev: number, change: { excerpt?: string; slug?: string }) =>
      posts.updateSitePost(owner, siteId, post.id, { rev, ...change });
    const saved = unwrap(await update(post.rev, { excerpt: 'Neu' }));
    expect(saved.rev).toBe(post.rev + 1);
    expect(await update(post.rev, { excerpt: 'Alt' })).toMatchObject({
      ok: false,
      reason: 'conflict',
      code: SITE_POST_CHANGED_CODE,
    });
    expect(await update(saved.rev, { slug: 'belegt' })).toMatchObject({
      ok: false,
      reason: 'conflict',
    });
    // A failed insert leaves no document behind.
    const documents = () =>
      Promise.all([count('collaborative_documents'), count('collaborative_documents_init')]);
    const before = await documents();
    expect(await posts.createSitePost(owner, siteId, { slug: 'belegt' }, HTML)).toMatchObject({
      ok: false,
      reason: 'conflict',
    });
    expect(await documents()).toEqual(before);
  });

  it('auch wer das Doc laut Freigabe mitbesitzt, verbindet es', async () => {
    const documentId = await insertDoc(owner);
    await pool.query(`UPDATE collaborative_documents SET permissions = $2 WHERE id = $1`, [
      documentId,
      JSON.stringify({ [editor]: { level: 'owner' }, [viewer]: { level: 'owner' } }),
    ]);
    expect(await posts.createSitePost(viewer, siteId, { documentId })).toMatchObject({
      ok: false,
      reason: 'forbidden',
    });
    expect(unwrap(await posts.createSitePost(editor, siteId, { documentId }))).toMatchObject({
      documentId,
    });
  });

  it('nur wer das Doc besitzt und auf der Website schreibt, verbindet es', async () => {
    const documentId = await insertDoc(owner, { html: '<p>Meins</p>' });
    const shared = await insertDoc(owner);
    await pool.query(`UPDATE collaborative_documents SET permissions = $2 WHERE id = $1`, [
      shared,
      JSON.stringify({ [editor]: { level: 'editor' } }),
    ]);
    const before = await count('site_posts');
    const connect = (user: string, id: string) =>
      posts.createSitePost(user, siteId, { documentId: id });
    // Access is decided before the collab service is asked.
    await whileDown(async () => {
      expect(await connect(editor, shared)).toMatchObject({ ok: false, reason: 'forbidden' });
      expect(await connect(viewer, await insertDoc(viewer))).toMatchObject({
        ok: false,
        reason: 'forbidden',
      });
      // Someone else's unreadable document answers like a missing one.
      const foreign = await connect(editor, documentId);
      expect(foreign).toMatchObject({ ok: false, reason: 'not_found' });
      expect(foreign).toEqual(await connect(editor, randomUUID()));
    });
    for (const [subtype, trashed] of [
      ['sheets', false],
      ['tabelle', false],
      ['boards', false],
      ['canvas', false],
      ['blank', true],
    ] as const) {
      const other = await insertDoc(owner, { subtype, trashed });
      expect(await connect(owner, other), subtype).toMatchObject({
        ok: false,
        reason: 'not_found',
      });
    }
    expect(await count('site_posts')).toBe(before);
    const post = unwrap(await connect(owner, documentId));
    expect(post).toMatchObject({ documentId, title: 'Mein Doc' });
    expect(JSON.stringify((await preview(post.id)).post.body)).toContain('Meins');
  });

  it('zwei gleichzeitige Verbindungen oder Veröffentlichungen: eine gelingt, eine 409', async () => {
    const race = async <T extends { ok: boolean }>(run: () => Promise<T>) => {
      const results = await Promise.all([run(), run()]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      return results.find((r) => !r.ok);
    };
    const documentId = await insertDoc(owner, { html: '<p>Doppelt</p>' });
    // The row lock decides, not the unique index behind it.
    expect(await race(() => posts.createSitePost(owner, siteId, { documentId }))).toMatchObject({
      reason: 'conflict',
      message: 'Dieses Dokument ist schon ein Artikel',
    });
    const post = await draft('Doppelt online');
    expect(await race(() => publish(post))).toMatchObject({
      reason: 'conflict',
      code: SITE_POST_CHANGED_CODE,
    });
    expect((await read(post.id)).rev).toBe(post.rev + 1);
  });

  it('reads title and text from the live document and searches the document title', async () => {
    const post = await draft('Alt');
    await setTitle(post.documentId, 'Zebrastreifen');
    await writeText(post.documentId, '<p>Nur im Dokument</p>');
    const found = await read(post.id, viewer);
    expect(found.title).toBe('Zebrastreifen');
    expect(JSON.stringify((await preview(post.id, viewer)).post.body)).toContain('Nur im Dokument');
    const search = async (q: string) => unwrap(await posts.listSitePosts(viewer, siteId, { q }));
    expect((await search('zebra')).posts).toEqual([
      expect.objectContaining({ id: post.id, documentId: post.documentId }),
    ]);
    expect((await search('Alt')).posts).not.toContainEqual(
      expect.objectContaining({ id: post.id })
    );
  });

  it('Hocuspocus antwortet nicht: 503, published unverändert, offline nehmen geht', async () => {
    const live = unwrap(await publish(await draft('Ausfall')));
    const documentId = await insertDoc(owner);
    const before = [await storedPublished(live.id), await count('site_posts')];
    const unavailable = { ok: false, reason: 'unavailable' };
    await whileDown(async () => {
      expect(await posts.previewSitePost(owner, siteId, live.id)).toMatchObject(unavailable);
      expect(await posts.createSitePost(owner, siteId, { documentId })).toMatchObject(unavailable);
      expect(await publish(live)).toMatchObject(unavailable);
      expect([await storedPublished(live.id), await count('site_posts')]).toEqual(before);
      // Reading and saving the other fields do not need the text.
      expect((await read(live.id)).title).toBe('Ausfall');
      const saved = unwrap(
        await posts.updateSitePost(owner, siteId, live.id, { rev: live.rev, excerpt: 'Ja' })
      );
      expect(unwrap(await unpublish(saved))).toMatchObject({ status: 'draft' });
      expect(unwrap(await posts.listSitePosts(owner, siteId, { q: 'Ausfall' })).posts).toHaveLength(
        1
      );
      // Creating needs no collab service: the text is what was just written.
      expect((await posts.createSitePost(owner, siteId, { title: 'Ohne Dienst' })).ok).toBe(true);
    });
  });

  it('postOfDocument answers only people with a role on the site', async () => {
    const post = unwrap(await posts.createSitePost(editor, siteId, { title: 'Wo' }));
    expect(await postOfDocument(viewer, post.documentId)).toEqual({
      siteId,
      postId: post.id,
      siteTitle: 'T',
      subdomain: handle,
      sitePublished: false,
      role: 'viewer',
    });
    await pool.query('UPDATE user_sites SET is_published = true WHERE id = $1', [siteId]);
    expect(await postOfDocument(viewer, post.documentId)).toMatchObject({ sitePublished: true });
    expect(await postOfDocument(randomUUID(), post.documentId)).toBeNull();
    expect(await postOfDocument(owner, randomUUID())).toBeNull();
    expect(await postOfDocument(owner, 'kein-doc')).toBeNull();
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    expect(await postOfDocument(viewer, post.documentId)).toBeNull();
    const trashed = await listTrashedSitePosts(owner, { limit: 100, before: null });
    expect(trashed).toContainEqual(expect.objectContaining({ id: post.id, title: 'Wo' }));
  });

  it('die Kopie eines Docs mit Artikel hat keinen Artikel und keinen Teamzugriff', async () => {
    const post = await draft('Original');
    await asUser(
      owner,
      (app) => app.use('/api/docs', documentController),
      async (base) => {
        const res = await fetch(`${base}/api/docs/${post.documentId}/duplicate`, {
          method: 'POST',
        });
        expect(res.status).toBe(201);
        const copy = (await res.json()) as { id: string };
        expect(await postOfDocument(owner, copy.id)).toBeNull();
        expect(await siteRoleForDocument(copy.id, editor)).toBeNull();
      }
    );
  });

  it('serves documentId, by-document, preview and 503 over HTTP', async () => {
    await asUser(owner, mountSiteBlogContractRouter, async (base) => {
      const documentId = await insertDoc(owner, { html: '<p>Per HTTP</p>' });
      const send = (method: string, path: string, payload: object) =>
        fetch(`${base}/api/sites/${siteId}/posts${path}`, {
          method,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
      const created = await send('POST', '', { documentId });
      expect(created.status).toBe(201);
      const { post } = (await created.json()) as { post: { id: string; documentId: string } };
      expect(post.documentId).toBe(documentId);
      const found = await fetch(`${base}/api/sites/by-document/${documentId}`);
      expect(await found.json()).toMatchObject({ post: { postId: post.id, role: 'admin' } });
      const none = await fetch(`${base}/api/sites/by-document/${randomUUID()}`);
      expect([none.status, await none.json()]).toEqual([200, { post: null, ownedArticle: null }]);
      // Title and text belong to the document: refused, never dropped.
      for (const text of [{ title: 'Neu' }, { body: { type: 'doc' } }]) {
        const update = await send('PUT', `/${post.id}`, { rev: 1, excerpt: 'Auch nicht', ...text });
        const create = await send('POST', '', { documentId: randomUUID(), ...text });
        expect([update.status, create.status]).toEqual([400, 400]);
      }
      const unchanged = await fetch(`${base}/api/sites/${siteId}/posts/${post.id}`);
      expect(await unchanged.json()).toMatchObject({ post: { rev: 1, excerpt: '' } });
      const shown = await fetch(`${base}/api/sites/${siteId}/posts/${post.id}/preview`);
      expect(shown.headers.get('cache-control')).toBe('private, no-store');
      await whileDown(async () => {
        const down = await fetch(`${base}/api/sites/${siteId}/posts/${post.id}/preview`);
        expect(down.status).toBe(503);
      });
    });
  });

  it('nur Admins veröffentlichen; wer schreiben darf, sieht die Vorschau', async () => {
    const post = await draft('Nur Admins');
    // With the service down, a missing role check would answer `unavailable` instead.
    await whileDown(async () => {
      for (const user of [editor, viewer]) {
        expect(await publish(post, user)).toMatchObject({ ok: false, reason: 'forbidden' });
      }
      expect(await posts.previewSitePost(randomUUID(), siteId, post.id)).toMatchObject({
        ok: false,
        reason: 'not_found',
      });
    });
    expect((await preview(post.id, viewer)).post.title).toBe('Nur Admins');
  });

  it('the public state stays frozen until the next publish', async () => {
    const post = unwrap(
      await posts.createSitePost(
        editor,
        siteId,
        {
          title: 'Schulhof',
          categories: ['Bildung'],
          tags: ['Schule', 'Grün'],
        },
        HTML
      )
    );
    expect(post.categories.map((c) => c.name)).toEqual(['Bildung']);
    const live = unwrap(await publish(post));
    expect(live).toMatchObject({ status: 'published', hasUnpublishedChanges: false });
    const pending = async () => (await read(post.id, editor)).hasUnpublishedChanges;
    await setTitle(post.documentId, 'Entwurf');
    expect(await pending()).toBe(true);
    await setTitle(post.documentId, 'Schulhof');
    expect(await pending()).toBe(false);
    await writeText(post.documentId, '<p>Zweite Fassung.</p>');
    await storeHash(post.documentId, docTextHash(await collabHtml(post.documentId)));
    expect(await pending()).toBe(true);
    expect(JSON.stringify((await storedPublished(live.id)).published)).toContain('Ein Absatz.');
    expect((await publicArticle(handle, 'schulhof'))?.post.title).toBe('Schulhof');
    expect(await publicTerm(handle, 'tag', 'schule')).toEqual({ slug: 'schule', name: 'Schule' });
    expect(await publicTerm(handle, 'category', 'unbekannt')).toBeNull();
    const again = unwrap(await publish(live));
    expect(again.hasUnpublishedChanges).toBe(false);
    expect(JSON.stringify((await storedPublished(live.id)).published)).toContain('Zweite Fassung.');
  });

  it('noch nicht gespeicherter Live-Text geht mit online', async () => {
    const post = await draft('Gerade getippt');
    const html = '<p>Noch nicht gespeichert.</p>';
    collab.unsaved.set(post.documentId, html);
    // The store hook saves exactly this text while publishing.
    collab.afterRead = async (documentId, hash) => {
      collab.afterRead = null;
      await storeHash(documentId, hash);
    };
    const live = unwrap(await publish(post));
    expect(JSON.stringify((await storedPublished(post.id)).published)).toContain(
      'Noch nicht gespeichert.'
    );
    expect(await storedHashes(post.id)).toMatchObject({
      text_hash: docTextHash(html),
      published_text_hash: docTextHash(html),
    });
    expect(live.hasUnpublishedChanges).toBe(false);
  });

  it('keeps a newer text_hash the store hook wrote after the live read', async () => {
    const post = await draft('Überholt');
    let frozen = '';
    collab.afterRead = async (documentId, hash) => {
      collab.afterRead = null;
      frozen = hash;
      await storeHash(documentId, 'neuer');
    };
    const live = unwrap(await publish(post));
    expect(await storedHashes(post.id)).toMatchObject({
      text_hash: 'neuer',
      published_text_hash: frozen,
    });
    expect(live.hasUnpublishedChanges).toBe(true);
  });

  it('lists newest first with neighbours, and the trash brings an article back as a draft', async () => {
    const make = async (title: string) => unwrap(await publish(await draft(title)));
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
    expect(await read(zwei.id)).toMatchObject({ status: 'draft' });
    expect(await publicArticle(handle, 'zwei')).toBeNull();
    expect(await hasPublicPosts(handle)).toBe(true);
  });

  it.each([
    [
      'Vorgabetitel',
      'title',
      'Der Titel fehlt',
      (documentId: string) => setTitle(documentId, 'Neues Dokument'),
    ],
    [
      'Titel 141 Zeichen',
      'title',
      'Der Titel ist länger als 140 Zeichen',
      (documentId: string) => setTitle(documentId, 't'.repeat(141)),
    ],
    [
      'leerer Text',
      'body',
      'Der Text fehlt',
      // Only the title again as a heading, which the page shows anyway.
      (documentId: string) => writeText(documentId, '<h2>Abgelehnt leerer Text</h2>'),
    ],
    [
      'Text 40.001 Zeichen',
      'body',
      'Der Text ist länger als 40.000 Zeichen',
      (documentId: string) => writeText(documentId, `<p>${'a'.repeat(40_001)}</p>`),
    ],
    [
      'offener Vorschlag',
      'body',
      'Im Dokument sind noch Änderungsvorschläge offen',
      async (documentId: string) => void collab.signals.set(documentId, { openSuggestions: true }),
    ],
  ])('%s: 422 mit Feld und Meldung', async (name, field, message, arrange) => {
    const post = await draft(`Abgelehnt ${name}`);
    await arrange(post.documentId);
    const before = await storedPublished(post.id);
    expect(await publish(post)).toMatchObject({
      ok: false,
      reason: 'invalid',
      message: `Der Artikel kann so nicht online gehen: ${message}`,
      issues: [{ field, message }],
    });
    const shown = await preview(post.id);
    expect(shown.problems).toEqual([{ field, message }]);
    // Even what cannot go online can still be read.
    expect(sitePostPreviewSchema.safeParse(shown).success).toBe(true);
    expect(sitePostSchema.safeParse(await read(post.id)).success).toBe(true);
    expect(await storedPublished(post.id)).toEqual(before);
  });

  it('vergebene Adresse: 422 mit Feld und Meldung', async () => {
    const other = await draft('Schneller');
    const post = await draft('Adressrennen');
    const client = await pool.connect();
    try {
      // Takes the address this publish will pick, without it being visible yet.
      await client.query('BEGIN');
      await client.query(`UPDATE site_posts SET slug = 'adressrennen' WHERE id = $1`, [other.id]);
      const pending = publish(post);
      await vi.waitFor(async () => {
        const { rows } = await pool.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`
        );
        expect(rows).toHaveLength(1);
      });
      await client.query('COMMIT');
      expect(await pending).toMatchObject({
        ok: false,
        reason: 'invalid',
        issues: [{ field: 'slug', message: 'Diese Adresse hat schon ein anderer Artikel' }],
      });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
    expect(await storedPublished(post.id)).toMatchObject({ status: 'draft', published: null });
  });

  it('das erste Veröffentlichen setzt Adresse und Datum, offline macht einen Entwurf', async () => {
    const post = await draft('Mehr Bäume');
    expect(post.slug).toBe('');
    const live = unwrap(await publish(post));
    expect(live.slug).toBe('mehr-baeume');
    await setTitle(post.documentId, 'Noch mehr Bäume');
    const again = unwrap(await publish(live));
    expect(again).toMatchObject({
      slug: 'mehr-baeume',
      title: 'Noch mehr Bäume',
      publishedAt: live.publishedAt,
    });
    expect(unwrap(await unpublish(again))).toMatchObject({
      status: 'draft',
      hasUnpublishedChanges: false,
    });
    expect(await storedPublished(post.id)).toMatchObject({ published: null });
    expect(await publish(again)).toMatchObject({ ok: false, code: SITE_POST_CHANGED_CODE });
  });

  it('die Adresse eines Entwurfs lässt sich leeren, die eines Online-Artikels nicht', async () => {
    const post = await draft('Neue Bäume');
    const setSlug = (rev: number, slug: string) =>
      posts.updateSitePost(owner, siteId, post.id, { rev, slug });
    const addressed = unwrap(await setSlug(post.rev, 'von-hand'));
    const emptied = unwrap(await setSlug(addressed.rev, ''));
    expect(emptied.slug).toBe('');
    const live = unwrap(await publish(emptied));
    expect(live.slug).toBe('neue-baeume');
    expect(await setSlug(live.rev, '')).toMatchObject({
      ok: false,
      reason: 'invalid',
      issues: [{ field: 'slug', message: 'Die Adresse fehlt' }],
    });
    expect(await read(post.id)).toMatchObject({ slug: 'neue-baeume', rev: live.rev });
  });

  it('Hinweise nennen, was die Seite nicht zeigt, ohne das Veröffentlichen zu hindern', async () => {
    const post = await draft('Verluste');
    const share = (mode: string, permission: string) =>
      pool.query(
        'UPDATE collaborative_documents SET share_mode = $2, share_permission = $3 WHERE id = $1',
        [post.documentId, mode, permission]
      );
    await share('public', 'viewer');
    expect((await preview(post.id)).notices).toEqual([]);
    await share('authenticated', 'editor');
    expect(await preview(post.id)).toMatchObject({ problems: [], notices: ['link_editable'] });
    await share('private', 'viewer');
    collab.unsaved.set(
      post.documentId,
      '<p><code>x</code></p><img src="https://example.org/a.png" alt="a">'
    );
    collab.signals.set(post.documentId, { colors: true, mentions: true });
    expect((await preview(post.id)).notices).toEqual([
      'colors',
      'code',
      'foreign_images',
      'mentions',
    ]);
    unwrap(await publish(post));
  });

  it('Vorschau und published sind für denselben Stand gleich', async () => {
    const post = unwrap(
      await posts.createSitePost(owner, siteId, {
        title: 'Gleichstand',
        excerpt: 'Kurz',
        authorName: 'Anna',
      })
    );
    await writeText(
      post.documentId,
      '<h2>Gleichstand</h2><p>Text</p><blockquote><p>Zitat</p><footer>Anna</footer></blockquote>' +
        '<table><tr><th>A</th></tr><tr><td>B</td></tr></table>'
    );
    const before = await storedPublished(post.id);
    const shown = await preview(post.id);
    expect(await storedPublished(post.id)).toEqual(before);
    unwrap(await publish(post));
    expect((await storedPublished(post.id)).published).toEqual(shown.post);
  });
});
