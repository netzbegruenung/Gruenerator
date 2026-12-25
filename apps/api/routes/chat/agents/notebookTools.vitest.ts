/**
 * `notebooks` gegen Fakes für Helper, Zugriff, Suche, Wolke-Vorschau und
 * Datenbank — kein Qdrant, kein Postgres, keine Wolke. Alles kommt über
 * `ctx.deps` herein, wie der Provider in `cloudFileTools.vitest.ts`.
 */
import { describe, expect, it, vi } from 'vitest';

import { createSourceRegistry } from '../services/agenticLoop/sourceRegistry.js';

import { makeNotebooksTool, type NotebookToolDeps } from './notebookTools.js';
import { collectionsForLocale } from './searchTools.js';

// `emitToolConfirmAction` legt die Karte in Redis ab; ohne erreichbares Redis
// antwortet der Client nie. Gemockt wird nur der Speicher, die Karte samt
// `CONFIRM_ACTION_CONFIG`-Eintrag bleibt echt.
vi.mock('../services/pendingActionStore.js', () => ({
  pendingActionStore: { store: async () => {} },
}));

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { NotebookCollection } from '../../../database/services/NotebookQdrantHelper.js';
import type { NotebookAccess } from '../../../services/notebook/notebookAccess.js';
import type { SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';
import type { SSEWriter } from '../services/sseHelpers.js';

type ToolResult = Record<string, unknown>;

const OWNER: NotebookAccess = { exists: true, isOwner: true, canRead: true, canEdit: true };
const READER: NotebookAccess = { exists: true, isOwner: false, canRead: true, canEdit: false };
const EDITOR: NotebookAccess = { exists: true, isOwner: false, canRead: true, canEdit: true };
const DENIED: NotebookAccess = { exists: false, isOwner: false, canRead: false, canEdit: false };

function collection(over: Partial<NotebookCollection> = {}): NotebookCollection {
  return {
    id: 'n1',
    user_id: 'user-1',
    name: 'Kreisverband',
    description: 'Anträge und Protokolle',
    slug_suffix: 'Ab3xK9',
    document_count: 2,
    share_mode: 'private',
    edit_policy: 'owner_only',
    is_public: false,
    public_ownership: null,
    audience: 'de-DE',
    settings: { wolke_folders: [], linked_docs: [] },
    ...over,
  } as NotebookCollection;
}

interface CtxOptions {
  userId?: string | null;
  access?: NotebookAccess;
  collection?: NotebookCollection | null;
  collections?: NotebookCollection[];
  docs?: string[];
  priorities?: Record<string, 'high' | 'low'>;
  /** Antwort auf SQL nach Muster. */
  query?: (sql: string, params: unknown[]) => unknown[];
  preview?: NotebookToolDeps['preview'];
  search?: NotebookToolDeps['search'];
  searchSystem?: NotebookToolDeps['searchSystem'];
  /** Antwort auf `scope='basis'` — die öffentlich gelisteten Notebooks. */
  publicCollections?: NotebookCollection[];
  sharedCollections?: Array<NotebookCollection & { shared_via_groups: string[] }>;
  groups?: Array<{ id: string; name: string; role: string }>;
  registry?: SourceRegistry;
  userText?: string;
}

function makeCtx(opts: CtxOptions = {}) {
  const notes: Array<[string, string]> = [];
  const registered: unknown[] = [];
  const sseEvents: Array<[string, unknown]> = [];
  const sourceRegistry =
    opts.registry ??
    ({
      note: (title: string, content: string) => notes.push([title, content]),
      register: (results: unknown) => {
        registered.push(results);
        return '[1] Auszug';
      },
    } as unknown as SourceRegistry);
  const sse = {
    send: (event: string, payload: unknown) => sseEvents.push([event, payload]),
    rendersConfirmAction: () => true,
    acceptsAnotherConfirmCard: () => true,
  } as unknown as SSEWriter;
  const state = {
    agentConfig: { userId: opts.userId === undefined ? 'user-1' : opts.userId },
    userLocale: 'de-AT',
    messages: opts.userText ? [{ role: 'user', content: opts.userText }] : [],
  } as unknown as ChatGraphState;

  const row = opts.collection === undefined ? collection() : opts.collection;
  const helper = {
    getUserNotebookCollections: vi.fn(async () => opts.collections ?? (row ? [row] : [])),
    getNotebookCollection: vi.fn(async () => row),
    getNotebookCollectionBySlugSuffix: vi.fn(async (suffix: string) =>
      suffix === 'A4iT3N' ? { id: 'c0ffee00-0000-4000-8000-000000000001' } : null
    ),
    updateNotebookCollection: vi.fn(async () => ({ success: true })),
    trashNotebookCollection: vi.fn(async () => 'ok' as const),
    storeNotebookCollection: vi.fn(async () => ({
      success: true,
      collection_id: 'n-new',
      slug_suffix: 'Zz9yX1',
    })),
    addDocumentsToCollection: vi.fn(async (_id: string, ids: string[]) => ({
      success: true,
      added_count: ids.length,
    })),
    getCollectionDocuments: vi.fn(async () =>
      (opts.docs ?? ['d1', 'd2']).map((document_id) => ({
        document_id,
        added_at: '',
        added_by: null,
        priority: opts.priorities?.[document_id] ?? null,
      }))
    ),
  };
  const db = {
    query: vi.fn(async (sql: string, params: unknown[]) => opts.query?.(sql, params) ?? []),
  };
  const deps: NotebookToolDeps = {
    helper: helper as unknown as NotebookToolDeps['helper'],
    access: vi.fn(async () => opts.access ?? OWNER),
    search:
      opts.search ?? vi.fn(async () => ({ ok: false as const, error: 'Suche nicht konfiguriert' })),
    searchSystem:
      opts.searchSystem ??
      vi.fn(async ({ collection }: { collection: string }) => ({
        collection,
        query: 'q',
        searchMode: 'hybrid',
        resultsCount: 1,
        results: [
          {
            rank: 1,
            relevance: 'hoch',
            source: 'Hitzeaktionsplan',
            url: 'https://x/1',
            excerpt: 'Der Plan sieht vor …',
            searchMethod: 'hybrid',
            collectionId: collection,
          },
        ],
      })),
    listPublic: vi.fn(async () => opts.publicCollections ?? []),
    listShared: vi.fn(async () => opts.sharedCollections ?? []),
    preview: opts.preview ?? vi.fn(async () => ({ error: 'Vorschau nicht konfiguriert' })),
    findGroups: vi.fn(async () =>
      (opts.groups ?? []).map((g) => ({ ...g, slug_suffix: null, member_count: 1 }))
    ),
    db: db as unknown as NotebookToolDeps['db'],
  };
  const tool = makeNotebooksTool({ state, sse, threadId: 'thread-1', sourceRegistry, deps });
  const run = async (args: Record<string, unknown>): Promise<ToolResult> =>
    (await (tool.execute as (a: unknown, o: unknown) => Promise<ToolResult>)(
      { confirm: false, limit: 15, ...args },
      {}
    )) ?? {};
  return { run, notes, registered, sseEvents, helper, db, deps, sourceRegistry };
}

function card(sseEvents: Array<[string, unknown]>) {
  const found = sseEvents.find(([e]) => e === 'confirm_action');
  return found?.[1] as
    { type: string; metadata: Array<{ key: string; value: string }> } | undefined;
}

describe('list', () => {
  it('rows carry the id as ref so get/search can follow', async () => {
    const { run, registered } = makeCtx();
    const result = await run({ action: 'list' });
    expect(result.resultCount).toBe(1);
    expect(result.results).toEqual([
      {
        title: 'Kreisverband',
        url: '/notebooks/kreisverband-Ab3xK9',
        type: 'Notebook',
        snippet: 'Anträge und Protokolle',
        ref: 'n1',
      },
    ]);
    expect(registered).toHaveLength(1);
  });

  it('lists the system notebooks, keyed by what gruenerator_search accepts', async () => {
    const { run } = makeCtx();
    const result = await run({ action: 'list', scope: 'system' });
    const rows = result.results as Array<{ title: string; type: string; ref: string }>;

    expect(result.scope).toBe('system');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.type === 'System-Notebook')).toBe(true);

    // Die tragende Zusicherung: jede genannte Sammlung ist auch durchsuchbar.
    // Ohne sie kann die Ableitung still abdriften und der Agent nennt Korpora,
    // die `gruenerator_search` nicht annimmt.
    const searchable = collectionsForLocale('de-AT');
    expect(rows.map((r) => r.ref).filter((key) => !searchable.includes(key))).toEqual([]);
  });

  it('scopes the system list to the locale of the session', async () => {
    const { run } = makeCtx();
    const rows = (await run({ action: 'list', scope: 'system' })).results as Array<{ ref: string }>;
    // Die Sitzung ist de-AT; die deutschen Landesverbände gehören nicht hinein.
    expect(rows.map((r) => r.ref)).toEqual([...collectionsForLocale('de-AT')]);
    expect(rows.map((r) => r.ref)).not.toContain('hessen');
  });

  it('points each system notebook at notebook_quellen with its key', async () => {
    const { run } = makeCtx();
    const rows = (await run({ action: 'list', scope: 'system' })).results as Array<{
      ref: string;
      snippet: string;
    }>;
    for (const r of rows) {
      expect(r.snippet).toContain(`notebook_quellen mit notebookId=${r.ref}`);
    }
  });

  it('lists publicly listed notebooks without the caller’s own', async () => {
    const mine = collection({ id: 'n1', user_id: 'user-1', name: 'Meins' });
    const theirs = collection({
      id: 'n2',
      user_id: 'user-2',
      name: 'Klimaanträge',
      slug_suffix: 'Qq7wE2',
      description: 'Anträge aus dem Kreisverband',
      is_public: true,
    });
    const { run } = makeCtx({ publicCollections: [mine, theirs] });
    const result = await run({ action: 'list', scope: 'basis' });

    expect(result.scope).toBe('basis');
    expect(result.results).toEqual([
      {
        title: 'Klimaanträge',
        url: '/notebooks/klimaantraege-Qq7wE2',
        type: 'Öffentliches Notebook',
        snippet: 'Anträge aus dem Kreisverband',
        ref: 'n2',
      },
    ]);
  });

  it('lists notebooks shared into the caller’s Projekte, naming the Projekt', async () => {
    const shared = {
      ...collection({
        id: 'n3',
        user_id: 'user-2',
        name: 'Haushalt',
        slug_suffix: 'Hh3kL9',
        description: 'Haushaltsanträge',
      }),
      shared_via_groups: ['KV Nord'],
    };
    const { run, deps } = makeCtx({ sharedCollections: [shared] });
    const result = await run({ action: 'list', scope: 'shared' });

    expect(deps.listShared).toHaveBeenCalledWith('user-1');
    expect(result.scope).toBe('shared');
    expect(result.results).toEqual([
      {
        title: 'Haushalt',
        url: '/notebooks/haushalt-Hh3kL9',
        type: 'Geteiltes Notebook · KV Nord',
        snippet: 'Haushaltsanträge',
        ref: 'n3',
      },
    ]);
  });

  it('passes the session locale to the public listing', async () => {
    const { run, deps } = makeCtx();
    await run({ action: 'list', scope: 'basis' });
    expect(deps.listPublic).toHaveBeenCalledWith('de-AT');
  });

  it('defaults to the caller’s own notebooks', async () => {
    const { run, helper } = makeCtx();
    const result = await run({ action: 'list' });
    expect(result.scope).toBe('mine');
    expect(helper.getUserNotebookCollections).toHaveBeenCalled();
  });

  it('refuses without a signed-in person', async () => {
    const { run } = makeCtx({ userId: null });
    expect(String((await run({ action: 'list' })).error)).toContain('Nutzer-Sitzung');
  });
});

