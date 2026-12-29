/**
 * What deleting, restoring and purging does to an article, its document and its Website,
 * against a real PostgreSQL. Runs only with `MIGRATIONS_TEST_DATABASE_URL` and creates its own
 * database, like `postService.db.vitest.ts`.
 */
import { randomUUID } from 'node:crypto';
import { type AddressInfo, type Server } from 'node:net';

import { docSignals, docTextHash } from '@gruenerator/hocuspocus';
import express from 'express';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

const closeCollabRooms = vi.hoisted(() => vi.fn(async (_rooms: string[]) => undefined));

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
const removeCollabIndex = vi.hoisted(() => vi.fn(async (_id: string) => undefined));
vi.mock('../../docs/collabSearchIndex.js', () => ({ removeCollabIndex }));
vi.mock('../../collab/hocuspocusInternal.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  closeCollabRooms,
}));
vi.mock('../../docs/docContentService.js', () => ({
  readLiveDocument: async () => {
    const html = '<p>Text</p>';
    const signals = docSignals(new Y.Doc().getXmlFragment('empty'));
    return { html, hash: docTextHash(html), signals };
  },
}));

const posts = await import('./postService.js');
const { getTrashedSitePost, listTrashedSitePosts, purgeSitePost, restoreSitePost } =
  await import('./postTrash.js');
const { connectDocument } = await import('./postDocument.js');
const { siteRoleForDocument } = await import('../documentSiteRole.js');
const { mountSiteBlogContractRouter } =
  await import('../../../routes/sites/siteBlogContractRouter.js');
const { trashCollaborativeDocument, restoreCollaborativeDocument, purgeCollaborativeDocument } =
  await import('../../docs/CollaborativeDocumentService.js');
const { trashUserSite, restoreUserSite, purgeUserSite } = await import('../userSiteTrash.js');
const { mountDocsContractRouter } = await import('../../../routes/docs/docsContractRouter.js');

const owner = randomUUID();
const author = randomUUID();
const stranger = randomUUID();

const run = async <T>(sql: string, params?: unknown[]): Promise<T[]> =>
  (await pool.query(sql, params)).rows as T[];

function unwrap<T>(result: { ok: true; value: T } | { ok: false; reason: string }): T {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result)}`);
  return result.value;
}

const trashDoc = (id: string, user = owner) => trashCollaborativeDocument(id, user, null);

async function makeSite(title = 'Anna'): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO user_sites (id, user_id, subdomain, site_title) VALUES ($1, $2, $3, $4)`,
    [id, owner, `s-${id.slice(0, 13)}`, title]
  );
  for (const [user, role] of [
    [owner, 'admin'],
    [author, 'editor'],
  ] as const) {
    await pool.query('INSERT INTO site_members (site_id, user_id, role) VALUES ($1, $2, $3)', [
      id,
      user,
      role,
    ]);
  }
  return id;
}

async function article(siteId: string, user = owner, title = 'Radweg') {
  const post = unwrap(await posts.createSitePost(user, siteId, { title }));
  return { id: post.id, rev: post.rev, documentId: post.documentId! };
}

