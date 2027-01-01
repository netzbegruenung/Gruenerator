/**
 * `shareContentToGroup` gegen eine Fake-Datenbank — die Besitzprüfung je
 * Typ, die Notebook-Hochstufung, der Doppel-Check und der Insert, ohne
 * Postgres. Die Statuscodes sind die des ts-rest-Handlers, der diese Funktion
 * nur noch durchreicht.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  hydrateGroupContent,
  notifyContentShared,
  shareContentToGroup,
  type HydrateGroupContentDeps,
  type ShareContentDeps,
} from './groupContent.js';

import type { GroupContentType } from '@gruenerator/contracts';

vi.mock('../media/thumbnailUrl.js', () => ({
  canvasThumbnailForClient: (id: string, stored: string | null) =>
    stored ? `signed:${id}:${stored}` : null,
}));

interface FakeDbOptions {
  /** Antwort auf die Besitzabfrage (Tabelle → Zeile). */
  owner?: Record<string, string> | null;
  existingShare?: boolean;
  /** Antwort auf die Rezept-Probe (`kind`, `mention`). */
  recipe?: { kind: string; mention: string } | null;
}

function fakeDeps(opts: FakeDbOptions = {}, over: Partial<ShareContentDeps> = {}) {
  // Alle Schreibzugriffe (über `addGroupShare`): der Insert meldet eine neue
  // Zeile, ausser die Freigabe besteht schon (ON CONFLICT DO NOTHING → leer).
  const exec = vi.fn(async (sql: string, _params?: unknown[]) =>
    sql.includes('INSERT INTO group_content_shares') && !opts.existingShare
      ? [{ inserted: true }]
      : []
  );
  const queryOne = vi.fn(async (sql: string) => {
    if (sql.includes('FROM group_content_shares')) return opts.existingShare ? { id: 's1' } : null;
    if (sql.includes('FROM groups')) return { name: 'Kreisverband', share_id: 's-new' };
    if (sql.includes('SELECT kind, mention FROM user_text_forms')) return opts.recipe ?? null;
    return opts.owner ?? null;
  });
  const deps: ShareContentDeps = {
    postgres: { query: exec, queryOne } as unknown as ShareContentDeps['postgres'],
    checkMembership: vi.fn(async () => {}),
    getNotebookCollection: vi.fn(async () => null),
    updateNotebookCollection: vi.fn(async () => ({ success: true })),
    getShareLinkById: vi.fn(async () => ({}) as never),
    notify: vi.fn(async () => {}),
    ...over,
  };
  return { deps, exec, queryOne };
}

const base = {
  userId: 'u1',
  groupId: 'g1',
  sharerName: 'Moritz',
  permissions: null,
};