describe('get', () => {
  const withRows = () =>
    makeCtx({
      collection: collection({
        share_mode: 'groups',
        settings: {
          wolke_folders: [
            { shareLinkId: 'link-1', folderPath: 'Anträge/2026', folderName: '2026' },
          ],
          linked_docs: [{ docId: 'o1', docTitle: 'Protokoll' }],
        },
      }),
      query: (sql) => {
        if (sql.includes('FROM documents')) {
          return [
            { id: 'd1', title: 'Antrag Radweg' },
            { id: 'd2', title: 'Haushalt' },
          ];
        }
        if (sql.includes('group_content_shares')) return [{ id: 'g1', name: 'Fraktion' }];
        if (sql.includes('wolke_pending_files')) return [{ n: 3 }];
        return [];
      },
    });

  it('returns the details and one grounded block naming folders, groups and titles', async () => {
    const { run, registered, notes } = withRows();
    const result = await run({ action: 'get', id: 'n1' });
    const nb = result.notebook as Record<string, unknown>;
    expect(nb.documentCount).toBe(2);
    expect(nb.pendingCount).toBe(3);
    expect(nb.linkedDocCount).toBe(1);
    expect(nb.sharedGroups).toEqual([{ id: 'g1', name: 'Fraktion' }]);
    expect(nb.documents).toEqual([
      { id: 'd1', title: 'Antrag Radweg' },
      { id: 'd2', title: 'Haushalt' },
    ]);
    expect(notes).toHaveLength(0);
    expect(registered).toHaveLength(1);
    const text = (registered[0] as Array<{ content: string }>)[0].content;
    expect(text).toContain('2026 (Anträge/2026)');
    expect(text).toContain('Fraktion');
    expect(text).toContain('Antrag Radweg');
    expect(text).toContain('3 neue Datei(en)');
  });

  it('is readable for a share recipient', async () => {
    const { run } = makeCtx({ access: READER });
    const result = await run({ action: 'get', id: 'n1' });
    expect((result.notebook as Record<string, unknown>).isOwner).toBe(false);
  });

  it('does not exist for someone without access', async () => {
    const { run } = makeCtx({ access: DENIED });
    expect(String((await run({ action: 'get', id: 'n1' })).error)).toContain('kein Zugriff');
  });

  // Die Sammlung liegt in Qdrant, Titel/Freigaben/Warteschlange in Postgres.
  it('still answers when the postgres lookups fail', async () => {
    const { run } = makeCtx({
      query: () => {
        throw new Error('pg weg');
      },
    });
    const result = await run({ action: 'get', id: 'n1' });
    const nb = result.notebook as Record<string, unknown>;
    expect(nb.documentCount).toBe(2);
    expect(String(nb.note)).toContain('nicht laden');
  });
});

