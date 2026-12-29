/** Account deletion hands sites over, and the Papierkorb shows trashed sites to every admin. */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

import { type CollabDocRow } from '../docs/CollaborativeDocumentService.js';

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
  async transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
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

vi.mock('../../database/services/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
const closeCollabRooms = vi.fn(async (_rooms: string[]) => {});
vi.mock('../collab/hocuspocusInternal.js', () => ({ closeCollabRooms }));
// Everything outside Postgres: no test may reach the dev stores.
// The search index runs for real; only its stores and models are stubbed.
const deleteDocumentVectors = vi.fn(async (_id: string, _userId: string | null) => {});
const storeDocumentVectors = vi.fn(async (..._args: unknown[]) => {});
vi.mock('../document-services/DocumentSearchService/index.js', () => ({
  getQdrantDocumentService: () => ({ deleteDocumentVectors, storeDocumentVectors }),
}));
vi.mock('../document-services/DocumentProcessingService/chunkingPipeline.js', () => ({
  chunkAndEmbedText: async () => ({ chunks: [{ text: 'a' }], embeddings: [[1]] }),
}));
vi.mock('../docs/docContentService.js', () => ({
  getDocumentHtml: async () => ({ html: '<p>Text</p>' }),
}));
vi.mock('../../routes/chat/services/artifactReader.js', () => ({
  readArtifactContent: async () => 'Text',
  subtypeToReadKind: () => 'doc',
}));
vi.mock('../../utils/redis/client.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureConnected: async () => {},
  redisClient: { set: async () => 'OK', del: async () => 1 },
}));
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {
    listAllNotebookIdsOfUser = async () => [];
  },
}));
vi.mock('../chat/threadRecallEmbeddingService.js', () => ({
  deleteThreadRecallPointsForUser: async () => {},
  deleteThreadRecallPoint: async () => {},
  upsertThreadRecallPoint: async () => {},
}));
vi.mock('../memory/memoryStore.js', () => ({ qdrantMemoryVectors: { removeAll: async () => {} } }));
vi.mock('../document-services/documentOriginals.js', () => ({
  removeUserOriginals: async () => {},
}));
vi.mock('../meetings/meetingAudio.js', () => ({ deleteAudioOfUser: async () => {} }));
vi.mock('../user/profileAvatarImage.js', () => ({ removeProfileAvatarImage: async () => {} }));
vi.mock('../startSuggestions/cache.js', () => ({ forgetStartSuggestions: async () => {} }));
vi.mock('../connections/ConnectionService.js', () => ({
  ConnectionService: { deleteAllConnections: async () => 0 },
}));

const {
  reassignSitesBeforeAccountDeletion,
  handOverArticleDocuments,
  listTrashedUserSites,
  getTrashedUserSite,
} = await import('./userSiteTrash.js');
const { cleanUpBeforeProfileDelete } = await import('../user/accountDeletionCleanup.js');
const { isDocumentOwner } = await import('../docs/CollaborativeDocumentService.js');
const { canWriteDocument } = await import('../docs/documentAccess.js');
const { connectDocument } = await import('./blog/postDocument.js');
const { restoreSitePost } = await import('./blog/postTrash.js');
const { ensureDocChatThread } =
  await import('../../routes/chat/services/threadPersistenceService.js');
const { getThreadAccessLevel } = await import('../../routes/chat/services/threadAccessService.js');
const { ThreadId, UserId } = await import('../../utils/types/branded.js');
const { runCollabIndexPass } = await import('../docs/collabSearchIndex.js');

const a = randomUUID();
const b = randomUUID();
const c = randomUUID();
const d = randomUUID();