describe('shareContentToGroup', () => {
  it('refuses user_sites: a Website is shared only through its own endpoint', async () => {
    const { deps, exec } = fakeDeps({ owner: { user_id: 'u1' } });
    const out = await shareContentToGroup(
      { ...base, contentType: 'user_sites', contentId: 's1' },
      deps
    );
    expect(out.status).toBe(400);
    expect(exec).not.toHaveBeenCalled();
  });

  it('inserts a share for content the caller owns', async () => {
    const { deps, exec } = fakeDeps({ owner: { created_by: 'u1' } });
    const out = await shareContentToGroup(
      { ...base, contentType: 'collaborative_documents', contentId: 'd1' },
      deps
    );
    expect(out.status).toBe(200);
    expect(exec).toHaveBeenCalledTimes(1);
    const [sql, params] = exec.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('INSERT INTO group_content_shares');
    expect(params.slice(0, 4)).toEqual(['collaborative_documents', 'd1', 'g1', 'u1']);
  });

  it('refuses content that belongs to someone else', async () => {
    const { deps, exec } = fakeDeps({ owner: { created_by: 'other' } });
    const out = await shareContentToGroup(
      { ...base, contentType: 'collaborative_documents', contentId: 'd1' },
      deps
    );
    expect(out.status).toBe(403);
    expect(exec).not.toHaveBeenCalled();
  });

  it('reports a duplicate share as 400 — the unique index decides, not a SELECT before', async () => {
    const { deps, exec } = fakeDeps({ owner: { created_by: 'u1' }, existingShare: true });
    const out = await shareContentToGroup(
      { ...base, contentType: 'collaborative_documents', contentId: 'd1' },
      deps
    );
    expect(out.status).toBe(400);
    expect(out.message).toContain('bereits');
    const [sql] = exec.mock.calls[0] as unknown as [string];
    expect(sql).toContain('ON CONFLICT (group_id, content_type, content_id) DO NOTHING');
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.notify).not.toHaveBeenCalled();
  });

  /**
   * `checkNotebookAccess` gewährt Gruppenmitgliedern nur bei share_mode
   * 'groups' Lesezugriff. Ein privates Notebook, das hier geteilt wird, bliebe
   * für die Mitglieder „Kein Zugriff" — die Hochstufung ist Teil des Teilens.
   */
  it('promotes a private notebook to share_mode=groups', async () => {
    const { deps } = fakeDeps(
      {},
      {
        getNotebookCollection: vi.fn(async () => ({
          id: 'n1',
          user_id: 'u1',
          share_mode: 'private',
        })) as never,
      }
    );
    const out = await shareContentToGroup(
      { ...base, contentType: 'notebook_collections', contentId: 'n1' },
      deps
    );
    expect(out.status).toBe(200);
    expect(deps.updateNotebookCollection).toHaveBeenCalledWith('n1', { share_mode: 'groups' });
  });

  it('leaves an authenticated notebook alone', async () => {
    const { deps } = fakeDeps(
      {},
      {
        getNotebookCollection: vi.fn(async () => ({
          id: 'n1',
          user_id: 'u1',
          share_mode: 'authenticated',
        })) as never,
      }
    );
    await shareContentToGroup(
      { ...base, contentType: 'notebook_collections', contentId: 'n1' },
      deps
    );
    expect(deps.updateNotebookCollection).not.toHaveBeenCalled();
  });

  /**
   * Gruppenzugriff auf einen User-Agent verlangt share_mode <> 'private'
   * (#3784). Chat und MCP teilen über diesen Pfad — ohne Hochstufung wäre die
   * Freigabe tot und im Teilen-Dialog unsichtbar.
   */
  it('promotes a private user agent to share_mode=groups before inserting', async () => {
    const { deps, exec } = fakeDeps({ owner: { user_id: 'u1' } });
    const out = await shareContentToGroup(
      { ...base, contentType: 'user_agents', contentId: 'a1' },
      deps
    );
    expect(out.status).toBe(200);
    const [promoteSql, promoteParams] = exec.mock.calls[0] as unknown as [string, unknown[]];
    expect(promoteSql).toMatch(/UPDATE user_agents SET share_mode = 'groups'/);
    expect(promoteSql).toContain("share_mode = 'private'");
    expect(promoteParams).toEqual(['a1']);
    const [insertSql] = exec.mock.calls[1] as unknown as [string];
    expect(insertSql).toContain('INSERT INTO group_content_shares');
  });

  /**
   * Rezepte über die Projekt-Tür: dieselben Regeln wie `shareTextFormWithGroup`
   * — sonst entstünde hier eine Freigabe, die kein Mitglied sieht (privat) oder
   * ein angepasstes System-Rezept, das sich nicht teilen lässt.
   */
  it('promotes a private own recipe to share_mode=groups before inserting', async () => {
    const { deps, exec } = fakeDeps({
      owner: { user_id: 'u1' },
      recipe: { kind: 'custom', mention: 'ov-einladung' },
    });
    const out = await shareContentToGroup(
      { ...base, contentType: 'user_text_forms', contentId: 'r1' },
      deps
    );
    expect(out.status).toBe(200);
    const [promoteSql, promoteParams] = exec.mock.calls[0] as unknown as [string, unknown[]];
    expect(promoteSql).toMatch(/UPDATE user_text_forms SET share_mode = 'groups'/);
    expect(promoteSql).toContain("share_mode = 'private'");
    expect(promoteParams).toEqual(['r1']);
    const [insertSql, insertParams] = exec.mock.calls[1] as unknown as [string, unknown[]];
    expect(insertSql).toContain('INSERT INTO group_content_shares');
    expect(insertParams.slice(0, 2)).toEqual(['user_text_forms', 'r1']);
  });

  it('refuses an adjusted system recipe with a sentence, without writing', async () => {
    const { deps, exec } = fakeDeps({
      owner: { user_id: 'u1' },
      recipe: { kind: 'preset', mention: 'presse' },
    });
    const out = await shareContentToGroup(
      { ...base, contentType: 'user_text_forms', contentId: 'r1' },
      deps
    );
    expect(out).toMatchObject({ status: 400, message: expect.stringContaining('System-Rezepte') });
    expect(exec).not.toHaveBeenCalled();
  });

  it("does not touch someone else's recipe", async () => {
    const { deps, exec } = fakeDeps({
      owner: { user_id: 'other' },
      recipe: { kind: 'custom', mention: 'ov-einladung' },
    });
    const out = await shareContentToGroup(
      { ...base, contentType: 'user_text_forms', contentId: 'r1' },
      deps
    );
    expect(out.status).toBe(403);
    expect(exec).not.toHaveBeenCalled();
  });

  it("does not touch someone else's user agent", async () => {
    const { deps, exec } = fakeDeps({ owner: { user_id: 'other' } });
    const out = await shareContentToGroup(
      { ...base, contentType: 'user_agents', contentId: 'a1' },
      deps
    );
    expect(out.status).toBe(403);
    expect(exec).not.toHaveBeenCalled();
  });

  it('is owner-only for notebooks', async () => {
    const { deps, exec } = fakeDeps(
      {},
      {
        getNotebookCollection: vi.fn(async () => ({
          id: 'n1',
          user_id: 'other',
          share_mode: 'private',
        })) as never,
      }
    );
    const out = await shareContentToGroup(
      { ...base, contentType: 'notebook_collections', contentId: 'n1' },
      deps
    );
    expect(out.status).toBe(403);
    expect(exec).not.toHaveBeenCalled();
  });

  it('lets a missing membership propagate as thrown (the handler maps it)', async () => {
    const { deps, exec } = fakeDeps(
      { owner: { created_by: 'u1' } },
      {
        checkMembership: vi.fn(async () => {
          throw new Error('Du bist nicht Mitglied dieser Gruppe.');
        }),
      }
    );
    await expect(
      shareContentToGroup(
        { ...base, contentType: 'collaborative_documents', contentId: 'd1' },
        deps
      )
    ).rejects.toThrow('nicht Mitglied');
    expect(exec).not.toHaveBeenCalled();
  });

  it('does not promote a private notebook for a project the caller may not share to', async () => {
    const { deps } = fakeDeps(
      {},
      {
        getNotebookCollection: vi.fn(async () => ({
          id: 'n1',
          user_id: 'u1',
          share_mode: 'private',
        })) as never,
        checkMembership: vi.fn(async () => {
          throw new Error('Du bist nicht Mitglied dieser Gruppe.');
        }),
      }
    );
    await expect(
      shareContentToGroup({ ...base, contentType: 'notebook_collections', contentId: 'n1' }, deps)
    ).rejects.toThrow('nicht Mitglied');
    expect(deps.updateNotebookCollection).not.toHaveBeenCalled();
  });

  it.each([
    ['system_notebooks', 'kommunalwiki-notebook'],
    ['system_agents', 'gruenerator-antrag'],
    ['system_recipes', 'wahlpruefstein-berlin'],
  ] as const)('shares a registered %s id without an ownership lookup', async (contentType, id) => {
    const { deps, exec } = fakeDeps();
    const out = await shareContentToGroup({ ...base, contentType, contentId: id }, deps);
    expect(out.status).toBe(200);
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('stores a legacy system agent alias under its canonical id', async () => {
    const { deps, exec } = fakeDeps();
    const out = await shareContentToGroup(
      { ...base, contentType: 'system_agents', contentId: 'gruenerator-kommunal' },
      deps
    );
    expect(out.status).toBe(200);
    const [, params] = exec.mock.calls[0] as unknown as [string, unknown[]];
    expect(params[1]).toBe('gruenerator-antrag');
  });

  it.each([
    ['system_notebooks', 'kommunalwiki'],
    ['system_agents', 'gruenerator-gibt-es-nicht'],
    ['system_recipes', 'rezept-gibt-es-nicht'],
  ] as const)('refuses a %s id that is in no registry (#3738)', async (contentType, id) => {
    const { deps, exec } = fakeDeps();
    const out = await shareContentToGroup({ ...base, contentType, contentId: id }, deps);
    expect(out.status).toBe(404);
    expect(exec).not.toHaveBeenCalled();
  });

  it('notifies the other members with the label of the content type', async () => {
    const { deps } = fakeDeps({ owner: { created_by: 'u1' } });
    await shareContentToGroup(
      { ...base, contentType: 'collaborative_documents', contentId: 'd1' },
      deps
    );
    // Die Benachrichtigung ist ein losgelöstes Promise — kurz warten.
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        groupId: 'g1',
        excludeUserId: 'u1',
        type: 'group_content_shared',
        body: 'Moritz hat ein Dokument in „Kreisverband" geteilt',
        actionUrl: '/projekte/g1?beitrag=s-new',
      })
    );
  });
});