describe('search', () => {
  const answer = {
    ok: true as const,
    notebookName: 'Kreisverband',
    result: {
      success: true,
      answer: 'Der Radweg wird 2027 gebaut [1].',
      citations: [
        {
          index: '1',
          document_title: 'Antrag Radweg',
          document_id: 'd1',
          cited_text: 'Der Bau des Radwegs beginnt 2027.',
          source_url: null,
        },
      ],
      sources: [],
      allSources: [],
      metadata: {} as never,
    },
  };

  it('returns the answer and registers the citations as sources', async () => {
    const search = vi.fn(async () => answer);
    const { run, registered, notes } = makeCtx({ search });
    const result = await run({ action: 'search', id: 'n1', query: 'Wann kommt der Radweg?' });
    expect(search).toHaveBeenCalledWith({
      collectionId: 'n1',
      query: 'Wann kommt der Radweg?',
      userId: 'user-1',
    });
    expect(result.answer).toContain('2027');
    expect(result.resultCount).toBe(1);
    expect(result.sources).toBe('[1] Auszug');
    expect(notes).toHaveLength(0);
    const sources = registered[0] as Array<Record<string, unknown>>;
    expect(sources[0]).toMatchObject({
      source: 'notebook',
      title: 'Antrag Radweg',
      content: 'Der Bau des Radwegs beginnt 2027.',
      documentId: 'd1',
      collectionId: 'n1',
    });
  });

  it('carries the source priority of the notebook link into the register', async () => {
    const { run, registered } = makeCtx({
      search: vi.fn(async () => answer),
      priorities: { d1: 'high' },
    });
    await run({ action: 'search', id: 'n1', query: 'Wann kommt der Radweg?' });
    const sources = registered[0] as Array<Record<string, unknown>>;
    expect(sources[0]).toMatchObject({ documentId: 'd1', priority: 'high' });
  });

  it('turns an empty notebook into a note, not a source', async () => {
    const { run, registered, notes } = makeCtx({
      search: async () => ({ ok: false, error: 'Dieses Notebook enthält noch keine Dokumente.' }),
    });
    const result = await run({ action: 'search', id: 'n1', query: 'x' });
    expect(String(result.error)).toContain('keine Dokumente');
    expect(registered).toHaveLength(0);
    expect(notes).toHaveLength(1);
  });

  it('needs a query', async () => {
    const { run } = makeCtx();
    expect(String((await run({ action: 'search', id: 'n1' })).error)).toContain('query');
  });
});