async function mkSite(creator: string | null, groupId: string | null = null) {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO user_sites (id, user_id, group_id, subdomain, site_title)
     VALUES ($1, $2, $3, $4, 'T')`,
    [id, creator, groupId, `s-${id.slice(0, 8)}`]
  );
  return id;
}
const member = (s: string, u: string, role: string, at = 'now()') =>
  pool.query(
    `INSERT INTO site_members (site_id, user_id, role, created_at) VALUES ($1,$2,$3,${at})`,
    [s, u, role]
  );
const roleOf = async (s: string, u: string) =>
  (await pool.query('SELECT role FROM site_members WHERE site_id=$1 AND user_id=$2', [s, u]))
    .rows[0]?.role;
const siteRow = async (s: string) =>
  (await pool.query('SELECT user_id FROM user_sites WHERE id=$1', [s])).rows[0];
const run = async (user: string) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { siteIds } = await reassignSitesBeforeAccountDeletion(user, client);
    await client.query('COMMIT');
    return siteIds;
  } finally {
    client.release();
  }
};

describe.skipIf(!url)('Kontolöschung und Papierkorb von Websites', () => {
  const dbName = `site_acc_del_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [a, b, c, d]) {
      await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [id]);
    }
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM user_sites');
    await pool.query('DELETE FROM group_content_shares');
    await pool.query('DELETE FROM group_memberships');
    await pool.query('DELETE FROM groups');
  });

  it('promotes the longest-standing member when the only admin leaves, and the site lives on', async () => {
    const s = await mkSite(a);
    await member(s, a, 'admin');
    await member(s, c, 'viewer', "now() - interval '1 day'");
    await member(s, b, 'editor', "now() - interval '5 days'");
    expect(await run(a)).toEqual([]);
    expect(await roleOf(s, b)).toBe('admin');
    expect(await roleOf(s, c)).toBe('viewer');
    expect((await siteRow(s)).user_id).toBe(b);
  });

  it('purges a site nobody else belongs to, with Yjs rows and project shares', async () => {
    const s = await mkSite(a);
    await member(s, a, 'admin');
    const g = randomUUID();
    await pool.query("INSERT INTO groups (id, name) VALUES ($1, 'G')", [g]);
    await pool.query(
      `INSERT INTO group_content_shares (content_type, content_id, group_id, shared_by_user_id)
       VALUES ('user_sites', $1, $2, $3)`,
      [s, g, a]
    );
    await pool.query(
      "INSERT INTO yjs_document_updates (document_id, update_data) VALUES ($1, '\\x00')",
      [s]
    );
    expect(await run(a)).toEqual([s]);
    expect(await siteRow(s)).toBeUndefined();
    const yjs = await pool.query('SELECT 1 FROM yjs_document_updates WHERE document_id=$1', [s]);
    expect(yjs.rows).toHaveLength(0);
    const shares = await pool.query('SELECT 1 FROM group_content_shares WHERE content_id=$1', [s]);
    expect(shares.rows).toHaveLength(0);
  });

  it('hands a personal site the leaver created to the oldest remaining admin', async () => {
    const s = await mkSite(a);
    await member(s, a, 'admin');
    await member(s, c, 'admin', "now() - interval '1 day'");
    await member(s, b, 'admin', "now() - interval '2 days'");
    await run(a);
    expect((await siteRow(s)).user_id).toBe(b);
    expect(await roleOf(s, c)).toBe('admin');
  });

  it('two co-admins deleting their accounts at once leave the site to the third admin', async () => {
    for (let i = 0; i < 5; i++) {
      const [x, y, z] = [randomUUID(), randomUUID(), randomUUID()];
      for (const u of [x, y, z]) {
        await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [u]);
      }
      const s = await mkSite(x);
      await member(s, y, 'admin', "now() - interval '3 days'");
      await member(s, x, 'admin', "now() - interval '2 days'");
      await member(s, z, 'admin');
      const leave = async (user: string) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await reassignSitesBeforeAccountDeletion(user, client);
          await client.query('DELETE FROM profiles WHERE id = $1', [user]);
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      await Promise.all([leave(x), leave(y)]);
      expect((await siteRow(s))?.user_id).toBe(z);
    }
  });

  it('keeps a project site alive with user_id NULL', async () => {
    const g = randomUUID();
    await pool.query("INSERT INTO groups (id, name) VALUES ($1, 'G')", [g]);
    const s = await mkSite(a, g);
    await member(s, a, 'admin');
    expect(await run(a)).toEqual([]);
    expect((await siteRow(s)).user_id).toBeNull();
  });

  it('purges a trashed site with nobody left too', async () => {
    const s = await mkSite(a);
    await member(s, a, 'admin');
    await pool.query('UPDATE user_sites SET deleted_at = now() WHERE id = $1', [s]);
    expect(await run(a)).toEqual([s]);
  });

  it('lists a trashed site for every admin: members, project admins, project sites without creator', async () => {
    const g = randomUUID();
    await pool.query("INSERT INTO groups (id, name) VALUES ($1, 'G')", [g]);
    await pool.query(
      "INSERT INTO group_memberships (group_id, user_id, role, is_active) VALUES ($1,$2,'admin',TRUE), ($1,$3,'member',TRUE)",
      [g, c, d]
    );
    const personal = await mkSite(a);
    await member(personal, a, 'admin');
    await member(personal, b, 'admin');
    await member(personal, d, 'editor');
    const projectSite = await mkSite(null, g);
    await pool.query('UPDATE user_sites SET deleted_at = now()');

    const ids = async (u: string) =>
      (await listTrashedUserSites(u, { limit: 10, before: null })).map((r) => r.id);
    expect(await ids(a)).toEqual([personal]);
    expect(await ids(b)).toEqual([personal]);
    expect(await ids(d)).toEqual([]);
    expect(await ids(c)).toEqual([projectSite]);

    expect(await getTrashedUserSite(c, projectSite)).toMatchObject({ id: projectSite });
    expect(await getTrashedUserSite(d, personal)).toBe('forbidden');
    expect(await getTrashedUserSite(a, randomUUID())).toBe('not_found');
  });

  describe('Docs hinter Artikeln', () => {
    type Doc = Pick<CollabDocRow, 'created_by'> & {
      permissions: NonNullable<CollabDocRow['permissions']>;
      folder_id: string | null;
    };

    let leaver: string;
    let senior: string;
    let junior: string;

    const mkUser = async () => {
      const id = randomUUID();
      await pool.query("INSERT INTO profiles (id, display_name) VALUES ($1, 'P')", [id]);
      return id;
    };
    const mkDoc = async (
      creator: string | null,
      permissions: Record<string, { level: string; granted_by?: string }> = creator
        ? { [creator]: { level: 'owner' } }
        : {}
    ) => {
      const id = randomUUID();
      await pool.query(
        `INSERT INTO collaborative_documents (id, title, created_by, document_subtype, permissions)
         VALUES ($1, 'D', $2, 'blank', $3)`,
        [id, creator, JSON.stringify(permissions)]
      );
      await pool.query(
        "INSERT INTO yjs_document_updates (document_id, update_data) VALUES ($1, '\\x00')",
        [id]
      );
      return id;
    };
    const mkPost = async (siteId: string, documentId: string, trashed = false) => {
      const id = randomUUID();
      await pool.query(
        `INSERT INTO site_posts (id, site_id, document_id, slug, status, published, deleted_at)
         VALUES ($1, $2, $3, '', 'published', '{}', ${trashed ? 'now()' : 'NULL'})`,
        [id, siteId, documentId]
      );
      return id;
    };
    const docRow = async (id: string): Promise<Doc | undefined> =>
      (
        await pool.query<Doc>(
          'SELECT created_by, permissions, folder_id FROM collaborative_documents WHERE id = $1',
          [id]
        )
      ).rows[0];
    const mkIndexRow = (documentId: string) =>
      pool.query(
        `INSERT INTO collab_search_index (document_id, content_hash, chunk_count, checked_at)
         VALUES ($1, 'h', 1, now())`,
        [documentId]
      );
    const indexRow = async (documentId: string) =>
      (
        await pool.query<{ content_hash: string }>(
          'SELECT content_hash FROM collab_search_index WHERE document_id = $1',
          [documentId]
        )
      ).rows[0];
    const postRow = async (id: string) =>
      (await pool.query('SELECT status, deleted_at FROM site_posts WHERE id = $1', [id])).rows[0];
    const yjsRows = async (id: string) =>
      (await pool.query('SELECT 1 FROM yjs_document_updates WHERE document_id = $1', [id])).rows
        .length;
    /** What `ProfileService.deleteProfile` does. */
    const deleteAccount = async (user: string) => {
      await cleanUpBeforeProfileDelete(user);
      await pool.query('DELETE FROM profiles WHERE id = $1', [user]);
    };
    /** A personal site of the leaver with two further admins, `senior` the longer one. */
    const personalSite = async () => {
      const s = await mkSite(leaver);
      await member(s, leaver, 'admin', "now() - interval '9 days'");
      await member(s, junior, 'admin', "now() - interval '1 day'");
      await member(s, senior, 'admin', "now() - interval '5 days'");
      return s;
    };
    const projectSite = async (roles: Array<[string, string, number]>) => {
      const g = randomUUID();
      await pool.query("INSERT INTO groups (id, name) VALUES ($1, 'G')", [g]);
      for (const [user, role, days] of roles) {
        await pool.query(
          `INSERT INTO group_memberships (group_id, user_id, role, is_active, joined_at)
           VALUES ($1, $2, $3, TRUE, now() - $4 * interval '1 day')`,
          [g, user, role, days]
        );
      }
      return mkSite(leaver, g);
    };
    const writes = async (documentId: string, user: string) => {
      const row = (await docRow(documentId))!;
      return canWriteDocument(
        { id: documentId, ...row, is_public: false, share_mode: null, share_permission: null },
        user
      );
    };
    const connects = async (user: string, siteId: string, documentId: string) =>
      adapter.transaction((client) =>
        connectDocument(client, { userId: user, siteId, documentId })
      );

    beforeEach(async () => {
      await pool.query('DELETE FROM collaborative_documents');
      [leaver, senior, junior] = [await mkUser(), await mkUser(), await mkUser()];
      vi.clearAllMocks();
    });

    it('persönliche Website mit zweitem Admin: Doc gehört danach dem dienstältesten Admin, Artikel bleibt online', async () => {
      const s = await personalSite();
      const folder = randomUUID();
      await pool.query(
        "INSERT INTO collaborative_document_folders (id, name, created_by) VALUES ($1, 'F', $2)",
        [folder, leaver]
      );
      const doc = await mkDoc(leaver);
      await pool.query(
        `UPDATE collaborative_documents
            SET folder_id = $2, wolke_share_link_id = 'x', wolke_file_path = '/p' WHERE id = $1`,
        [doc, folder]
      );
      await pool.query(
        `INSERT INTO collab_search_index (document_id, content_hash, checked_at)
         VALUES ($1, 'h', now())`,
        [doc]
      );
      const post = await mkPost(s, doc);
      const { id: chat } = await ensureDocChatThread(doc, leaver);
      await pool.query(
        `INSERT INTO chat_messages (thread_id, role, content, user_id)
         VALUES ($1, 'user', 'vom Team', $2)`,
        [chat, junior]
      );
      const { rows: own } = await pool.query<{ id: string }>(
        'INSERT INTO chat_threads (user_id) VALUES ($1) RETURNING id',
        [leaver]
      );

      await deleteAccount(leaver);

      // The doc chat and what the team wrote there go to the heir; private chats go.
      const threads = await pool.query(
        `SELECT t.id, t.user_id, count(m.id)::int AS messages
           FROM chat_threads t LEFT JOIN chat_messages m ON m.thread_id = t.id
          WHERE t.id = ANY($1::uuid[]) GROUP BY t.id`,
        [[chat, own[0]!.id]]
      );
      expect(threads.rows).toEqual([{ id: chat, user_id: senior, messages: 1 }]);

      const row = (await docRow(doc))!;
      expect(row.created_by).toBe(senior);
      expect(row.permissions).toMatchObject({ [senior]: { level: 'owner' } });
      expect(row.folder_id).toBeNull();
      expect(await postRow(post)).toEqual({ status: 'published', deleted_at: null });
      expect(await yjsRows(doc)).toBe(1);
      const wolke = await pool.query(
        'SELECT wolke_share_link_id, wolke_file_path FROM collaborative_documents WHERE id = $1',
        [doc]
      );
      expect(wolke.rows[0]).toEqual({ wolke_share_link_id: null, wolke_file_path: null });
      // Its search points carry the old owner.
      expect(deleteDocumentVectors).toHaveBeenCalledWith(doc, null);
      expect(await indexRow(doc)).toBeUndefined();
      // Whoever has the doc open with the old rights is disconnected.
      expect(closeCollabRooms).toHaveBeenCalledWith([doc], leaver);

      // All three ways of asking for the owner name the heir.
      expect(isDocumentOwner(row, senior)).toBe(true);
      expect(await connects(senior, s, doc)).toBe('taken');
      await pool.query('UPDATE site_posts SET deleted_at = now() WHERE id = $1', [post]);
      expect(await restoreSitePost(senior, post)).toBe('ok');
    });

    it('Projekt-Website: Doc gehört danach dem dienstältesten anderen Projekt-Admin', async () => {
      const member1 = await mkUser();
      const s = await projectSite([
        [leaver, 'admin', 9],
        [member1, 'member', 8],
        [junior, 'admin', 1],
        [senior, 'admin', 5],
      ]);
      const doc = await mkDoc(leaver);
      const post = await mkPost(s, doc);
      await deleteAccount(leaver);
      const row = (await docRow(doc))!;
      expect(row.created_by).toBe(senior);
      expect(Object.keys(row.permissions)).toEqual([senior]);
      expect(await connects(senior, s, doc)).toBe('taken');
      await pool.query('UPDATE site_posts SET deleted_at = now() WHERE id = $1', [post]);
      expect(await restoreSitePost(senior, post)).toBe('ok');
    });

    it('niemand da: Doc ohne Eigentümer*in, über die Website weiter bearbeitbar', async () => {
      const s = await projectSite([
        [leaver, 'admin', 9],
        [senior, 'member', 5],
      ]);
      const doc = await mkDoc(leaver);
      const post = await mkPost(s, doc);
      await ensureDocChatThread(doc, leaver);

      await deleteAccount(leaver);

      const row = (await docRow(doc))!;
      expect(row.created_by).toBeNull();
      expect(row.permissions).toEqual({});
      expect(await writes(doc, senior)).toBe(true);
      // The leaver's doc chat went with the account; the team opens a new one that nobody owns.
      const { id: threadId } = await ensureDocChatThread(doc, null);
      expect(await getThreadAccessLevel(ThreadId(threadId), UserId(senior))).toBe('write');
      expect(await ensureDocChatThread(doc, null)).toEqual({ id: threadId });
      await pool.query('UPDATE site_posts SET deleted_at = now() WHERE id = $1', [post]);
      await pool.query("UPDATE group_memberships SET role = 'admin' WHERE user_id = $1", [senior]);
      expect(await restoreSitePost(senior, post)).toBe('ok');
    });

    it('private Docs und Docs mit Artikel im Papierkorb werden gelöscht', async () => {
      const s = await personalSite();
      const privateDoc = await mkDoc(leaver);
      const trashedArticleDoc = await mkDoc(leaver);
      const trashedPost = await mkPost(s, trashedArticleDoc, true);
      await deleteAccount(leaver);
      for (const doc of [privateDoc, trashedArticleDoc]) {
        expect(await docRow(doc)).toBeUndefined();
        expect(await yjsRows(doc)).toBe(0);
      }
      expect(await postRow(trashedPost)).toBeUndefined();
    });

    it('Website ohne Nachfolge: eigene Docs gehen mit, fremde bleiben, Räume werden geschlossen', async () => {
      const s = await mkSite(leaver);
      await member(s, leaver, 'admin');
      const own = await mkDoc(leaver);
      const foreign = await mkDoc(senior);
      await mkPost(s, own);
      await mkPost(s, foreign);
      await deleteAccount(leaver);
      expect(await siteRow(s)).toBeUndefined();
      expect(await docRow(own)).toBeUndefined();
      expect((await docRow(foreign))?.created_by).toBe(senior);
      // Asked before the delete: afterwards no query finds the article docs.
      expect(closeCollabRooms.mock.calls.flatMap(([rooms]) => rooms)).toEqual(
        expect.arrayContaining([`site-${s}`, own, foreign])
      );
    });

    it('Website im Papierkorb mit weiterem Admin: ihr Doc wird übergeben', async () => {
      const s = await personalSite();
      const doc = await mkDoc(leaver);
      const post = await mkPost(s, doc);
      await pool.query('UPDATE user_sites SET deleted_at = now() WHERE id = $1', [s]);
      await deleteAccount(leaver);
      expect((await docRow(doc))?.created_by).toBe(senior);
      expect(await postRow(post)).toEqual({ status: 'published', deleted_at: null });
    });

    it('eine vorhandene zweite Eigentümer*in bleibt es', async () => {
      const s = await personalSite();
      const owner = await mkUser();
      const doc = await mkDoc(leaver, {
        [leaver]: { level: 'owner' },
        [owner]: { level: 'owner' },
      });
      await mkPost(s, doc);
      await deleteAccount(leaver);
      expect(await docRow(doc)).toMatchObject({
        created_by: owner,
        permissions: { [owner]: { level: 'owner' } },
      });
    });

    it('auch ein früher geerbtes Doc ohne created_by wird weitergegeben', async () => {
      const s = await personalSite();
      const doc = await mkDoc(null, { [leaver]: { level: 'owner' } });
      await mkPost(s, doc);
      await deleteAccount(leaver);
      expect((await docRow(doc))?.created_by).toBe(senior);
    });

    it('im übergebenen Doc steht die gelöschte Person nicht mehr in permissions', async () => {
      const s = await personalSite();
      const doc = await mkDoc(leaver, {
        [leaver]: { level: 'owner' },
        [junior]: { level: 'viewer' },
      });
      await mkPost(s, doc);
      await deleteAccount(leaver);
      const { permissions } = (await docRow(doc))!;
      expect(permissions).not.toHaveProperty(leaver);
      expect(permissions[junior]).toEqual({ level: 'viewer' });
    });

    it('scheitert das Entfernen der Suchpunkte, baut der Worker sie unter der neuen Person neu', async () => {
      const s = await personalSite();
      const doc = await mkDoc(leaver);
      await mkIndexRow(doc);
      await mkPost(s, doc);
      deleteDocumentVectors.mockRejectedValueOnce(new Error('qdrant down'));
      await deleteAccount(leaver);
      expect(await indexRow(doc)).toEqual({ content_hash: '' });
      expect(storeDocumentVectors).not.toHaveBeenCalled();

      await runCollabIndexPass();

      expect(storeDocumentVectors.mock.calls[0]?.slice(0, 2)).toEqual([senior, doc]);
      expect((await indexRow(doc))?.content_hash).not.toBe('');
    });

    it('ohne Eigentümer*in entfernt der Worker markierte Suchpunkte beim nächsten Lauf, ältere bleiben', async () => {
      const s = await projectSite([[leaver, 'admin', 9]]);
      const doc = await mkDoc(leaver);
      await mkIndexRow(doc);
      await mkPost(s, doc);
      // Ownerless since an earlier deletion.
      const older = await mkDoc(null);
      await mkIndexRow(older);
      deleteDocumentVectors.mockRejectedValueOnce(new Error('qdrant down'));
      await deleteAccount(leaver);
      expect(await indexRow(doc)).toBeDefined();

      deleteDocumentVectors.mockClear();
      await runCollabIndexPass();

      expect(await indexRow(doc)).toBeUndefined();
      expect(await indexRow(older)).toEqual({ content_hash: 'h' });
      expect(deleteDocumentVectors.mock.calls).toEqual([[doc, null]]);
      expect(storeDocumentVectors).not.toHaveBeenCalled();
    });

    it('ohne Eigentümer*in wird das Doc privat: Link weg, Eingeladene und Projekt bleiben', async () => {
      const s = await projectSite([[leaver, 'admin', 9]]);
      const visitor = await mkUser();
      const doc = await mkDoc(leaver, {
        [leaver]: { level: 'owner' },
        [junior]: { level: 'editor', granted_by: leaver },
        [visitor]: { level: 'editor', granted_by: 'auto:share_link' },
      });
      await mkPost(s, doc);
      const g = randomUUID();
      await pool.query("INSERT INTO groups (id, name) VALUES ($1, 'G2')", [g]);
      await pool.query(
        `INSERT INTO group_content_shares (content_type, content_id, group_id, shared_by_user_id)
         VALUES ('collaborative_documents', $1, $2, $3)`,
        [doc, g, leaver]
      );
      const publicLink = `UPDATE collaborative_documents
          SET is_public = TRUE, share_mode = 'public', share_permission = 'editor' WHERE id = $1`;
      await pool.query(publicLink, [doc]);
      // With an heir the link is theirs to switch off.
      const s2 = await personalSite();
      const kept = await mkDoc(leaver);
      await pool.query(publicLink, [kept]);
      await mkPost(s2, kept);

      await deleteAccount(leaver);

      const link = async (id: string) =>
        (
          await pool.query(
            'SELECT is_public, share_mode FROM collaborative_documents WHERE id = $1',
            [id]
          )
        ).rows[0];
      expect(await link(doc)).toEqual({ is_public: false, share_mode: 'private' });
      expect(Object.keys((await docRow(doc))!.permissions)).toEqual([junior]);
      const shares = await pool.query('SELECT 1 FROM group_content_shares WHERE content_id = $1', [
        doc,
      ]);
      expect(shares.rows).toHaveLength(1);
      expect(await link(kept)).toEqual({ is_public: true, share_mode: 'public' });
      // Guests who came through the link are disconnected too.
      expect(closeCollabRooms).toHaveBeenCalledWith([doc]);
    });

    it('scheitert die Übergabe, bricht die Kontolöschung ab und kein Doc ist gelöscht', async () => {
      const s = await personalSite();
      const handed = await mkDoc(leaver);
      const privateDoc = await mkDoc(leaver);
      await mkPost(s, handed);
      const alone = await mkSite(leaver);
      await member(alone, leaver, 'admin');
      await pool.query(
        `CREATE FUNCTION fail_hand_over() RETURNS trigger LANGUAGE plpgsql
         AS $$ BEGIN RAISE EXCEPTION 'hand over failed'; END $$`
      );
      await pool.query(
        `CREATE TRIGGER fail_hand_over BEFORE UPDATE OF created_by ON collaborative_documents
         FOR EACH ROW EXECUTE FUNCTION fail_hand_over()`
      );
      try {
        await expect(cleanUpBeforeProfileDelete(leaver)).rejects.toThrow('hand over failed');
      } finally {
        await pool.query('DROP FUNCTION fail_hand_over CASCADE');
      }
      expect((await docRow(handed))?.created_by).toBe(leaver);
      expect((await docRow(privateDoc))?.created_by).toBe(leaver);
      expect((await siteRow(alone))?.user_id).toBe(leaver);
      expect(closeCollabRooms).not.toHaveBeenCalled();

      // The second run starts from the untouched state, a third finds nothing left to do.
      await cleanUpBeforeProfileDelete(leaver);
      await deleteAccount(leaver);
      expect((await docRow(handed))?.created_by).toBe(senior);
      expect(await docRow(privateDoc)).toBeUndefined();
      expect(await siteRow(alone)).toBeUndefined();
      expect(await adapter.transaction((tx) => handOverArticleDocuments(leaver, tx))).toEqual([]);
    });
  });
});