describe('notifyContentShared', () => {
  it('stays silent for a Website: the feed hides it, the link would dead-end', async () => {
    const { deps } = fakeDeps();
    notifyContentShared(
      { groupId: 'g1', userId: 'u1', contentType: 'user_sites', contentId: 's1' },
      deps
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.notify).not.toHaveBeenCalled();
  });
});

/**
 * `hydrateGroupContent` gegen eine Fake-Datenbank: welche Tabellen für welche
 * `content_type`-Zeilen gelesen werden, wie die Share-Metadaten an die
 * Datensätze kommen — und dass eine Wolke-Verbindung keinen Bucket hat.
 */
describe('hydrateGroupContent', () => {
  const shares = [
    {
      content_type: 'collaborative_documents',
      content_id: 'd1',
      shared_at: '2026-09-01T10:00:00Z',
      permissions: '{"read":true,"write":false}',
      shared_by_user_id: 'u2',
      first_name: 'Anna',
      display_name: null,
      share_id: 'share-d1',
      note: 'Bitte gegenlesen',
      pinned_at: new Date('2026-09-02T12:00:00Z'),
      pinned_by_name: 'Moritz',
      comment_count: '2',
    },
    {
      content_type: 'notebook_collections',
      content_id: 'n1',
      shared_at: '2026-09-01T09:00:00Z',
      permissions: { read: true },
      shared_by_user_id: 'u1',
      first_name: null,
      display_name: 'Moritz',
    },
    {
      content_type: 'nextcloud_share_link',
      content_id: 'link-1',
      shared_at: '2026-09-01T08:00:00Z',
      permissions: {},
      shared_by_user_id: 'u1',
      first_name: null,
      display_name: 'Moritz',
    },
  ];

  function fakeHydrateDeps() {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM group_content_shares')) return shares;
      if (sql.includes('FROM collaborative_documents')) {
        return [{ id: 'd1', title: 'Protokoll', document_subtype: 'docs', created_by: 'u2' }];
      }
      return [];
    });
    const deps: HydrateGroupContentDeps = {
      postgres: { query } as unknown as HydrateGroupContentDeps['postgres'],
      getNotebookCollectionsByIds: vi.fn(async () => [
        {
          id: 'n1',
          name: 'Kreisverband',
          description: 'Anträge',
          slug_suffix: 'Ab3xK9',
          created_at: 'x',
          updated_at: 'y',
          user_id: 'u1',
        },
      ]) as never,
      listUserAgentsByIds: vi.fn(async () => []),
      getReactionSummaries: vi.fn(
        async () => new Map([['share-d1', [{ emoji: '🎉', count: 1, reacted: false }]]])
      ),
    };
    return { deps, query };
  }

  it('leaves a user_sites share out of the feed: excluded in SQL, ignored when it slips through', async () => {
    const { deps, query } = fakeHydrateDeps();
    const withSite: unknown[] = [
      ...shares,
      {
        content_type: 'user_sites',
        content_id: 's1',
        shared_at: '2026-09-01T07:00:00Z',
        permissions: { read: true, write: true },
        shared_by_user_id: 'u1',
        first_name: null,
        display_name: 'Moritz',
        share_id: 'share-s1',
      },
    ];
    query.mockImplementation((async (sql: string) =>
      sql.includes('FROM group_content_shares') ? withSite : []) as never);
    const out = await hydrateGroupContent('g1', 'viewer', deps);
    const sharesSql = (query.mock.calls as unknown as [string][])[0][0];
    expect(sharesSql).toContain("gcs.content_type <> 'user_sites'");
    expect(JSON.stringify(out)).not.toContain('s1');
    expect(Object.values(out).flat()).not.toContainEqual(
      expect.objectContaining({ contentType: 'user_sites' })
    );
  });

  it('reads a shared Terminumfrage with its link token, unless it is in the Papierkorb', async () => {
    const { deps, query } = fakeHydrateDeps();
    query.mockImplementation((async (sql: string) => {
      if (sql.includes('FROM group_content_shares')) {
        return [{ ...shares[0], content_type: 'schedule_polls', content_id: 'p1' }];
      }
      return sql.includes('FROM schedule_polls')
        ? [{ id: 'p1', title: 'Vorstand', share_token: 'abc' }]
        : [];
    }) as never);
    const out = await hydrateGroupContent('g1', 'viewer', deps);
    expect(out.schedule_polls).toEqual([
      expect.objectContaining({ id: 'p1', share_token: 'abc', shared_by_name: 'Anna' }),
    ]);
    const sql = (query.mock.calls as unknown as [string][]).map(([text]) => text).join('\n');
    expect(sql).toMatch(/FROM schedule_polls\s+WHERE .*deleted_at IS NULL/s);
  });

  it('resolves each share to its record and attaches the share metadata', async () => {
    const { deps } = fakeHydrateDeps();
    const out = await hydrateGroupContent('g1', 'viewer', deps);
    expect(out.collaborative_documents).toEqual([
      expect.objectContaining({
        id: 'd1',
        title: 'Protokoll',
        contentType: 'collaborative_documents',
        shared_at: '2026-09-01T10:00:00Z',
        group_permissions: { read: true, write: false },
        shared_by_name: 'Anna',
        shared_by_id: 'u2',
        share: {
          shareId: 'share-d1',
          note: 'Bitte gegenlesen',
          pinnedAt: '2026-09-02T12:00:00.000Z',
          pinnedByName: 'Moritz',
          commentCount: 2,
          reactions: [{ emoji: '🎉', count: 1, reacted: false }],
        },
      }),
    ]);
    expect(deps.getReactionSummaries).toHaveBeenCalledWith(
      'group_share',
      expect.arrayContaining(['share-d1']),
      'viewer'
    );
    expect(out.notebooks).toEqual([
      expect.objectContaining({
        id: 'n1',
        name: 'Kreisverband',
        slug_suffix: 'Ab3xK9',
        shared_by_name: 'Moritz',
      }),
    ]);
  });

  it('reads only the tables that have shares, and never a share-link table', async () => {
    const { deps, query } = fakeHydrateDeps();
    await hydrateGroupContent('g1', 'viewer', deps);
    const tables = query.mock.calls.map(([sql]) => sql as string);
    expect(tables.some((sql) => sql.includes('FROM collaborative_documents'))).toBe(true);
    expect(tables.some((sql) => sql.includes('FROM documents'))).toBe(false);
    expect(tables.some((sql) => sql.includes('nextcloud'))).toBe(false);
    expect(deps.listUserAgentsByIds).not.toHaveBeenCalled();
  });

  it('has no bucket for a wolke connection — the link is the access secret', async () => {
    const { deps } = fakeHydrateDeps();
    const out = await hydrateGroupContent('g1', 'viewer', deps);
    expect(JSON.stringify(out)).not.toContain('link-1');
    expect(Object.keys(out).sort()).toEqual([
      'canvas_templates',
      'collaborative_documents',
      'documents',
      'generators',
      'group_posts',
      'notebooks',
      'recipes',
      'schedule_polls',
      'system_agents',
      'system_notebooks',
      'system_recipes',
      'templates',
      'texts',
      'user_agents',
    ]);
  });

  it('resolves a shared system recipe from the registry, a dropped one disappears', async () => {
    const share = (contentId: string) => ({
      content_type: 'system_recipes',
      content_id: contentId,
      shared_at: '2026-11-24T10:00:00Z',
      permissions: {},
      shared_by_user_id: 'u2',
      first_name: 'Jana',
      display_name: null,
      share_id: `share-${contentId}`,
    });
    const query = vi.fn(async (sql: string) =>
      sql.includes('FROM group_content_shares')
        ? [share('presse-bayern-partei'), share('gibt-es-nicht-mehr')]
        : []
    );
    const { deps } = fakeHydrateDeps();
    deps.postgres = { query } as unknown as HydrateGroupContentDeps['postgres'];
    const out = await hydrateGroupContent('g1', 'viewer', deps);
    expect(out.system_recipes).toEqual([
      expect.objectContaining({
        id: 'presse-bayern-partei',
        mention: 'presse-bayern-partei',
        contentType: 'system_recipes',
        system: true,
      }),
    ]);
  });

  it('puts a shared recipe in the recipes bucket, behind the same visibility gate', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM group_content_shares')) {
        return [
          {
            content_type: 'user_text_forms',
            content_id: 'r1',
            shared_at: '2026-11-11T10:00:00Z',
            permissions: {},
            shared_by_user_id: 'u2',
            first_name: 'Jana',
            display_name: null,
            share_id: 'share-r1',
          },
        ];
      }
      if (sql.includes('FROM user_text_forms')) {
        return [{ id: 'r1', title: 'OV-Einladung', mention: 'ov-einladung', user_id: 'u2' }];
      }
      return [];
    });
    const { deps } = fakeHydrateDeps();
    deps.postgres = { query } as unknown as HydrateGroupContentDeps['postgres'];
    const out = await hydrateGroupContent('g1', 'viewer', deps);
    expect(out.recipes).toEqual([
      expect.objectContaining({
        id: 'r1',
        mention: 'ov-einladung',
        contentType: 'user_text_forms',
        shared_by_name: 'Jana',
      }),
    ]);
    const recipeSql = query.mock.calls
      .map(([sql]) => sql as string)
      .find((sql) => sql.includes('FROM user_text_forms'));
    expect(recipeSql).toContain('deleted_at IS NULL');
    expect(recipeSql).toContain("share_mode <> 'private'");
    expect(recipeSql).toContain("moderation <> 'removed'");
  });

  it('resolves a feed post with its files, scoped to the group', async () => {
    const query = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.includes('FROM group_content_shares')) {
        return [
          {
            content_type: 'group_post',
            content_id: 'p1',
            shared_at: '2026-09-27T10:00:00Z',
            permissions: {},
            shared_by_user_id: 'u2',
            first_name: 'Jana',
            display_name: null,
            share_id: 'share-p1',
            note: null,
            pinned_at: null,
            pinned_by_name: null,
            comment_count: 0,
          },
        ];
      }
      if (sql.includes('FROM group_posts')) {
        return [
          {
            id: 'p1',
            body: 'Wer hilft am Samstag?',
            author_id: 'u2',
            files: [
              { id: 'f1', file_name: 'Plan.pdf', mime_type: 'application/pdf', size_bytes: 9 },
            ],
          },
        ];
      }
      return [];
    });
    const out = await hydrateGroupContent('g1', 'viewer', {
      postgres: { query } as unknown as HydrateGroupContentDeps['postgres'],
      getNotebookCollectionsByIds: vi.fn(async () => []) as never,
      listUserAgentsByIds: vi.fn(async () => []),
      getReactionSummaries: vi.fn(async () => new Map()),
    });
    const postCall = query.mock.calls.find(([sql]) => sql.includes('FROM group_posts'));
    expect(postCall?.[1]).toEqual([['p1'], 'g1']);
    expect(out.group_posts).toEqual([
      expect.objectContaining({
        id: 'p1',
        body: 'Wer hilft am Samstag?',
        shared_by_name: 'Jana',
        files: [expect.objectContaining({ file_name: 'Plan.pdf' })],
        share: expect.objectContaining({ shareId: 'share-p1' }),
      }),
    ]);
  });

  it('hands out signed canvas thumbnails, never the auth-only download URL', async () => {
    const share = (content_type: string, content_id: string) => ({
      content_type,
      content_id,
      shared_at: '2026-09-28T10:00:00Z',
      permissions: {},
      shared_by_user_id: 'u1',
      first_name: null,
      display_name: 'Moritz',
    });
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM group_content_shares')) {
        return [share('collaborative_documents', 'c1'), share('canvas_template', 't1')];
      }
      if (sql.includes("document_subtype = 'canvas'")) {
        return [{ id: 't1', title: 'Vorlage', thumbnail_url: '/api/share/tok2/download' }];
      }
      if (sql.includes('FROM collaborative_documents')) {
        return [
          {
            id: 'c1',
            title: 'Arten retten',
            document_subtype: 'canvas',
            thumbnail_url: '/api/share/tok1/download',
          },
        ];
      }
      return [];
    });
    const out = await hydrateGroupContent('g1', 'viewer', {
      postgres: { query } as unknown as HydrateGroupContentDeps['postgres'],
      getNotebookCollectionsByIds: vi.fn(async () => []) as never,
      listUserAgentsByIds: vi.fn(async () => []),
      getReactionSummaries: vi.fn(async () => new Map()),
    });
    expect(out.collaborative_documents[0]?.thumbnail_url).toBe(
      'signed:c1:/api/share/tok1/download'
    );
    expect(out.canvas_templates[0]?.thumbnail_url).toBe('signed:t1:/api/share/tok2/download');
  });

  it('returns empty buckets for a project with nothing shared', async () => {
    const { deps, query } = fakeHydrateDeps();
    query.mockResolvedValue([]);
    const out = await hydrateGroupContent('g1', 'viewer', deps);
    expect(Object.values(out).every((b: unknown[]) => b.length === 0)).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
  });
});