// Live 28.09.2026: get/search mit id="berlin" endeten in „nicht gefunden".
describe('System-Notebook als id', () => {
  it('get hands over to notebook_quellen and gruenerator_search', async () => {
    const { run, deps } = makeCtx();
    const out = await run({ action: 'get', id: 'oesterreich' });
    expect(out.error).toMatch(/notebook_quellen mit notebookId="oesterreich"/);
    expect(out.error).toMatch(/gruenerator_search mit collection="oesterreich"/);
    expect(deps.access).not.toHaveBeenCalled();
  });

  // Live 25.11.2026: im Projekt-Chat mit „@Grüne Hessen" rief der Planer
  // search mit id="hessen-notebook" — die id aus seinem Prompt. Die Übergabe
  // als Fehler kostete einen Schritt; die Suche selbst kann das Werkzeug.
  it.each(['oesterreich', 'oesterreich-notebook'])(
    'search with %s searches the collection',
    async (id) => {
      const { run, deps, registered } = makeCtx();
      const out = await run({ action: 'search', id, query: 'Hitzeschutz' });
      expect(deps.searchSystem).toHaveBeenCalledWith({
        query: 'Hitzeschutz',
        collection: 'oesterreich',
      });
      expect(deps.access).not.toHaveBeenCalled();
      expect(out.error).toBeUndefined();
      expect(out).toMatchObject({ resultCount: 1, sources: '[1] Auszug' });
      expect(registered[0]).toEqual([
        expect.objectContaining({
          title: 'Hitzeaktionsplan',
          content: 'Der Plan sieht vor …',
          url: 'https://x/1',
          collectionId: 'oesterreich',
        }),
      ]);
    }
  );

  it('search without hits says so and hands over nothing else', async () => {
    const { run } = makeCtx({
      searchSystem: vi.fn(async () => ({
        collection: 'oesterreich',
        query: 'q',
        searchMode: 'hybrid',
        resultsCount: 0,
        results: [],
      })),
    });
    const out = await run({ action: 'search', id: 'oesterreich', query: 'Hitzeschutz' });
    expect(out).toMatchObject({ resultCount: 0 });
    expect(String(out.message)).toMatch(/Keine Treffer/);
  });

  it('a failed system search is an error, not an empty result', async () => {
    const { run } = makeCtx({
      searchSystem: vi.fn(async () => ({
        collection: 'oesterreich',
        query: 'q',
        searchMode: 'hybrid',
        resultsCount: 0,
        results: [],
        error: true,
        message: 'Suche fehlgeschlagen: timeout',
      })),
    });
    const out = await run({ action: 'search', id: 'oesterreich', query: 'Hitzeschutz' });
    expect(out.error).toMatch(/Suche fehlgeschlagen: timeout/);
  });

  it('names the locale limit for a system key this turn cannot use', async () => {
    const { run, deps } = makeCtx();
    const out = await run({ action: 'get', id: 'berlin' });
    expect(out.error).toMatch(/steht hier nicht zur Verfügung/);
    expect(deps.access).not.toHaveBeenCalled();
  });

  it('leaves a real notebook id alone', async () => {
    const { run, deps } = makeCtx();
    await run({ action: 'get', id: 'c0ffee00-0000-4000-8000-000000000001' });
    expect(deps.access).toHaveBeenCalled();
  });
});

