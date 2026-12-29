/**
 * Accounts of unrelated organisations must not see each other on a product
 * without public content. A and B share no project, C is in a project with A.
 *
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` and creates its own database,
 * like `entityCommentsService.db.vitest.ts`.
 *
 * The email of `/batch` is not asserted here: removing it is the change of
 * PR #6936, which has its own test.
 */
import { randomUUID } from 'node:crypto';

import express, { type NextFunction, type Request, type Response } from 'express';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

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
  exec: async (text: string, params?: unknown[]) => {
    const res = await pool.query(text, params);
    return { changes: res.rowCount ?? 0 };
  },
};

// Read at call time by everything but `textFormRepository`, which therefore
// keeps the Greendesk rule for the whole file.
const product = vi.hoisted(() => ({ publicContent: false }));
vi.mock('../../config/product.js', async () => {
  const { getProduct } = await import('@gruenerator/shared/products');
  Object.assign(product, getProduct('greendesk'));
  return { CURRENT_PRODUCT: product };
});
vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));
vi.mock('../../middleware/authMiddleware.js', () => ({ default: { requireAuth: vi.fn() } }));

const { visiblePersonIds } = await import('./personVisibility.js');
const { default: userRouter } = await import('../../routes/users/userController.js');
const { findGroups } = await import('../groups/groupQueries.js');
const { setGroupVisibility } = await import('../groups/groupMutations.js');
const { planNotebookVisibility } = await import('../notebook/notebookVisibility.js');
const { listPublicNotebooksForViewer } = await import('../notebook/publicNotebookListing.js');
const { listPublicTextFormListings } = await import('./textFormRepository.js');
const { listPublicUserAgentListings, getPublicUserAgent } =
  await import('../userAgents/userAgentsRepository.js');
const { getPromptVectorService } = await import('../prompts/PromptVectorService.js');
const { getThreadAccessLevel } = await import('../../routes/chat/services/threadAccessService.js');
const { readsThreadSql } = await import('../groups/projectThreadScope.js');
const { searchChatHistory } = await import('../../routes/chat/services/chatSearchService.js');
const { checkDocumentAccess } = await import('../docs/documentAccess.js');
const { authorizeDocumentScope } =
  await import('../../routes/chat/services/documentScopeAccess.js');

const a = randomUUID();
const b = randomUUID();
const c = randomUUID();
const sharedGroup = randomUUID();
const publicGroup = randomUUID();
const agentIdentifier = `bot-${randomUUID().slice(0, 8)}`;
let publicThread: string;
let linkDocument: string;
let uploadOfB: string;

async function call(path: string, body?: unknown): Promise<Array<Record<string, unknown>>> {
  const app = express();
  app.use(express.json());
  app.use((req: Request, _res: Response, next: NextFunction) => {
    (req as { user?: { id: string } }).user = { id: a };
    next();
  });
  app.use('/api/users', userRouter);
  const srv = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    const { port } = srv.address() as { port: number };
    const res = await fetch(
      `http://127.0.0.1:${port}/api/users/${path}`,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }
    );
    return (await res.json()) as Array<Record<string, unknown>>;
  } finally {
    srv.close();
  }
}

const searchIds = async (q: string) =>
  (await call(`search?q=${encodeURIComponent(q)}`)).map((r) => r.id);

async function addToGroup(group: string, user: string, role = 'member'): Promise<void> {
  await pool.query('INSERT INTO group_memberships (group_id, user_id, role) VALUES ($1, $2, $3)', [
    group,
    user,
    role,
  ]);
}

