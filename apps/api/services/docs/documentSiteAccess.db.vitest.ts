/**
 * Die Website-Rolle am Doc eines Artikels, gegen ein echtes PostgreSQL: REST (`documentAccess`
 * und die Türen mit eigenem Weg dorthin) und Hocuspocus müssen gleich antworten.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` und legt sich eine eigene Datenbank an.
 */
import { randomUUID } from 'node:crypto';
import { type AddressInfo, type Server } from 'node:net';
import { gzipSync } from 'node:zlib';

import { AuthService } from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import express from 'express';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';
import { ThreadId, UserId } from '../../utils/types/branded.js';

import { type QueryRunner } from './CollaborativeDocumentService.js';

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

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const { checkDocumentAccess, checkDocumentWriteAccess, canWriteDocument } =
  await import('./documentAccess.js');
const { checkEditAccess, updateCollaborativeDocument, trashCollaborativeDocument } =
  await import('./CollaborativeDocumentService.js');
const { docsAccessWhere } = await import('./constants.js');
const { getThreadAccessLevel } = await import('../../routes/chat/services/threadAccessService.js');
const { ensureDocChatThread } =
  await import('../../routes/chat/services/threadPersistenceService.js');
const { readMentionedDocs } =
  await import('../../routes/chat/services/contextEnrichmentService.js');
const { loadDocumentProse } = await import('../../routes/docs/docProseReader.js');
const { hasWriteAccess } = await import('../../routes/chat/confirmController.js');
const { default: exportController } = await import('../../routes/docs/exportController.js');
const { default: permissionsController } =
  await import('../../routes/docs/permissionsController.js');

const ACTORS = [
  'owner',
  'siteAdmin',
  'siteEditor',
  'siteEditorWithDocViewerEntry',
  'projectEditorOfProjectSite',
  'siteViewer',
  'siteViewerWithDocEditorEntry',
  'formerMember',
  'stranger',
] as const;
type Actor = (typeof ACTORS)[number];
const people = Object.fromEntries(ACTORS.map((a) => [a, randomUUID()])) as Record<Actor, string>;

const MATRIX: ReadonlyArray<readonly [Actor, boolean, boolean]> = [
  ['owner', true, true],
  ['siteAdmin', true, true],
  ['siteEditor', true, true],
  ['siteEditorWithDocViewerEntry', true, true],
  ['projectEditorOfProjectSite', true, true],
  ['siteViewer', true, false],
  ['siteViewerWithDocEditorEntry', true, true],
  ['formerMember', false, false],
  ['stranger', false, false],
];

const runQuery: QueryRunner = async (text, params) => (await pool.query(text, params)).rows;

const auth = new AuthService({
  db: runQuery,
  redis: { isReady: true, get: async () => null },
});

/** The bearer path asks the API who the token is; here the token is the user id. */
const realFetch = globalThis.fetch;
function stubFetch() {
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    if (String(input).endsWith('/api/auth/v2/get-session')) {
      const token = new Headers(init?.headers).get('authorization')!.replace('Bearer ', '');
      return Response.json({ user: { id: token } });
    }
    throw new Error('no collab service in this test');
  });
}

async function live(room: string, userId: string): Promise<{ read: boolean; write: boolean }> {
  const result = await auth.authenticateConnection({
    documentName: room,
    requestHeaders: new Headers(),
    requestParameters: new URLSearchParams(),
    token: userId,
  });
  return result.authenticated
    ? { read: true, write: !result.readOnly }
    : { read: false, write: false };
}

interface SiteSetup {
  /** A personal site shared into the project instead of a project site. */
  share?: 'read' | 'write';
  archived?: boolean;
  removed?: boolean;
}