describe('create', () => {
  it('creates an empty private notebook with the audience of the session', async () => {
    const { run, helper, notes } = makeCtx();
    const result = await run({ action: 'create', name: 'Wahlkampf 2026', description: ' Pläne ' });
    expect(result.ok).toBe(true);
    expect(result.notebook).toEqual({
      id: 'n-new',
      name: 'Wahlkampf 2026',
      url: '/notebooks/wahlkampf-2026-Zz9yX1',
    });
    expect(helper.storeNotebookCollection).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        name: 'Wahlkampf 2026',
        description: 'Pläne',
        audience: 'de-AT',
        document_count: 0,
      })
    );
    expect(notes[0][1]).toContain('angelegt');
  });

  it('needs a name', async () => {
    const { run, helper } = makeCtx();
    expect(String((await run({ action: 'create' })).error)).toContain('name');
    expect(helper.storeNotebookCollection).not.toHaveBeenCalled();
  });

  // Ein Turn, der Änderungen ausschließt, darf keine bekommen — auch nicht direkt.
  it('is refused when the message rules out persistent changes', async () => {
    const { run, helper } = makeCtx({
      userText: 'Erstell dafür bitte kein Notebook, antworte nur im Chat.',
    });
    const result = await run({ action: 'create', name: 'Test' });
    expect(String(result.error)).toContain('schließt Änderungen aus');
    expect(helper.storeNotebookCollection).not.toHaveBeenCalled();
  });

  it('with wolkeFolder asks first and creates nothing on its own', async () => {
    const preview = vi.fn(async () => ({
      root: {
        connectionId: 'link-1',
        providerId: 'nextcloud-share' as const,
        label: 'Anträge',
        host: 'wolke.example',
        origin: 'own' as const,
        isActive: true,
        secret: 'https://wolke.example/s/AbC',
      },
      folderName: '2026',
      fileCount: 8,
      alreadyImported: 2,
    }));
    const { run, helper, sseEvents } = makeCtx({ preview });
    const result = await run({
      action: 'create',
      name: 'Anträge 2026',
      wolkeFolder: { connectionId: 'link-1', path: 'Anträge/2026' },
    });
    expect(preview).toHaveBeenCalledWith({
      userId: 'user-1',
      connectionId: 'link-1',
      folderPath: 'Anträge/2026',
      includeSubfolders: false,
    });
    expect(helper.storeNotebookCollection).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      needsConfirmation: true,
      fileCount: 8,
      alreadyImported: 2,
      willImportNow: 5,
      willQueue: 1,
    });
    const c = card(sseEvents);
    expect(c?.type).toBe('attach_wolke_folder');
    expect(c?.metadata).toContainEqual({ key: 'Notebook', value: 'Anträge 2026 (neu)' });
    expect(c?.metadata).toContainEqual({ key: 'Dateien', value: '8, davon 2 schon importiert' });
    expect(c?.metadata).toContainEqual({
      key: 'Jetzt',
      value: 'bis zu 5 sofort auslesen, 1 unter „Neue Dateien"',
    });
  });
});