describe.skipIf(!url)('accounts of unrelated organisations', () => {
  const dbName = `strangers_${randomUUID().replace(/-/g, '')}`;
  const adminPool = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);

    for (const [id, name, email] of [
      [a, 'Person Anna', 'anna@example.org'],
      [b, 'Person Berta', 'berta@example.org'],
      [c, 'Person Clara', 'clara@example.org'],
    ] as const) {
      await pool.query('INSERT INTO profiles (id, display_name, email) VALUES ($1, $2, $3)', [
        id,
        name,
        email,
      ]);
    }
    await pool.query(
      `INSERT INTO groups (id, name, created_by, is_public) VALUES
         ($1, 'Verein Nord', $2, FALSE), ($3, 'Verein Süd', $4, TRUE)`,
      [sharedGroup, a, publicGroup, b]
    );
    await addToGroup(sharedGroup, a, 'admin');
    await addToGroup(sharedGroup, c);
    await addToGroup(publicGroup, b, 'admin');

    await pool.query(
      `INSERT INTO user_agents (user_id, identifier, title, description, system_role, avatar,
                                background_color, model, provider, params, opening_message,
                                author, share_mode, is_public, locale)
       VALUES ($1, $2, 'Pressebot', 'Schreibt', 'Rolle', '', '#fff', 'm', 'mistral', '{}'::jsonb,
               'Hallo', 'Berta', 'authenticated', TRUE, 'de-DE')`,
      [b, agentIdentifier]
    );
    await pool.query(
      `INSERT INTO user_text_forms (user_id, kind, mention, title, style_block, share_mode,
                                    is_public, public_ownership, audience, moderation)
       VALUES ($1, 'custom', 'rezept-b', 'Rezept', 'Stil', 'authenticated', TRUE, 'owner',
               'all', 'ok')`,
      [b]
    );
    await pool.query(
      `INSERT INTO custom_prompts (user_id, name, slug, prompt, is_public)
       VALUES ($1, 'Prompt B', 'prompt-b', 'Schreib etwas', TRUE)`,
      [b]
    );
    const thread = await pool.query<{ id: string }>(
      `INSERT INTO chat_threads (user_id, title, is_public) VALUES ($1, 'Haushalt', TRUE)
       RETURNING id`,
      [b]
    );
    publicThread = thread.rows[0]!.id;
    await pool.query(
      `INSERT INTO chat_messages (thread_id, role, content) VALUES ($1, 'user', 'Haushaltsplan')`,
      [publicThread]
    );
    const doc = await pool.query<{ id: string }>(
      `INSERT INTO collaborative_documents (title, created_by, share_mode)
       VALUES ('Per Link', $1, 'authenticated') RETURNING id`,
      [b]
    );
    linkDocument = doc.rows[0]!.id;
    const upload = await pool.query<{ id: string }>(
      `INSERT INTO documents (user_id, title, filename, status)
       VALUES ($1, 'Intern', 'intern.pdf', 'completed') RETURNING id`,
      [b]
    );
    uploadOfB = upload.rows[0]!.id;
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  });

  it('search by name finds C, not B', async () => {
    expect(await searchIds('Person')).toEqual([c]);
  });

  it('search by exact email finds B without returning anything but id and name', async () => {
    expect(await call('search?q=berta@example.org')).toEqual([
      { id: b, display_name: 'Person Berta', email: null, avatar_url: null },
    ]);
  });

  it('batch resolves C, not B', async () => {
    const ids = (await call('batch', { userIds: [b, c] })).map((r) => r.id);
    expect(ids).toEqual([c]);
    expect(await visiblePersonIds(a, [a, b, c, 'no-uuid'])).toEqual(new Set([a, c]));
  });

  it('lists no public project, notebook, recipe, agent, prompt or thread of B', async () => {
    expect((await findGroups(a, 'Verein')).map((g) => g.id)).toEqual([sharedGroup]);
    const helper = {
      getPublicNotebookCollections: async () => [
        {
          audience: 'de-DE',
          share_mode: 'authenticated',
          moderation: 'ok',
          user_id: b,
        } as never,
      ],
    };
    expect(await listPublicNotebooksForViewer('de-DE', { helper })).toEqual([]);
    expect(await listPublicTextFormListings('de-DE')).toEqual([]);
    expect(await listPublicUserAgentListings(a, 'de-DE')).toEqual([]);
    expect(await getPublicUserAgent(agentIdentifier)).toBeUndefined();
    expect((await getPromptVectorService().getPublicPrompts(10, a)).results).toEqual([]);
    expect(await searchChatHistory(a, 'Haushaltsplan')).toEqual([]);
    expect(await getThreadAccessLevel(publicThread as never, a as never)).toBe('none');
    expect(
      await adapter.query(`SELECT t.id FROM chat_threads t WHERE ${readsThreadSql('t', '$1')}`, [a])
    ).toEqual([]);
  });

  it('keeps vector searches away from the documents of B', async () => {
    const scope = await authorizeDocumentScope(a, [uploadOfB], {
      db: adapter as never,
      helper: { getCollectionIdsForDocuments: async () => new Map() } as never,
      access: async () => {
        throw new Error('no notebook involved');
      },
    });
    expect(scope.documentIds).toEqual([]);
  });

  it('rejects making a project or notebook public', async () => {
    await expect(
      setGroupVisibility(sharedGroup, a, { is_public: true, audience: 'all' })
    ).rejects.toThrow('Berechtigung');
    expect(
      planNotebookVisibility(
        { share_mode: 'authenticated', is_public: false, moderation: 'ok' },
        { is_public: true, public_ownership: 'owner' as never }
      )
    ).toMatchObject({ ok: false, status: 403 });
  });

  it('opens a link-shared document of B for A', async () => {
    const [row] = (await adapter.query(
      `SELECT id, created_by, permissions, is_public, share_mode
         FROM collaborative_documents WHERE id = $1 AND is_deleted = false`,
      [linkDocument]
    )) as Array<Parameters<typeof checkDocumentAccess>[0]>;
    expect((await checkDocumentAccess(row!, a)).hasAccess).toBe(true);
  });

  it('drops B from the results after leaving the shared project', async () => {
    await addToGroup(sharedGroup, b);
    expect(new Set(await searchIds('Person'))).toEqual(new Set([b, c]));
    await pool.query(
      'UPDATE group_memberships SET is_active = FALSE WHERE group_id = $1 AND user_id = $2',
      [sharedGroup, b]
    );
    expect(await searchIds('Person')).toEqual([c]);
  });

  it('keeps the Grünerator behaviour', async () => {
    product.publicContent = true;
    try {
      expect(new Set(await searchIds('Person'))).toEqual(new Set([b, c]));
    } finally {
      product.publicContent = false;
    }
  });
});