async function insertDoc(userId = owner): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO collaborative_documents (title, created_by, document_subtype, permissions)
     VALUES ('Doc', $1, 'blank', '{}') RETURNING id`,
    [userId]
  );
  return rows[0]!.id;
}

const docTrashed = async (id: string): Promise<boolean | null> => {
  const rows = await run<{ trashed: boolean }>(
    'SELECT deleted_at IS NOT NULL AS trashed FROM collaborative_documents WHERE id = $1',
    [id]
  );
  return rows[0]?.trashed ?? null;
};

const postRow = async (id: string) =>
  (
    await run<{ status: string; published: unknown; trashed: boolean }>(
      `SELECT status, published, deleted_at IS NOT NULL AS trashed
         FROM site_posts WHERE id = $1`,
      [id]
    )
  )[0] ?? null;

/** Live articles that point at a trashed document; no order of operations may leave one. */
const brokenArticles = async () =>
  run(
    `SELECT p.id FROM site_posts p
       JOIN collaborative_documents cd ON cd.id = p.document_id
      WHERE p.deleted_at IS NULL AND cd.deleted_at IS NOT NULL`
  );

const waitForBlockedStatement = () =>
  vi.waitFor(async () => {
    const rows = await run(
      `SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`
    );
    expect(rows).toHaveLength(1);
  });

/** Runs `meanwhile` while another transaction holds what `hold` wrote, then commits it. */
async function raceAgainst<T>(
  hold: (client: pg.PoolClient) => Promise<unknown>,
  meanwhile: () => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await hold(client);
    const pending = meanwhile();
    await waitForBlockedStatement();
    await client.query('COMMIT');
    return await pending;
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

async function connect(client: pg.PoolClient, siteId: string, documentId: string) {
  const result = await connectDocument(client, { userId: owner, siteId, documentId });
  if (result === 'ok') {
    await client.query(
      `INSERT INTO site_posts (site_id, slug, body, created_by, document_id)
       VALUES ($1, '', '{}', $2, $3)`,
      [siteId, owner, documentId]
    );
  }
  return result;
}

const leaveTeam = (siteId: string, userId = author) =>
  pool.query('DELETE FROM site_members WHERE site_id = $1 AND user_id = $2', [siteId, userId]);

async function withApp(
  userId: string,
  mount: (app: express.Express) => void,
  work: (base: string) => Promise<void>
) {
  const app = express();
  app.use((req, _res, next) => {
    (req as { user?: { id: string } }).user = { id: userId };
    next();
  });
  mount(app);
  const server = await new Promise<Server>((resolve) => {
    const listening: Server = app.listen(0, () => resolve(listening));
  });
  try {
    await work(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

const refusal = (siteTitle: string, siteTrashed = false) => ({
  status: 'linked_article',
  siteTitle,
  siteTrashed,
});

describe.skipIf(!url)('Löschregeln für Artikel und Dokumente', () => {
  const dbName = `post_trash_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [owner, author, stranger]) {
      await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [id, 'P']);
    }
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  beforeEach(() => closeCollabRooms.mockClear());

  it('Artikel löschen: offline im Papierkorb, das Doc bleibt, sein Raum wird geschlossen', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    unwrap(await posts.publishSitePost(owner, siteId, post.id, { action: 'publish', rev: 1 }));
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    expect(await postRow(post.id)).toMatchObject({ trashed: true });
    expect(await docTrashed(post.documentId)).toBe(false);
    expect(closeCollabRooms).toHaveBeenCalledWith([post.documentId]);
  });

  it('wiederherstellen bringt einen Entwurf zurück', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    unwrap(await posts.publishSitePost(owner, siteId, post.id, { action: 'publish', rev: 1 }));
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    expect(await restoreSitePost(owner, post.id)).toBe('ok');
    expect(await postRow(post.id)).toEqual({ status: 'draft', published: null, trashed: false });
  });

  it('Doc löschen, Artikel lebt: abgelehnt, nichts ändert sich', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    expect(await trashDoc(post.documentId)).toEqual(refusal('Anna'));
    expect(await docTrashed(post.documentId)).toBe(false);
    expect(await postRow(post.id)).toMatchObject({ trashed: false });
    expect(closeCollabRooms).not.toHaveBeenCalled();
    // Someone without delete rights learns nothing about the article.
    expect(await trashDoc(post.documentId, stranger)).toEqual({ status: 'forbidden' });
  });

  it('DELETE /api/docs/:id antwortet 409 mit der Meldung', async () => {
    const post = await article(await makeSite());
    await withApp(owner, mountDocsContractRouter, async (base) => {
      const res = await fetch(`${base}/api/docs/${post.documentId}`, { method: 'DELETE' });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({
        error: 'Dieses Dokument ist ein Artikel auf Anna. Lösche zuerst den Artikel.',
      });
    });
  });

  it('Doc löschen, Artikel im Papierkorb: erlaubt; das endgültige Löschen nimmt den Artikel mit', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    expect(await trashDoc(post.documentId)).toEqual({ status: 'ok' });
    expect(await purgeCollaborativeDocument(run, post.documentId, null)).toBe(true);
    expect(await docTrashed(post.documentId)).toBeNull();
    expect(await postRow(post.id)).toBeNull();
  });

  it('einen Artikel endgültig löschen lässt das Doc stehen', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    // A live document is never purged, whatever hangs on it.
    expect(await purgeCollaborativeDocument(run, post.documentId, null)).toBe(false);
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    expect(await purgeSitePost(post.id, null)).toBe(true);
    expect(await docTrashed(post.documentId)).toBe(false);
  });

  it('Website im Papierkorb: die Meldung nennt „Anna (im Papierkorb)“, das Doc bleibt', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    expect(await trashUserSite(owner, siteId)).toBe('ok');
    expect(await trashDoc(post.documentId)).toEqual(refusal('Anna', true));
    expect(await docTrashed(post.documentId)).toBe(false);

    expect(await restoreUserSite(owner, siteId)).toBe('ok');
    expect(await trashDoc(post.documentId)).toEqual(refusal('Anna'));

    await trashUserSite(owner, siteId);
    expect(await purgeUserSite(siteId, null)).toBe(true);
    expect(await postRow(post.id)).toBeNull();
    expect(await docTrashed(post.documentId)).toBe(false);
    expect(await trashDoc(post.documentId)).toEqual({ status: 'ok' });
  });

  it('Eigentümer*in löscht den eigenen Entwurf, auch nach Verlassen des Teams', async () => {
    const siteId = await makeSite();
    const post = await article(siteId, author);
    const foreign = await article(siteId, owner, 'Fremd');
    expect(await posts.trashSitePost(author, siteId, foreign.id)).toMatchObject({
      ok: false,
      reason: 'forbidden',
    });
    await pool.query('DELETE FROM site_members WHERE site_id = $1 AND user_id = $2', [
      siteId,
      author,
    ]);
    expect(await posts.trashSitePost(stranger, siteId, post.id)).toMatchObject({
      ok: false,
      reason: 'not_found',
    });
    expect(await posts.trashSitePost(author, siteId, foreign.id)).toMatchObject({
      ok: false,
      reason: 'not_found',
    });
    unwrap(await posts.trashSitePost(author, siteId, post.id));
    expect(await postRow(post.id)).toMatchObject({ trashed: true });
    expect(await docTrashed(post.documentId)).toBe(false);
    expect(await trashDoc(post.documentId, author)).toEqual({ status: 'ok' });
  });

  it('Eigentümer*in löscht keinen Online-Artikel', async () => {
    const siteId = await makeSite();
    const post = await article(siteId, author);
    unwrap(await posts.publishSitePost(owner, siteId, post.id, { action: 'publish', rev: 1 }));
    expect(await posts.trashSitePost(author, siteId, post.id)).toMatchObject({
      ok: false,
      reason: 'forbidden',
    });
    expect(await postRow(post.id)).toMatchObject({ trashed: false, status: 'published' });
  });

  it('geht der Artikel während des Löschens online, bleibt er', async () => {
    const siteId = await makeSite();
    const post = await article(siteId, author);
    const result = await raceAgainst(
      (client) =>
        client.query(`UPDATE site_posts SET status = 'published' WHERE id = $1`, [post.id]),
      () => posts.trashSitePost(author, siteId, post.id)
    );
    expect(result).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await postRow(post.id)).toMatchObject({ trashed: false });
  });

  it('ein Löschen, das auf das Verbinden wartet, sieht den neuen Artikel', async () => {
    const siteId = await makeSite();
    const documentId = await insertDoc();
    const result = await raceAgainst(
      (client) => connect(client, siteId, documentId),
      () => trashDoc(documentId)
    );
    expect(result).toEqual(refusal('Anna'));
    expect(await docTrashed(documentId)).toBe(false);
  });

  it('Verbinden und Löschen gleichzeitig: nie ein lebender Artikel an einem getrashten Doc', async () => {
    const siteId = await makeSite();
    for (let round = 0; round < 20; round += 1) {
      const documentId = await insertDoc();
      const doConnect = () => adapter.transaction((client) => connect(client, siteId, documentId));
      const [connected, trashed] =
        round % 2 === 0
          ? await Promise.all([doConnect(), trashDoc(documentId)])
          : await Promise.all([trashDoc(documentId), doConnect()]).then(
              ([t, c]) => [c, t] as const
            );
      expect(connected === 'ok' ? trashed.status : connected, `round ${round}`).toBe(
        connected === 'ok' ? 'linked_article' : 'not_found'
      );
      expect(await brokenArticles()).toEqual([]);
    }
  });

  it('Wiederherstellen, während das Doc im Papierkorb liegt: document_trashed', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    await trashDoc(post.documentId);
    expect(await restoreSitePost(owner, post.id)).toBe('document_trashed');
    expect(await postRow(post.id)).toMatchObject({ trashed: true });

    await restoreCollaborativeDocument(run, post.documentId, owner);
    expect(await restoreSitePost(owner, post.id)).toBe('ok');
  });

  it('ein Wiederherstellen, das auf das Löschen des Docs wartet, bleibt im Papierkorb', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    const result = await raceAgainst(
      (client) =>
        client.query(
          `UPDATE collaborative_documents SET is_deleted = true, deleted_at = now() WHERE id = $1`,
          [post.documentId]
        ),
      () => restoreSitePost(owner, post.id)
    );
    expect(result).toBe('document_trashed');
    expect(await brokenArticles()).toEqual([]);
  });

  it('Wiederherstellen, nachdem das Doc neu verbunden wurde: document_taken', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    unwrap(await posts.createSitePost(owner, siteId, { documentId: post.documentId }));
    expect(await restoreSitePost(owner, post.id)).toBe('document_taken');
    expect(await postRow(post.id)).toMatchObject({ trashed: true });
  });

  it('vergebene Adresse beim Wiederherstellen: conflict', async () => {
    const siteId = await makeSite();
    const post = unwrap(await posts.createSitePost(owner, siteId, { slug: 'radweg' }));
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    unwrap(await posts.createSitePost(owner, siteId, { slug: 'radweg' }));
    expect(await restoreSitePost(owner, post.id)).toBe('conflict');
  });

  it('Website im Papierkorb: ihre gelöschten Artikel lassen sich nicht wiederherstellen', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    await trashUserSite(owner, siteId);
    expect(await restoreSitePost(owner, post.id)).toBe('not_found');
  });

  it('Artikel im Papierkorb bleibt gelistet, auch wenn sein Doc ebenfalls dort liegt', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    unwrap(await posts.trashSitePost(owner, siteId, post.id));
    expect(await getTrashedSitePost(owner, post.id)).toMatchObject({ title: 'Radweg' });
    await trashDoc(post.documentId);
    const listed = await listTrashedSitePosts(owner, { limit: 100, before: null });
    expect(listed.find((row) => row.id === post.id)).toMatchObject({ title: 'Ohne Titel' });
    expect(await getTrashedSitePost(owner, post.id)).toMatchObject({ title: 'Ohne Titel' });
  });

  describe('Wiederherstellen und die Eigentümer*in des Docs', () => {
    /** A draft of `author` in the trash of a Website. */
    async function deletedDraft() {
      const siteId = await makeSite();
      const post = await article(siteId, author);
      unwrap(await posts.trashSitePost(author, siteId, post.id));
      return { siteId, post };
    }

    const expectRefused = async (post: { id: string; documentId: string }) => {
      expect(await restoreSitePost(owner, post.id)).toBe('owner_left');
      expect(await postRow(post.id)).toMatchObject({ trashed: true });
      expect(await siteRoleForDocument(post.documentId, owner)).toBeNull();
    };

    it('hat sie das Team verlassen, bleibt der Artikel im Papierkorb', async () => {
      const { siteId, post } = await deletedDraft();
      await leaveTeam(siteId);
      await expectRefused(post);
    });

    it('darf sie die Website nur noch ansehen, ebenso', async () => {
      const { siteId, post } = await deletedDraft();
      await pool.query(
        `UPDATE site_members SET role = 'viewer' WHERE site_id = $1 AND user_id = $2`,
        [siteId, author]
      );
      await expectRefused(post);
    });

    it('darf sie noch schreiben, kommt er zurück', async () => {
      const { post } = await deletedDraft();
      expect(await restoreSitePost(owner, post.id)).toBe('ok');
      expect(await siteRoleForDocument(post.documentId, owner)).toBe('admin');
    });

    it('ein Doc ohne Eigentümer*in kommt zurück', async () => {
      const { siteId, post } = await deletedDraft();
      await leaveTeam(siteId);
      await pool.query(
        `UPDATE collaborative_documents SET created_by = NULL, permissions = '{}' WHERE id = $1`,
        [post.documentId]
      );
      expect(await restoreSitePost(owner, post.id)).toBe('ok');
    });

    it('hat nur noch ein Freigabe-Eintrag Eigentum, zählt dessen Person', async () => {
      const { siteId, post } = await deletedDraft();
      await leaveTeam(siteId);
      await pool.query('UPDATE collaborative_documents SET created_by = NULL WHERE id = $1', [
        post.documentId,
      ]);
      await expectRefused(post);
    });

    it('persönliche Website der Eigentümer*in: der Artikel kommt zurück', async () => {
      const siteId = await makeSite();
      const post = await article(siteId);
      unwrap(await posts.trashSitePost(owner, siteId, post.id));
      expect(await restoreSitePost(owner, post.id)).toBe('ok');
    });
  });

  it('postOfDocument: Eigentümer*in ohne Rolle erfährt nur, was sie zum Löschen braucht', async () => {
    const siteId = await makeSite();
    const post = await article(siteId, author);
    await article(siteId);
    const ask = async (userId: string) => {
      let body: unknown = null;
      await withApp(userId, mountSiteBlogContractRouter, async (base) => {
        const res = await fetch(`${base}/api/sites/by-document/${post.documentId}`);
        expect(res.status).toBe(200);
        body = await res.json();
      });
      return body;
    };
    expect(await ask(author)).toMatchObject({ post: { role: 'editor' }, ownedArticle: null });
    await leaveTeam(siteId);
    expect(await ask(author)).toEqual({
      post: null,
      ownedArticle: { siteId, postId: post.id, siteTitle: 'Anna', status: 'draft' },
    });
    expect(await ask(stranger)).toEqual({ post: null, ownedArticle: null });
  });

  it('ein lebender Artikel an einem getrashten Doc verweist nicht auf später', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    // No door leads here; written directly.
    await pool.query(
      `UPDATE collaborative_documents SET is_deleted = true, deleted_at = now() WHERE id = $1`,
      [post.documentId]
    );
    const message =
      'Das Dokument zu diesem Artikel liegt im Papierkorb. Stelle es zuerst wieder her.';
    expect(await posts.getSitePost(owner, siteId, post.id)).toEqual({
      ok: false,
      reason: 'conflict',
      message,
    });
    expect(
      await posts.publishSitePost(owner, siteId, post.id, { action: 'publish', rev: 1 })
    ).toMatchObject({ message });
    expect(await posts.previewSitePost(owner, siteId, post.id)).toMatchObject({ message });
  });

  describe('Docs ohne Eigentümer*in nach dem Purge', () => {
    /** A trashed article whose doc lost its owner. */
    async function orphanable(siteId: string) {
      const post = await article(siteId);
      await pool.query(
        `UPDATE collaborative_documents SET created_by = NULL, permissions = '{}' WHERE id = $1`,
        [post.documentId]
      );
      await pool.query(
        "INSERT INTO yjs_document_updates (document_id, update_data) VALUES ($1, '\\x00')",
        [post.documentId]
      );
      await pool.query('UPDATE site_posts SET deleted_at = now() WHERE id = $1', [post.id]);
      return post;
    }
    const exists = async (documentId: string) =>
      (await run('SELECT 1 FROM collaborative_documents WHERE id = $1', [documentId])).length === 1;
    const yjs = async (documentId: string) =>
      (await run('SELECT 1 FROM yjs_document_updates WHERE document_id = $1', [documentId])).length;
    const trashSite = (id: string) =>
      pool.query('UPDATE user_sites SET deleted_at = now() WHERE id = $1', [id]);

    it('Artikel endgültig gelöscht: das Doc geht mit, samt Yjs und Suchpunkten', async () => {
      const post = await orphanable(await makeSite());
      expect(await purgeSitePost(post.id, null)).toBe(true);
      expect(await exists(post.documentId)).toBe(false);
      expect(await yjs(post.documentId)).toBe(0);
      expect(removeCollabIndex).toHaveBeenCalledWith(post.documentId);
    });

    it('ein permissions-Schlüssel, der keine UUID ist, hält das Doc nicht', async () => {
      const post = await orphanable(await makeSite());
      await pool.query('UPDATE collaborative_documents SET permissions = $2 WHERE id = $1', [
        post.documentId,
        JSON.stringify({ kaputt: { level: 'owner' } }),
      ]);
      await purgeSitePost(post.id, null);
      expect(await exists(post.documentId)).toBe(false);
    });

    it('Website endgültig gelöscht: die Docs ihrer Artikel gehen mit', async () => {
      const siteId = await makeSite();
      const trashed = await orphanable(siteId);
      const live = await orphanable(siteId);
      await pool.query('UPDATE site_posts SET deleted_at = NULL WHERE id = $1', [live.id]);
      await trashSite(siteId);
      expect(await purgeUserSite(siteId, null)).toBe(true);
      expect(await exists(trashed.documentId)).toBe(false);
      expect(await exists(live.documentId)).toBe(false);
    });

    it('ein Doc mit Eigentümer*in bleibt, auch nur mit Eintrag in permissions', async () => {
      const siteId = await makeSite();
      const owned = await article(siteId);
      const coOwned = await orphanable(siteId);
      await pool.query('UPDATE collaborative_documents SET permissions = $2 WHERE id = $1', [
        coOwned.documentId,
        JSON.stringify({ [stranger]: { level: 'owner' } }),
      ]);
      await trashSite(siteId);
      await purgeUserSite(siteId, null);
      expect(await exists(owned.documentId)).toBe(true);
      expect(await exists(coOwned.documentId)).toBe(true);
    });

    it.each([
      [
        'eingeladener Person',
        (id: string) =>
          pool.query('UPDATE collaborative_documents SET permissions = $2 WHERE id = $1', [
            id,
            JSON.stringify({ [stranger]: { level: 'viewer' } }),
          ]),
      ],
      [
        'einem Projekt',
        async (id: string) => {
          const g = randomUUID();
          await pool.query("INSERT INTO groups (id, name) VALUES ($1, 'G')", [g]);
          await pool.query(
            `INSERT INTO group_content_shares (content_type, content_id, group_id)
             VALUES ('collaborative_documents', $1, $2)`,
            [id, g]
          );
        },
      ],
      [
        'öffentlichem Link',
        (id: string) =>
          pool.query(
            "UPDATE collaborative_documents SET is_public = TRUE, share_mode = 'public' WHERE id = $1",
            [id]
          ),
      ],
    ] as const)('mit %s geteilt bleibt das Doc', async (_name, share) => {
      const post = await orphanable(await makeSite());
      await share(post.documentId);
      await purgeSitePost(post.id, null);
      expect(await exists(post.documentId)).toBe(true);
    });

    it.each([
      ['lebenden', false],
      ['gelöschten', true],
    ])('mit einem zweiten %s Artikel bleibt das Doc', async (_name, trashed) => {
      const siteId = await makeSite();
      const post = await orphanable(siteId);
      await pool.query(
        `INSERT INTO site_posts (site_id, document_id, slug, deleted_at)
         VALUES ($1, $2, 'zwei', ${trashed ? 'now()' : 'NULL'})`,
        [siteId, post.documentId]
      );
      await purgeSitePost(post.id, null);
      expect(await exists(post.documentId)).toBe(true);
    });
  });
});