describe('add_wolke_folder', () => {
  const ownPreview = () =>
    vi.fn(async () => ({
      root: {
        connectionId: 'link-1',
        providerId: 'nextcloud-share' as const,
        label: 'Anträge',
        host: 'wolke.example',
        origin: 'own' as const,
        isActive: true,
        secret: 'https://wolke.example/s/AbC',
      },
      folderName: 'Reden',
      fileCount: 3,
      alreadyImported: 0,
    }));

  it('emits the card with the existing collection', async () => {
    const { run, sseEvents } = makeCtx({ preview: ownPreview() });
    const result = await run({
      action: 'add_wolke_folder',
      id: 'n1',
      wolkeFolder: { path: 'Reden' },
    });
    expect(result.needsConfirmation).toBe(true);
    const c = card(sseEvents) as {
      payload?: unknown;
      metadata: Array<{ key: string; value: string }>;
    };
    expect(c.metadata).toContainEqual({ key: 'Notebook', value: 'Kreisverband' });
    expect(c.metadata).toContainEqual({ key: 'Jetzt', value: 'bis zu 3 sofort auslesen' });
  });

  it('is owner-only', async () => {
    const preview = ownPreview();
    const { run, sseEvents } = makeCtx({ access: EDITOR, preview });
    const result = await run({
      action: 'add_wolke_folder',
      id: 'n1',
      wolkeFolder: { path: 'Reden' },
    });
    expect(String(result.error)).toContain('Eigentümer');
    expect(preview).not.toHaveBeenCalled();
    expect(sseEvents).toHaveLength(0);
  });

  it('does not ask twice for a folder that is already attached', async () => {
    const { run, sseEvents } = makeCtx({
      preview: ownPreview(),
      collection: collection({
        settings: {
          wolke_folders: [{ shareLinkId: 'link-1', folderPath: 'Reden', folderName: 'Reden' }],
        },
      }),
    });
    const result = await run({
      action: 'add_wolke_folder',
      id: 'n1',
      wolkeFolder: { path: 'Reden' },
    });
    expect(result.alreadyAttached).toBe(true);
    expect(sseEvents).toHaveLength(0);
  });

  it('passes a preview error through (e.g. a group-shared connection)', async () => {
    const { run, sseEvents } = makeCtx({
      preview: async () => ({ error: 'Keine eigene aktive Verbindung mit der Id "link-9".' }),
    });
    const result = await run({
      action: 'add_wolke_folder',
      id: 'n1',
      wolkeFolder: { connectionId: 'link-9', path: 'Reden' },
    });
    expect(String(result.error)).toContain('link-9');
    expect(sseEvents).toHaveLength(0);
  });
});

describe('add_documents', () => {
  it('attaches owned documents and links office docs', async () => {
    const { run, helper } = makeCtx({
      query: (sql) => {
        // d1 hängt schon im Notebook — gehört der Person, wird aber nicht doppelt angehängt.
        if (sql.includes('FROM documents')) return [{ id: 'd3' }, { id: 'd1' }];
        if (sql.includes('collaborative_documents')) return [{ id: 'o1', title: 'Protokoll' }];
        return [];
      },
    });
    const result = await run({
      action: 'add_documents',
      id: 'n1',
      documentIds: ['d3', 'o1', 'd1'],
    });
    expect(result).toMatchObject({ ok: true, added: 1, linked: 1 });
    expect(helper.addDocumentsToCollection).toHaveBeenCalledWith('n1', ['d3'], 'user-1');
    const [, patch] = helper.updateNotebookCollection.mock.calls[0] as unknown as [
      string,
      { document_count: number; settings: { linked_docs: unknown[] } },
    ];
    expect(patch.document_count).toBe(3);
    expect(patch.settings.linked_docs).toEqual([
      { docId: 'o1', docTitle: 'Protokoll', documentId: null, lastSyncedAt: null },
    ]);
    expect(String(result.note)).toContain('Synchronisieren');
  });

  it('names ids that are not the caller’s', async () => {
    const { run, helper } = makeCtx({ query: () => [] });
    const result = await run({ action: 'add_documents', id: 'n1', documentIds: ['fremd'] });
    expect(String(result.error)).toContain('fremd');
    expect(helper.addDocumentsToCollection).not.toHaveBeenCalled();
  });

  it('needs edit rights', async () => {
    const { run } = makeCtx({ access: READER });
    const result = await run({ action: 'add_documents', id: 'n1', documentIds: ['d3'] });
    expect(String(result.error)).toContain('Berechtigung');
  });
});

describe('rename', () => {
  it('works for an editor of a shared notebook', async () => {
    const { run, helper } = makeCtx({ access: EDITOR });
    const result = await run({ action: 'rename', id: 'n1', name: 'Neu' });
    expect(result.ok).toBe(true);
    expect(helper.updateNotebookCollection).toHaveBeenCalledWith('n1', { name: 'Neu' });
  });

  it('is refused for a reader', async () => {
    const { run, helper } = makeCtx({ access: READER });
    expect(String((await run({ action: 'rename', id: 'n1', name: 'Neu' })).error)).toContain(
      'Berechtigung'
    );
    expect(helper.updateNotebookCollection).not.toHaveBeenCalled();
  });
});

