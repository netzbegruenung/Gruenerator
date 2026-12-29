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
const { connectDocument, ownedArticleOfDocument, postOfDocument } =
  await import('./postDocument.js');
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
  return { id: post.id, rev: post.rev, documentId: post.documentId };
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
  const result = await connectDocument(client, { userId: owner, documentId });
  if (result === 'ok') {
    await client.query(
      `INSERT INTO site_posts (site_id, slug, created_by, document_id)
       VALUES ($1, '', $2, $3)`,
      [siteId, owner, documentId]
    );
  }
  return result;
}

const leaveTeam = (siteId: string) =>
  pool.query('DELETE FROM site_members WHERE site_id = $1 AND user_id = $2', [siteId, author]);

const publish = async (siteId: string, postId: string) =>
  unwrap(await posts.publishSitePost(owner, siteId, postId, { action: 'publish', rev: 1 }));

const remove = async (siteId: string, postId: string, user = owner) =>
  unwrap(await posts.trashSitePost(user, siteId, postId));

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

  it('Artikel löschen: offline im Papierkorb, das Doc bleibt; wiederherstellen bringt einen Entwurf', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    await publish(siteId, post.id);
    await remove(siteId, post.id);
    expect(await postRow(post.id)).toMatchObject({ trashed: true });
    expect(await docTrashed(post.documentId)).toBe(false);
    expect(closeCollabRooms).toHaveBeenCalledWith([post.documentId]);
    expect(await restoreSitePost(owner, post.id)).toBe('ok');
    expect(await postRow(post.id)).toEqual({ status: 'draft', published: null, trashed: false });
  });

  it('Doc löschen, Artikel lebt: abgelehnt, DELETE /api/docs/:id antwortet 409', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    expect(await trashDoc(post.documentId)).toEqual(refusal('Anna'));
    // Someone without delete rights learns nothing about the article.
    expect(await trashDoc(post.documentId, stranger)).toEqual({ status: 'forbidden' });
    await withApp(owner, mountDocsContractRouter, async (base) => {
      const res = await fetch(`${base}/api/docs/${post.documentId}`, { method: 'DELETE' });
      expect([res.status, await res.json()]).toEqual([
        409,
        { error: 'Dieses Dokument ist ein Artikel auf Anna. Lösche zuerst den Artikel.' },
      ]);
    });
    expect(await docTrashed(post.documentId)).toBe(false);
    expect(await postRow(post.id)).toMatchObject({ trashed: false });
    expect(closeCollabRooms).not.toHaveBeenCalled();
  });

  it('endgültig löschen: der Artikel lässt das Doc stehen, das Doc nimmt seinen Artikel mit', async () => {
    const siteId = await makeSite();
    const alone = await article(siteId);
    // A live document is never purged, whatever hangs on it.
    expect(await purgeCollaborativeDocument(run, alone.documentId, null)).toBe(false);
    await remove(siteId, alone.id);
    expect(await purgeSitePost(alone.id, null)).toBe(true);
    expect(await docTrashed(alone.documentId)).toBe(false);

    const both = await article(siteId);
    await remove(siteId, both.id);
    expect(await trashDoc(both.documentId)).toEqual({ status: 'ok' });
    expect(await purgeCollaborativeDocument(run, both.documentId, null)).toBe(true);
    expect(await docTrashed(both.documentId)).toBeNull();
    expect(await postRow(both.id)).toBeNull();
  });

  it('Website im Papierkorb: die Meldung nennt „Anna (im Papierkorb)“, das Doc bleibt', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    const deleted = await article(siteId, owner, 'Gelöscht');
    await remove(siteId, deleted.id);
    expect(await trashUserSite(owner, siteId)).toBe('ok');
    expect(await trashDoc(post.documentId)).toEqual(refusal('Anna', true));
    // Its deleted articles cannot come back while the Website is gone.
    expect(await restoreSitePost(owner, deleted.id)).toBe('not_found');

    expect(await restoreUserSite(owner, siteId)).toBe('ok');
    expect(await trashDoc(post.documentId)).toEqual(refusal('Anna'));

    await trashUserSite(owner, siteId);
    expect(await purgeUserSite(siteId, null)).toBe(true);
    expect(await postRow(post.id)).toBeNull();
    expect(await docTrashed(post.documentId)).toBe(false);
    expect(await trashDoc(post.documentId)).toEqual({ status: 'ok' });
  });

  it('Eigentümer*in löscht den eigenen Entwurf auch ohne Teamrolle, keinen Online-Artikel', async () => {
    const siteId = await makeSite();
    const post = await article(siteId, author);
    const live = await article(siteId, author, 'Online');
    const foreign = await article(siteId, owner, 'Fremd');
    await publish(siteId, live.id);
    const attempt = (user: string, id: string) => posts.trashSitePost(user, siteId, id);
    for (const id of [foreign.id, live.id]) {
      expect(await attempt(author, id)).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    await leaveTeam(siteId);
    expect(await attempt(stranger, post.id)).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await attempt(author, foreign.id)).toMatchObject({ ok: false, reason: 'not_found' });
    await remove(siteId, post.id, author);
    expect(await postRow(post.id)).toMatchObject({ trashed: true });
    expect(await postRow(live.id)).toMatchObject({ trashed: false, status: 'published' });
    expect(await docTrashed(post.documentId)).toBe(false);
    expect(await trashDoc(post.documentId, author)).toEqual({ status: 'ok' });
  });

  it('Website im Papierkorb: wem das Doc gehört, löscht erst den Artikel und dann das Doc', async () => {
    const siteId = await makeSite();
    const draft = await article(siteId, author);
    const live = await article(siteId, author, 'Online');
    const foreign = await article(siteId, owner, 'Fremd');
    await publish(siteId, live.id);
    await trashUserSite(owner, siteId);
    expect(await postOfDocument(author, live.documentId)).toBeNull();
    expect(await ownedArticleOfDocument(author, live.documentId)).toEqual({
      siteId,
      postId: live.id,
      siteTitle: 'Anna',
      siteTrashed: true,
      status: 'published',
    });
    for (const user of [author, stranger]) {
      expect(await posts.trashSitePost(user, siteId, foreign.id)).toMatchObject({
        ok: false,
        reason: 'not_found',
      });
    }
    for (const post of [draft, live]) {
      expect(await trashDoc(post.documentId, author)).toEqual(refusal('Anna', true));
      await remove(siteId, post.id, author);
      expect(await trashDoc(post.documentId, author)).toEqual({ status: 'ok' });
    }
    expect(await postRow(foreign.id)).toMatchObject({ trashed: false });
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

  const trashNow = (client: pg.PoolClient, documentId: string) =>
    client.query(
      `UPDATE collaborative_documents SET is_deleted = true, deleted_at = now() WHERE id = $1`,
      [documentId]
    );

  it('Verbinden und Löschen gleichzeitig: nie ein lebender Artikel an einem getrashten Doc', async () => {
    const siteId = await makeSite();
    const first = await insertDoc();
    expect(
      await raceAgainst(
        (client) => connect(client, siteId, first),
        () => trashDoc(first)
      )
    ).toEqual(refusal('Anna'));
    expect(await docTrashed(first)).toBe(false);

    const second = await insertDoc();
    expect(
      await raceAgainst(
        (client) => trashNow(client, second),
        () => adapter.transaction((client) => connect(client, siteId, second))
      )
    ).toBe('not_found');

    const post = await article(siteId);
    await remove(siteId, post.id);
    expect(
      await raceAgainst(
        (client) => trashNow(client, post.documentId),
        () => restoreSitePost(owner, post.id)
      )
    ).toBe('document_trashed');
    expect(await brokenArticles()).toEqual([]);
  });

  it('Wiederherstellen wird abgelehnt: Doc im Papierkorb, Doc neu verbunden, Adresse vergeben', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    await remove(siteId, post.id);
    await trashDoc(post.documentId);
    expect(await restoreSitePost(owner, post.id)).toBe('document_trashed');
    await restoreCollaborativeDocument(run, post.documentId, owner);
    unwrap(await posts.createSitePost(owner, siteId, { documentId: post.documentId }));
    expect(await restoreSitePost(owner, post.id)).toBe('document_taken');
    expect(await postRow(post.id)).toMatchObject({ trashed: true });

    const addressed = unwrap(await posts.createSitePost(owner, siteId, { slug: 'radweg' }));
    await remove(siteId, addressed.id);
    unwrap(await posts.createSitePost(owner, siteId, { slug: 'radweg' }));
    expect(await restoreSitePost(owner, addressed.id)).toBe('conflict');
  });

  it('Artikel im Papierkorb bleibt gelistet, auch wenn sein Doc ebenfalls dort liegt', async () => {
    const siteId = await makeSite();
    const post = await article(siteId);
    await remove(siteId, post.id);
    expect(await getTrashedSitePost(owner, post.id)).toMatchObject({ title: 'Radweg' });
    await trashDoc(post.documentId);
    const listed = await listTrashedSitePosts(owner, { limit: 100, before: null });
    expect(listed.find((row) => row.id === post.id)).toMatchObject({ title: 'Ohne Titel' });
    expect(await getTrashedSitePost(owner, post.id)).toMatchObject({ title: 'Ohne Titel' });
  });

  const dropOwnerColumn = (documentId: string, permissions: string | null = null) =>
    pool.query(
      `UPDATE collaborative_documents
          SET created_by = NULL, permissions = COALESCE($2::jsonb, permissions) WHERE id = $1`,
      [documentId, permissions]
    );

  it.each([
    ['hat das Team verlassen', 'owner_left', (siteId: string) => leaveTeam(siteId)],
    [
      'darf die Website nur noch ansehen',
      'owner_left',
      (siteId: string) =>
        pool.query(`UPDATE site_members SET role = 'viewer' WHERE site_id = $1 AND user_id = $2`, [
          siteId,
          author,
        ]),
    ],
    [
      'gehört nur noch laut Freigabe-Eintrag das Doc',
      'owner_left',
      async (siteId: string, documentId: string) => {
        await leaveTeam(siteId);
        await dropOwnerColumn(documentId);
      },
    ],
    ['darf noch schreiben', 'ok', async () => {}],
    [
      'ist weg, aber eine Mitbesitzende schreibt noch',
      'ok',
      async (siteId: string, documentId: string) => {
        await leaveTeam(siteId);
        await pool.query(
          'UPDATE collaborative_documents SET permissions = permissions || $2::jsonb WHERE id = $1',
          [documentId, JSON.stringify({ [owner]: { level: 'owner' } })]
        );
      },
    ],
    [
      'gibt es am Doc nicht mehr',
      'ok',
      async (siteId: string, documentId: string) => {
        await leaveTeam(siteId);
        await dropOwnerColumn(documentId, '{}');
      },
    ],
  ])('Wiederherstellen, die Eigentümer*in des Docs %s: %s', async (_name, expected, arrange) => {
    const siteId = await makeSite();
    const post = await article(siteId, author);
    await remove(siteId, post.id, author);
    await arrange(siteId, post.documentId);
    expect(await restoreSitePost(owner, post.id)).toBe(expected);
    expect(await postRow(post.id)).toMatchObject({ trashed: expected !== 'ok' });
    if (expected !== 'ok') {
      expect(await siteRoleForDocument(post.documentId, owner)).toBeNull();
    }
  });

  it('postOfDocument: Eigentümer*in ohne Rolle erfährt nur, was sie zum Löschen braucht', async () => {
    const siteId = await makeSite();
    const post = await article(siteId, author);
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
      ownedArticle: {
        siteId,
        postId: post.id,
        siteTitle: 'Anna',
        siteTrashed: false,
        status: 'draft',
      },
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
      await dropOwnerColumn(post.documentId, '{}');
      await pool.query(
        "INSERT INTO yjs_document_updates (document_id, update_data) VALUES ($1, '\\x00')",
        [post.documentId]
      );
      await pool.query('UPDATE site_posts SET deleted_at = now() WHERE id = $1', [post.id]);
      return post;
    }
    const exists = async (documentId: string) =>
      (await run('SELECT 1 FROM collaborative_documents WHERE id = $1', [documentId])).length === 1;
    const setPermissions = (id: string, permissions: object) =>
      pool.query('UPDATE collaborative_documents SET permissions = $2 WHERE id = $1', [
        id,
        JSON.stringify(permissions),
      ]);

    it('Artikel endgültig gelöscht: das Doc geht mit, samt Yjs und Suchpunkten', async () => {
      const post = await orphanable(await makeSite());
      // A permissions key that is no UUID does not keep it.
      await setPermissions(post.documentId, { kaputt: { level: 'owner' } });
      expect(await purgeSitePost(post.id, null)).toBe(true);
      expect(await exists(post.documentId)).toBe(false);
      expect(
        await run('SELECT 1 FROM yjs_document_updates WHERE document_id = $1', [post.documentId])
      ).toEqual([]);
      expect(removeCollabIndex).toHaveBeenCalledWith(post.documentId);
    });

    it('Website endgültig gelöscht: nur die Docs ohne Eigentümer*in gehen mit', async () => {
      const siteId = await makeSite();
      const trashed = await orphanable(siteId);
      const live = await orphanable(siteId);
      await pool.query('UPDATE site_posts SET deleted_at = NULL WHERE id = $1', [live.id]);
      const owned = await article(siteId);
      const coOwned = await orphanable(siteId);
      await setPermissions(coOwned.documentId, { [stranger]: { level: 'owner' } });
      await pool.query('UPDATE user_sites SET deleted_at = now() WHERE id = $1', [siteId]);
      expect(await purgeUserSite(siteId, null)).toBe(true);
      expect(await exists(trashed.documentId)).toBe(false);
      expect(await exists(live.documentId)).toBe(false);
      expect(await exists(owned.documentId)).toBe(true);
      expect(await exists(coOwned.documentId)).toBe(true);
    });

    const secondArticle = (trashed: boolean) => (documentId: string, siteId: string) =>
      pool.query(
        `INSERT INTO site_posts (site_id, document_id, slug, deleted_at)
         VALUES ($1, $2, 'zwei', ${trashed ? 'now()' : 'NULL'})`,
        [siteId, documentId]
      );

    it.each([
      [
        'mit eingeladener Person',
        (id: string) => setPermissions(id, { [stranger]: { level: 'viewer' } }),
      ],
      [
        'in einem Projekt',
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
        'mit öffentlichem Link',
        (id: string) =>
          pool.query(
            "UPDATE collaborative_documents SET is_public = TRUE, share_mode = 'public' WHERE id = $1",
            [id]
          ),
      ],
      ['mit zweitem lebenden Artikel', secondArticle(false)],
      ['mit zweitem gelöschten Artikel', secondArticle(true)],
    ] as const)('%s bleibt das Doc', async (_name, keep) => {
      const siteId = await makeSite();
      const post = await orphanable(siteId);
      await keep(post.documentId, siteId);
      await purgeSitePost(post.id, null);
      expect(await exists(post.documentId)).toBe(true);
    });
  });
});