/**
 * Both halves build their SQL from a table name (`CONTENT_TABLE_NAME_MAP`),
 * which `trashReaders.vitest.ts` cannot see — so the Papierkorb filter is
 * pinned here: a trashed item can neither be shared nor show up in a Projekt.
 */
describe('Papierkorb: trashed content in Projekte', () => {
  it.each<[GroupContentType, string]>([
    ['user_documents', 'user_documents'],
    ['database', 'user_templates'],
    ['user_agents', 'user_agents'],
    ['documents', 'documents'],
  ])('refuses to share trashed %s (%s)', async (contentType, table) => {
    const { deps, queryOne } = fakeDeps({ owner: null });
    const out = await shareContentToGroup({ ...base, contentType, contentId: 'x1' }, deps);
    expect(out.status).toBe(404);
    const ownership = (queryOne.mock.calls as unknown as Array<[string]>)
      .map(([sql]) => sql)
      .find((sql) => sql.includes(`FROM ${table} WHERE id = $1`));
    expect(ownership).toContain('deleted_at IS NULL');
  });

  it('adds no deleted_at clause for a table without a Papierkorb', async () => {
    const { deps, queryOne } = fakeDeps({ owner: { user_id: 'u1' } });
    await shareContentToGroup({ ...base, contentType: 'custom_generators', contentId: 'x1' }, deps);
    const [ownership] = queryOne.mock.calls[0] as unknown as [string];
    expect(ownership).toContain('FROM custom_generators');
    expect(ownership).not.toContain('deleted_at');
  });

  it('hydrates saved texts and Vorlagen without their trashed rows', async () => {
    const query = vi.fn(async (sql: string) =>
      sql.includes('FROM group_content_shares')
        ? [
            { content_type: 'user_documents', content_id: 't1', permissions: {} },
            { content_type: 'database', content_id: 'v1', permissions: {} },
          ]
        : []
    );
    await hydrateGroupContent('g1', 'viewer', {
      postgres: { query } as unknown as HydrateGroupContentDeps['postgres'],
      getNotebookCollectionsByIds: vi.fn(async () => []) as never,
      listUserAgentsByIds: vi.fn(async () => []),
      getReactionSummaries: vi.fn(async () => new Map()),
    });
    const sqls = query.mock.calls.map(([sql]) => sql);
    expect(sqls.find((sql) => sql.includes('FROM user_documents'))).toContain('deleted_at IS NULL');
    expect(sqls.find((sql) => sql.includes('FROM user_templates'))).toContain('deleted_at IS NULL');
  });

  it('leaves Vorlagen a moderator removed out of the Projekt (#4700)', async () => {
    const query = vi.fn(async (sql: string) =>
      sql.includes('FROM group_content_shares')
        ? [{ content_type: 'database', content_id: 'v1', permissions: {} }]
        : []
    );
    await hydrateGroupContent('g1', 'viewer', {
      postgres: { query } as unknown as HydrateGroupContentDeps['postgres'],
      getNotebookCollectionsByIds: vi.fn(async () => []) as never,
      listUserAgentsByIds: vi.fn(async () => []),
      getReactionSummaries: vi.fn(async () => new Map()),
    });
    const sqls = query.mock.calls.map(([sql]) => sql);
    expect(sqls.find((sql) => sql.includes('FROM user_templates'))).toContain(
      "moderation <> 'removed'"
    );
  });
});