describe('update', () => {
  it('needs at least one field', async () => {
    const { run, helper } = makeCtx();
    expect(String((await run({ action: 'update', id: 'n1' })).error)).toContain('customPrompt');
    expect(helper.updateNotebookCollection).not.toHaveBeenCalled();
  });

  it('is refused for a reader', async () => {
    const { run, helper } = makeCtx({ access: READER });
    const result = await run({ action: 'update', id: 'n1', description: 'Neu' });
    expect(String(result.error)).toContain('Berechtigung');
    expect(helper.updateNotebookCollection).not.toHaveBeenCalled();
  });

  it('is refused when the message rules out persistent changes', async () => {
    const { run, helper } = makeCtx({ userText: 'Ändere nichts, antworte nur im Chat.' });
    const result = await run({ action: 'update', id: 'n1', description: 'Neu' });
    expect(String(result.error)).toContain('schließt Änderungen aus');
    expect(helper.updateNotebookCollection).not.toHaveBeenCalled();
  });

  it('refuses more than 10 labels or labels over 40 characters', async () => {
    const { run, helper } = makeCtx();
    const many = Array.from({ length: 11 }, (_, i) => `L${i}`);
    expect(String((await run({ action: 'update', id: 'n1', labels: many })).error)).toContain('10');
    expect(
      String((await run({ action: 'update', id: 'n1', labels: ['x'.repeat(41)] })).error)
    ).toContain('40');
    expect(helper.updateNotebookCollection).not.toHaveBeenCalled();
  });

  it('writes description, custom prompt and labels, keeping the other settings', async () => {
    const { run, helper, notes } = makeCtx({ access: EDITOR });
    const result = await run({
      action: 'update',
      id: 'n1',
      description: ' Anträge ',
      customPrompt: 'Antworte knapp.',
      labels: [' Verkehr ', '', 'Klima'],
    });
    expect(result.ok).toBe(true);
    expect(helper.updateNotebookCollection).toHaveBeenCalledWith('n1', {
      description: 'Anträge',
      custom_prompt: 'Antworte knapp.',
      settings: { wolke_folders: [], linked_docs: [], labels: ['Verkehr', 'Klima'] },
    });
    expect(notes).toHaveLength(1);
  });

  it('touches only the fields it was given', async () => {
    const { run, helper } = makeCtx();
    await run({ action: 'update', id: 'n1', customPrompt: '' });
    expect(helper.updateNotebookCollection).toHaveBeenCalledWith('n1', { custom_prompt: null });
  });
});

describe('set_visibility', () => {
  it('emits the card with the resulting state, explaining „Mit Anmeldung"', async () => {
    const { run, sseEvents, helper } = makeCtx();
    const result = await run({ action: 'set_visibility', id: 'n1', shareMode: 'authenticated' });
    expect(result.needsConfirmation).toBe(true);
    expect(helper.updateNotebookCollection).not.toHaveBeenCalled();
    const c = card(sseEvents) as {
      type: string;
      description: string;
      metadata: Array<{ key: string; value: string }>;
    };
    expect(c.type).toBe('set_notebook_visibility');
    expect(c.description).toContain('alle angemeldeten Personen dieser Instanz');
    expect(c.metadata).toContainEqual({
      key: 'Sichtbarkeit',
      value: 'Mit Anmeldung (alle angemeldeten Personen dieser Instanz)',
    });
    expect(c.metadata).toContainEqual({ key: 'Bearbeiten', value: 'nur Eigentümer*in' });
  });

  it('refuses an invalid combination before the card', async () => {
    const { run, sseEvents } = makeCtx();
    const result = await run({ action: 'set_visibility', id: 'n1', isPublic: true });
    expect(String(result.error)).toContain('Quelle der Inhalte');
    expect(sseEvents).toHaveLength(0);
  });

  it('is owner-only', async () => {
    const { run } = makeCtx({ access: EDITOR });
    const result = await run({ action: 'set_visibility', id: 'n1', shareMode: 'groups' });
    expect(String(result.error)).toContain('Eigentümer');
  });
});

describe('share_to_group', () => {
  it('emits the card for a group the person is a member of', async () => {
    const { run, sseEvents } = makeCtx({
      groups: [
        { id: 'g-public', name: 'Fraktion offen', role: '' },
        { id: 'g1', name: 'Fraktion', role: 'member' },
      ],
    });
    const result = await run({ action: 'share_to_group', id: 'n1', groupName: 'Fraktion' });
    expect(result.needsConfirmation).toBe(true);
    const c = card(sseEvents);
    expect(c?.type).toBe('share_notebook');
    expect(c?.metadata).toContainEqual({ key: 'Projekt', value: 'Fraktion' });
  });

  it('never falls back to a public group without membership', async () => {
    const { run, sseEvents } = makeCtx({
      groups: [{ id: 'g-public', name: 'Fraktion', role: '' }],
    });
    const result = await run({ action: 'share_to_group', id: 'n1', groupName: 'Fraktion' });
    expect(String(result.error)).toContain('angehörst');
    expect(sseEvents).toHaveLength(0);
  });
});