async function mkArticle(text = 'Radwege für alle', setup: SiteSetup = {}) {
  const groupId = randomUUID();
  const siteId = randomUUID();
  await pool.query(`INSERT INTO groups (id, name, created_by) VALUES ($1, 'P', $2)`, [
    groupId,
    people.owner,
  ]);
  await pool.query(
    `INSERT INTO user_sites (id, user_id, group_id, subdomain, site_title)
     VALUES ($1, $2, $3, $4, 'T')`,
    [siteId, people.owner, setup.share ? null : groupId, `s-${siteId.slice(0, 8)}`]
  );
  if (setup.share) {
    await pool.query(
      `INSERT INTO group_content_shares (group_id, content_type, content_id, shared_by_user_id, permissions)
       VALUES ($1, 'user_sites', $2, $3, $4)`,
      [groupId, siteId, people.owner, { read: true, write: setup.share === 'write' }]
    );
  }
  if (setup.archived) {
    await pool.query('UPDATE groups SET archived_at = now() WHERE id = $1', [groupId]);
  }
  if (setup.removed) {
    await pool.query(`UPDATE user_sites SET moderation = 'removed' WHERE id = $1`, [siteId]);
  }
  const members: Array<[Actor, string]> = [
    ['siteAdmin', 'admin'],
    ['siteEditor', 'editor'],
    ['siteEditorWithDocViewerEntry', 'editor'],
    ['siteViewer', 'viewer'],
    ['siteViewerWithDocEditorEntry', 'viewer'],
  ];
  for (const [actor, role] of members) {
    await pool.query(`INSERT INTO site_members (site_id, user_id, role) VALUES ($1, $2, $3)`, [
      siteId,
      people[actor],
      role,
    ]);
  }
  for (const [actor, active] of [
    ['projectEditorOfProjectSite', true],
    ['formerMember', false],
  ] as const) {
    await pool.query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active)
       VALUES ($1, $2, 'member', $3)`,
      [groupId, people[actor], active]
    );
  }
  const permissions = {
    [people.siteEditorWithDocViewerEntry]: { level: 'viewer' },
    [people.siteViewerWithDocEditorEntry]: { level: 'editor' },
  };
  const doc = await pool.query<{ id: string }>(
    `INSERT INTO collaborative_documents
       (title, created_by, last_edited_by, document_subtype, is_public, permissions)
     VALUES ('Antrag', $1, $1, 'docs', false, $2) RETURNING id`,
    [people.owner, JSON.stringify(permissions)]
  );
  const docId = doc.rows[0]!.id;
  const post = await pool.query<{ id: string }>(
    `INSERT INTO site_posts (site_id, slug, document_id) VALUES ($1, '', $2) RETURNING id`,
    [siteId, docId]
  );
  const ydoc = new Y.Doc();
  injectHtmlIntoFragment(ydoc.getXmlFragment(DOCUMENT_FRAGMENT_NAME), `<p>${text}</p>`);
  const state = gzipSync(Y.encodeStateAsUpdate(ydoc));
  await pool.query(
    `INSERT INTO collaborative_documents_init (document_id, init_data) VALUES ($1, $2)`,
    [docId, state]
  );
  return { docId, siteId, postId: post.rows[0]!.id, state };
}

async function accessSubject(docId: string) {
  const rows = await pool.query(
    `SELECT id, created_by, permissions, is_public, share_mode, share_permission
     FROM collaborative_documents WHERE id = $1`,
    [docId]
  );
  return rows.rows[0];
}

async function answers(docId: string, userId: string) {
  const subject = await accessSubject(docId);
  const edit = await checkEditAccess(runQuery, docId, userId, ['docs']);
  return {
    access: (await checkDocumentAccess(subject, userId)).hasAccess,
    write: await canWriteDocument(subject, userId),
    writeById: await checkDocumentWriteAccess(docId, userId),
    confirm: await hasWriteAccess(docId, userId),
    edit: edit.status === 'ok',
    live: await live(docId, userId),
  };
}

const expected = (read: boolean, write: boolean) => ({
  access: read,
  write,
  writeById: write,
  confirm: write,
  edit: write,
  live: { read, write },
});

describe.skipIf(!url)('Website-Rolle am Doc eines Artikels', () => {
  const dbName = `docsite_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });
  let server: Server;
  let base: string;

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const actor of ACTORS) {
      await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2)', [
        people[actor],
        actor,
      ]);
    }
    const app = express();
    app.use(express.json(), (req, _res, next) => {
      Object.assign(req, { user: { id: req.header('x-user') } });
      next();
    });
    app.use(exportController, permissionsController);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    stubFetch();
  }, 120_000);

  afterAll(async () => {
    vi.unstubAllGlobals();
    server?.close();
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  const exportAs = (docId: string, userId: string, format: string) =>
    realFetch(`${base}/${docId}/export/${format}`, { headers: { 'x-user': userId } });

  it.each(MATRIX)('%s: API und Hocuspocus antworten gleich', async (actor, read, write) => {
    const { docId } = await mkArticle();
    expect(await answers(docId, people[actor])).toEqual(expected(read, write));
  });

  // What the site itself allows such a person (SITE_ROLE_SQL) is what the article's doc allows.
  it.each<[string, SiteSetup, Partial<Record<Actor, 'read' | 'write'>>]>([
    [
      'persönliche Website, im Projekt nur lesend geteilt',
      { share: 'read' },
      {
        siteAdmin: 'write',
        siteEditor: 'write',
        siteEditorWithDocViewerEntry: 'write',
        projectEditorOfProjectSite: 'read',
        siteViewer: 'read',
        siteViewerWithDocEditorEntry: 'write',
      },
    ],
    [
      'persönliche Website, im Projekt schreibend geteilt',
      { share: 'write' },
      {
        siteAdmin: 'write',
        siteEditor: 'write',
        siteEditorWithDocViewerEntry: 'write',
        projectEditorOfProjectSite: 'write',
        siteViewer: 'read',
        siteViewerWithDocEditorEntry: 'write',
      },
    ],
    [
      'archiviertes Projekt (eigene Website-Rollen bleiben)',
      { archived: true },
      {
        siteAdmin: 'write',
        siteEditor: 'write',
        siteEditorWithDocViewerEntry: 'write',
        projectEditorOfProjectSite: 'read',
        siteViewer: 'read',
        siteViewerWithDocEditorEntry: 'write',
      },
    ],
    [
      'gesperrte Website',
      { removed: true },
      {
        siteAdmin: 'read',
        siteEditor: 'read',
        // The doc's own viewer entry and the site both say read.
        siteEditorWithDocViewerEntry: 'read',
        projectEditorOfProjectSite: 'read',
        siteViewer: 'read',
        siteViewerWithDocEditorEntry: 'write',
      },
    ],
  ])('%s', async (_name, setup, rights) => {
    const { docId } = await mkArticle(undefined, setup);
    for (const actor of ACTORS) {
      const right = actor === 'owner' ? 'write' : rights[actor];
      const got = await answers(docId, people[actor]);
      expect({ actor, ...got }).toEqual({
        actor,
        ...expected(right !== undefined, right === 'write'),
      });
    }
  });

  it('meldet accessMethod site', async () => {
    const { docId } = await mkArticle();
    const access = await checkDocumentAccess(await accessSubject(docId), people.siteViewer);
    expect(access).toEqual({ hasAccess: true, accessMethod: 'site' });
  });

  it.each([
    ['Artikel im Papierkorb', 'UPDATE site_posts SET deleted_at = now() WHERE id = $1', 'postId'],
    ['Website im Papierkorb', 'UPDATE user_sites SET deleted_at = now() WHERE id = $1', 'siteId'],
  ] as const)('%s: nur die Eigentümer*in kommt noch hinein', async (_name, sql, key) => {
    const article = await mkArticle();
    const { id: threadId } = await ensureDocChatThread(article.docId, people.owner);
    await pool.query(sql, [article[key]]);
    for (const actor of ACTORS) {
      // The doc's own entries stay; only what the website granted goes.
      const [read, write] =
        actor === 'owner' || actor === 'siteViewerWithDocEditorEntry'
          ? [true, true]
          : actor === 'siteEditorWithDocViewerEntry'
            ? [true, false]
            : [false, false];
      const got = await answers(article.docId, people[actor]);
      // checkEditAccess and friends answer the same as the rest.
      expect({ actor, ...got }).toEqual({ actor, ...expected(read, write) });

      const userId = people[actor];
      expect({
        actor,
        // Any entry of the doc's own gets 'write' in the chat, a viewer entry included.
        chat: await getThreadAccessLevel(ThreadId(threadId), UserId(userId)),
        exported: (await exportAs(article.docId, userId, 'text')).status,
        mentioned: (await readMentionedDocs([article.docId], userId)).length,
      }).toEqual({
        actor,
        chat: actor === 'owner' ? 'owner' : read ? 'write' : 'none',
        exported: read ? 200 : 403,
        mentioned: read ? 1 : 0,
      });
    }
  });

  it('ein Doc im Papierkorb bleibt auch mit Website-Rolle zu', async () => {
    const { docId } = await mkArticle();
    await pool.query(
      'UPDATE collaborative_documents SET is_deleted = true, deleted_at = now() WHERE id = $1',
      [docId]
    );
    const user = people.siteAdmin;
    expect(await live(docId, user)).toEqual({ read: false, write: false });
    expect(await checkDocumentWriteAccess(docId, user)).toBe(false);
    expect(await hasWriteAccess(docId, user)).toBe(false);
    expect((await checkEditAccess(runQuery, docId, user, ['docs'])).status).toBe('not_found');
    expect(await loadDocumentProse(docId, user)).toBeNull();
    expect(await readMentionedDocs([docId], user)).toEqual([]);
    expect((await exportAs(docId, user, 'text')).status).toBe(404);
  });

  it('Website-Editor: Chat am Doc, Titel, Export und @-Erwähnung gehen; Freigaben nicht', async () => {
    const { docId } = await mkArticle('Radwege für alle');
    const user = people.siteEditor;
    const { id: threadId } = await ensureDocChatThread(docId, people.owner);

    expect(await getThreadAccessLevel(ThreadId(threadId), UserId(user))).toBe('write');
    expect(await live(`chat-${threadId}`, user)).toEqual({ read: true, write: true });

    const renamed = await updateCollaborativeDocument(runQuery, docId, user, ['docs'], {
      title: 'Neu',
    });
    expect(renamed.status).toBe('ok');
    const moved = await updateCollaborativeDocument(runQuery, docId, user, ['docs'], {
      folder_id: randomUUID(),
    });
    expect(moved.status).toBe('forbidden');

    for (const format of ['html', 'markdown', 'text']) {
      const res = await exportAs(docId, user, format);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('Radwege für alle');
    }

    expect((await readMentionedDocs([docId], user)).map((d) => d.id)).toEqual([docId]);
    expect(await loadDocumentProse(docId, user)).toContain('Radwege für alle');

    const grant = await realFetch(`${base}/${docId}/permissions`, {
      method: 'POST',
      headers: { 'x-user': user, 'content-type': 'application/json' },
      body: JSON.stringify({ user_id: people.stranger, permission_level: 'editor' }),
    });
    expect(grant.status).toBe(403);
    expect((await trashCollaborativeDocument(docId, user, null)).status).toBe('forbidden');
  });

  it('Website-Viewer liest den Chat und den Text, schreibt aber nirgends', async () => {
    const { docId } = await mkArticle();
    const user = people.siteViewer;
    const { id: threadId } = await ensureDocChatThread(docId, people.owner);
    expect(await getThreadAccessLevel(ThreadId(threadId), UserId(user))).toBe('read');
    expect(await live(`chat-${threadId}`, user)).toEqual({ read: true, write: false });
    expect((await exportAs(docId, user, 'text')).status).toBe(200);
    expect((await readMentionedDocs([docId], user)).length).toBe(1);
  });

  it('Fremde bekommen weder Chat noch Export noch Erwähnung', async () => {
    const { docId } = await mkArticle();
    const user = people.stranger;
    const { id: threadId } = await ensureDocChatThread(docId, people.owner);
    expect(await getThreadAccessLevel(ThreadId(threadId), UserId(user))).toBe('none');
    expect((await exportAs(docId, user, 'text')).status).toBe(403);
    expect(await readMentionedDocs([docId], user)).toEqual([]);
    expect(await loadDocumentProse(docId, user)).toBeNull();
  });

  it('Export eines nie geöffneten Artikels enthält seinen Text', async () => {
    const { docId } = await mkArticle('Nur als Startzustand');
    const res = await exportAs(docId, people.owner, 'markdown');
    expect(await res.text()).toContain('Nur als Startzustand');
  });

  it('Export eines Docs, das nur als Snapshot existiert, enthält seinen Text', async () => {
    const { docId, state } = await mkArticle('Nur als Snapshot');
    await pool.query('DELETE FROM collaborative_documents_init WHERE document_id = $1', [docId]);
    await pool.query(
      `INSERT INTO yjs_document_snapshots (document_id, snapshot_data, version) VALUES ($1, $2, 1)`,
      [docId, state]
    );
    const res = await exportAs(docId, people.owner, 'text');
    expect(await res.text()).toContain('Nur als Snapshot');
  });

  it('das Doc steht nicht in der Doc-Liste und Suche der Website-Mitglieder', async () => {
    const { docId } = await mkArticle();
    const listed = async (userId: string) =>
      (
        await pool.query(
          `SELECT cd.id FROM collaborative_documents cd
            WHERE cd.id = $2 AND ${docsAccessWhere('$3', '$1')}`,
          [userId, docId, ['docs']]
        )
      ).rows.length;
    for (const actor of ['siteAdmin', 'siteEditor', 'siteViewer'] as const) {
      expect(await listed(people[actor])).toBe(0);
    }
    expect(await listed(people.owner)).toBe(1);
  });
});