describe('delete', () => {
  it('needs a two-step confirm', async () => {
    const { run, helper } = makeCtx();
    const first = await run({ action: 'delete', id: 'n1' });
    expect(first.needsConfirmation).toBe(true);
    expect(helper.trashNotebookCollection).not.toHaveBeenCalled();
    const second = await run({ action: 'delete', id: 'n1', confirm: true });
    expect(second.ok).toBe(true);
    expect(helper.trashNotebookCollection).toHaveBeenCalledWith('n1');
  });

  it('is owner-only', async () => {
    const { run, helper } = makeCtx({ access: EDITOR });
    await run({ action: 'delete', id: 'n1', confirm: true });
    expect(helper.trashNotebookCollection).not.toHaveBeenCalled();
  });
});

/**
 * Gegen die ECHTE Registry: wo `renderAll()` den Text hinschreibt und was
 * `freshSize` sagt, entscheidet in `buildRepairSystem`, ob der Schreiber die
 * Anweisung bekommt, er habe nicht recherchiert (`carriedOnly`).
 */
describe('was der Schreiber im split-Modus wirklich sieht', () => {
  it('puts the notebook details into the citable sources, not into VORGÄNGE', async () => {
    const registry = createSourceRegistry();
    const { run } = makeCtx({ registry });
    await run({ action: 'get', id: 'n1' });
    expect(registry.freshSize).toBe(1);
    const block = registry.renderAll();
    expect(block).toContain('Kreisverband');
    expect(block).not.toContain('VORGÄNGE IN DIESEM TURN');
  });

  it('puts the cited passages of a search into the sources', async () => {
    const registry = createSourceRegistry();
    const { run } = makeCtx({
      registry,
      search: async () => ({
        ok: true,
        notebookName: 'Kreisverband',
        result: {
          success: true,
          answer: 'Antwort [1]',
          citations: [
            { index: '1', document_title: 'Antrag Radweg', cited_text: 'Der Radweg kommt 2027.' },
          ],
          sources: [],
          allSources: [],
          metadata: {} as never,
        },
      }),
    });
    await run({ action: 'search', id: 'n1', query: 'Radweg?' });
    expect(registry.freshSize).toBe(1);
    expect(registry.renderAll()).toContain('Der Radweg kommt 2027.');
  });

  it('keeps a confirmation request in the VORGÄNGE block and out of the sources', async () => {
    const registry = createSourceRegistry();
    const { run } = makeCtx({ registry });
    await run({ action: 'delete', id: 'n1' });
    expect(registry.freshSize).toBe(0);
    expect(registry.renderAll()).toContain('VORGÄNGE IN DIESEM TURN');
  });
});

// Live 12.11.2026: `groups` action=content lieferte ein Projekt-Notebook nur als
// URL, das Modell gab den Slug als id weiter und lief zweimal in „nicht gefunden".
describe('Notebook-Referenz als Slug oder URL', () => {
  const uuid = 'c0ffee00-0000-4000-8000-000000000001';

  it.each([
    'waermeplanung-musterstadt-hintergrund-A4iT3N',
    '/notebooks/waermeplanung-musterstadt-hintergrund-A4iT3N',
  ])('resolves %s to the notebook id', async (ref) => {
    const { run, deps, helper } = makeCtx();
    const out = await run({ action: 'get', id: ref });
    expect(out.error).toBeUndefined();
    expect(helper.getNotebookCollectionBySlugSuffix).toHaveBeenCalledWith('A4iT3N');
    expect(deps.access).toHaveBeenCalledWith(uuid, 'user-1');
  });

  it('searches the resolved notebook, not the slug', async () => {
    const search = vi.fn(async () => ({ ok: false as const, error: 'leer' }));
    const { run } = makeCtx({ search });
    await run({ action: 'search', id: 'hintergrund-A4iT3N', query: 'Klärwerk' });
    expect(search).toHaveBeenCalledWith({
      collectionId: uuid,
      query: 'Klärwerk',
      userId: 'user-1',
    });
  });

  it('passes an unknown slug on unchanged, so the access check answers', async () => {
    const { run, deps } = makeCtx({ access: { exists: false, canRead: false } as never });
    const out = await run({ action: 'get', id: 'unbekannt-Zz9yX1' });
    expect(out.error).toMatch(/nicht gefunden/);
    expect(deps.access).toHaveBeenCalledWith('unbekannt-Zz9yX1', 'user-1');
  });
});
