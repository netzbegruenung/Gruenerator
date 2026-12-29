import { describe, it, expect, vi, beforeEach } from 'vitest';
import { type z } from 'zod';

import { createSourceRegistry } from '../services/agenticLoop/sourceRegistry.js';

import {
  ARTIFACT_READ_CHARS,
  makeBoardsTasksTool,
  makeDocumentsTool,
  makeReadArtifactTool,
  makeFindContentTool,
  makeMediaTool,
  makeSearchThreadsTool,
  type PersonalToolCtx,
} from './personalDataTools.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

const BOARD_ID = 'b1b1b1b1-0000-4000-8000-000000000001';

// --- mocked services (lazy refs so vi.mock hoisting is safe) -----------------
const searchOfficeContent = vi.fn<(...a: unknown[]) => unknown>();
const listUserDocuments = vi.fn<(...a: unknown[]) => unknown>();
const aggregateRecentActivity = vi.fn<(...a: unknown[]) => unknown>();
const listUserBoards = vi.fn<(...a: unknown[]) => unknown>();
const loadBoardState = vi.fn<(...a: unknown[]) => unknown>();
const resolveCardDisplay = vi.fn<(...a: unknown[]) => unknown>();
const updateCard = vi.fn<(...a: unknown[]) => unknown>();
const applyOps = vi.fn<(...a: unknown[]) => unknown>();
const addNotes = vi.fn<(...a: unknown[]) => unknown>();
const findGroups = vi.fn<(...a: unknown[]) => unknown>();
const hasWriteAccess = vi.fn<(...a: unknown[]) => unknown>();
const emitToolConfirmAction = vi.fn<(...a: unknown[]) => unknown>();
const executeAction = vi.fn<(...a: unknown[]) => unknown>();
const dbQuery = vi.fn<(...a: unknown[]) => unknown>();
const getUserProjects = vi.fn<(...a: unknown[]) => unknown>();
const trashProject = vi.fn<(...a: unknown[]) => unknown>();
const searchReels = vi.fn<(...a: unknown[]) => unknown>().mockResolvedValue([]);
const getReelTranscript = vi.fn<(...a: unknown[]) => unknown>().mockResolvedValue(null);
const getUserShares = vi.fn<(...a: unknown[]) => unknown>();
const trashShare = vi.fn<(...a: unknown[]) => unknown>();
const readArtifactContent = vi.fn<(...a: unknown[]) => unknown>();
const recallPastChats = vi.fn<(...a: unknown[]) => unknown>();
const listRecentThreads = vi.fn<(...a: unknown[]) => unknown>();
const getThreadRecallContext = vi.fn<(...a: unknown[]) => unknown>();
const resolveSpaceThreadIds = vi.fn<(...a: unknown[]) => unknown>();
const listAssignableMembers = vi.fn<(...a: unknown[]) => unknown>();
const listActiveProjectMemberIds = vi.fn<(...a: unknown[]) => unknown>();
const recordAssignment = vi.fn<(...a: unknown[]) => unknown>();
const createBoardComment = vi.fn<(...a: unknown[]) => unknown>();
const listBoardComments = vi.fn<(...a: unknown[]) => unknown>();
const checkBoardAccess = vi.fn<(...a: unknown[]) => unknown>();
const renameBoard = vi.fn<(...a: unknown[]) => unknown>();

vi.mock('../../docs/docsSearch.js', async () => ({
  searchOfficeContent: (...a: unknown[]) => searchOfficeContent(...a),
  listUserDocuments: (...a: unknown[]) => listUserDocuments(...a),
  officeUrl: (subtype: string | null, id: string) =>
    subtype === 'boards' ? `/boards/${id}` : `/office/${id}`,
  // Die echte Beschriftung: ein Whiteboard erkennt sie nur am Inhalt.
  officeKindLabel: (await import('../../docs/officeContentFormat.js')).officeKindLabel,
  officeSnippet: (_subtype: string | null, content: string | null) => content ?? '',
}));
vi.mock('../../../services/boards/BoardService.js', () => ({
  FIELD_IDS: { STATUS: 'field-status', ASSIGNEE: 'field-assignee' },
  resolveStatusId: (
    fields: Array<{ typeOptions?: { options?: Array<{ id: string; name: string }> } }>,
    status: string
  ) =>
    fields
      .flatMap((f) => f.typeOptions?.options ?? [])
      .find((o) => o.id === status || o.name.toLowerCase() === status.toLowerCase())?.id ?? null,
  listUserBoards: (...a: unknown[]) => listUserBoards(...a),
  loadBoardState: (...a: unknown[]) => loadBoardState(...a),
  resolveCardDisplay: (...a: unknown[]) => resolveCardDisplay(...a),
  renameBoard: (...a: unknown[]) => renameBoard(...a),
}));
vi.mock('../../../services/boards/boardLiveWrites.js', () => ({
  BoardCardError: class extends Error {
    constructor(readonly refusal: string) {
      super(refusal);
    }
  },
  updateBoardCard: (...a: unknown[]) => updateCard(...a),
  applyBoardLiveOps: (...a: unknown[]) => applyOps(...a),
  addWhiteboardNotes: (...a: unknown[]) => addNotes(...a),
}));
vi.mock('../../../services/boards/cardAssignees.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../services/boards/cardAssignees.js')>();
  return {
    ...real,
    listAssignableMembers: (...a: unknown[]) => listAssignableMembers(...a),
    listActiveProjectMemberIds: (...a: unknown[]) => listActiveProjectMemberIds(...a),
  };
});
vi.mock('../../../services/boards/boardComments.js', () => ({
  createBoardComment: (...a: unknown[]) => createBoardComment(...a),
  listBoardComments: (...a: unknown[]) => listBoardComments(...a),
}));
vi.mock('../../../services/boards/boardAccess.js', () => ({
  checkBoardAccess: (...a: unknown[]) => checkBoardAccess(...a),
}));
vi.mock('../../../services/boards/cardAssignmentNotifications.js', () => ({
  recordAssignment: (...a: unknown[]) => recordAssignment(...a),
}));
vi.mock('../../../services/groups/groupQueries.js', () => ({
  findGroups: (...a: unknown[]) => findGroups(...a),
}));
vi.mock('../../workplace/recentActivityController.js', () => ({
  aggregateRecentActivity: (...a: unknown[]) => aggregateRecentActivity(...a),
}));
vi.mock('../confirmController.js', () => ({
  hasWriteAccess: (...a: unknown[]) => hasWriteAccess(...a),
  executeAction: (...a: unknown[]) => executeAction(...a),
}));
vi.mock('../services/confirmActionService.js', () => ({
  emitToolConfirmAction: (...a: unknown[]) => emitToolConfirmAction(...a),
  newActionId: () => 'action_test',
}));
// `dbQuery` is read per call: some services fetch the instance while this file still loads.
const database = vi.hoisted(() => (dbQuery: () => (...a: unknown[]) => unknown) => ({
  query: (...a: unknown[]) => dbQuery()(...a),
  transaction: (work: (client: unknown) => Promise<unknown>) =>
    work({ query: async (...a: unknown[]) => ({ rows: (await dbQuery()(...a)) ?? [] }) }),
}));
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => database(() => dbQuery),
}));
vi.mock(
  '../../../database/services/PostgresService/PostgresService.js',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getPostgresInstance: () => database(() => dbQuery),
  })
);
vi.mock('../../../services/sharedMediaService.js', () => ({
  getSharedMediaService: () => ({
    getUserShares: (...a: unknown[]) => getUserShares(...a),
    trashShare: (...a: unknown[]) => trashShare(...a),
  }),
}));
vi.mock('../../../services/subtitler/ProjectService.js', () => ({
  getSubtitlerProjectService: () => ({
    ensureInitialized: () => Promise.resolve(),
    getUserProjects: (...a: unknown[]) => getUserProjects(...a),
    trashProject: (...a: unknown[]) => trashProject(...a),
  }),
}));
vi.mock('../../../services/subtitler/reelSearch.js', () => ({
  searchReels: (...a: unknown[]) => searchReels(...a),
  getReelTranscript: (...a: unknown[]) => getReelTranscript(...a),
  reelUrl: (id: string) => `/studio/video?project=${id}`,
}));
vi.mock('../services/artifactReader.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../services/artifactReader.js')>();
  return {
    // Die echte Zuordnung Untertyp → kind: genau sie prüfen die Trefferzeilen.
    subtypeToReadKind: real.subtypeToReadKind,
    ArtifactNotReadableError: real.ArtifactNotReadableError,
    readArtifactContent: (...a: unknown[]) => readArtifactContent(...a),
  };
});
const markIfFromPrivateThreads = vi.fn<(...a: unknown[]) => Promise<void>>(async () => {});
vi.mock('../services/privateTurn.js', () => ({
  markIfFromPrivateThreads: (...a: unknown[]) => markIfFromPrivateThreads(...a),
}));
vi.mock('../services/pastChatRecallService.js', () => ({
  recallPastChats: (...a: unknown[]) => recallPastChats(...a),
  listRecentThreads: (...a: unknown[]) => listRecentThreads(...a),
  getThreadRecallContext: (...a: unknown[]) => getThreadRecallContext(...a),
  resolveSpaceThreadIds: (...a: unknown[]) => resolveSpaceThreadIds(...a),
}));

// --- helpers -----------------------------------------------------------------
type SseEvent = { type: string; payload: unknown };
function fakeSse(sink: SseEvent[]) {
  return { send: (type: string, payload: unknown) => sink.push({ type, payload }) };
}
function ctx(
  userId: string | null,
  sink: SseEvent[] = [],
  registry = createSourceRegistry()
): PersonalToolCtx {
  return {
    state: { agentConfig: userId ? { userId } : {} } as unknown as ChatGraphState,
    sse: fakeSse(sink) as unknown as PersonalToolCtx['sse'],
    threadId: 't1',
    sourceRegistry: registry,
  };
}
/** A ctx whose turn (and the one before) the person wrote — deletes read it. */
function askingCtx(userId: string, ...userTurns: string[]): PersonalToolCtx {
  const c = ctx(userId);
  c.state.messages = userTurns.map((content) => ({
    role: 'user',
    content,
  })) as ChatGraphState['messages'];
  return c;
}
function exec(tool: unknown, input: unknown) {
  return (tool as { execute: (i: unknown, o: { toolCallId: string }) => Promise<unknown> }).execute(
    input,
    { toolCallId: 'c1' }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks keeps implementations, so the reel mocks have to be put back
  // to "no reels" or a search test leaks its hits into every later assertion.
  searchReels.mockResolvedValue([]);
  getReelTranscript.mockResolvedValue(null);
});

// --- find_content ------------------------------------------------------------
describe('find_content', () => {
  it('no session → error', async () => {
    const out = (await exec(makeFindContentTool(ctx(null)), { action: 'recent', limit: 5 })) as {
      error?: string;
    };
    expect(out.error).toBeTruthy();
  });

  it('search requires a query', async () => {
    const out = (await exec(makeFindContentTool(ctx('u1')), { action: 'search', limit: 5 })) as {
      error?: string;
    };
    expect(out.error).toMatch(/Suchbegriff/);
    expect(searchOfficeContent).not.toHaveBeenCalled();
  });

  // #3932: die Suche ohne Begriff scheitert am Schema — vor `execute`, also
  // bevor eine Karte entsteht.
  it('schema rejects search without a query, accepts recent without one', () => {
    const schema = makeFindContentTool(ctx('u1')).inputSchema as unknown as z.ZodTypeAny;
    const missing = schema.safeParse({ action: 'search', query: '  ' });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.path).toEqual(['query']);
    expect(schema.safeParse({ action: 'search', query: 'Solar' }).success).toBe(true);
    expect(schema.safeParse({ action: 'recent' }).success).toBe(true);
  });

  it('search maps hits to clickable rows scoped to the user', async () => {
    searchOfficeContent.mockResolvedValue([
      { id: 'd1', title: 'Klimaplan', document_subtype: 'docs', content: 'Auszug' },
    ]);
    const out = (await exec(makeFindContentTool(ctx('u1')), {
      action: 'search',
      query: 'klima',
      limit: 5,
    })) as { results: Array<{ title: string; url: string }>; resultCount: number };
    expect(searchOfficeContent).toHaveBeenCalledWith('u1', 'klima', {
      limit: 5,
      groupId: null,
      // Präsentationen aus dem Chat sind Canvas-Zeilen; ohne den Subtyp fand
      // die Suche sie nicht, während "recent" sie zeigte.
      subtypes: expect.arrayContaining(['docs', 'sheets', 'presentations', 'boards', 'canvas']),
    });
    expect(out.resultCount).toBe(1);
    expect(out.results[0]).toMatchObject({ title: 'Klimaplan', url: '/office/d1' });
  });

  it('im Projekt-Chat sucht search nur im Projekt und ohne Reels, scope=all überall', async () => {
    searchOfficeContent.mockResolvedValue([]);
    const c = ctx('u1');
    (c.state as unknown as { project: unknown }).project = { id: 'g1', documentIds: [] };
    const out = (await exec(makeFindContentTool(c), {
      action: 'search',
      query: 'klima',
      limit: 5,
    })) as { hinweis?: string };
    expect(searchOfficeContent).toHaveBeenLastCalledWith('u1', 'klima', {
      limit: 5,
      groupId: 'g1',
      subtypes: expect.arrayContaining(['canvas']),
    });
    expect(searchReels).not.toHaveBeenCalled();
    expect(out.hinweis).toMatch(/scope="all"/);

    await exec(makeFindContentTool(c), {
      action: 'search',
      query: 'klima',
      scope: 'all',
      limit: 5,
    });
    expect(searchOfficeContent).toHaveBeenLastCalledWith('u1', 'klima', {
      limit: 5,
      groupId: null,
      subtypes: expect.arrayContaining(['canvas']),
    });
    expect(searchReels).toHaveBeenCalled();
  });

  it('search rows carry the id and the read_artifact kind, not only a label in the url', async () => {
    searchOfficeContent.mockResolvedValue([
      { id: 'p1', title: 'Wahlkampf-Folien', document_subtype: 'presentations', content: '' },
      { id: 's1', title: 'Budget', document_subtype: 'tabelle', content: '' },
    ]);
    const out = (await exec(makeFindContentTool(ctx('u1')), {
      action: 'search',
      query: 'wahlkampf',
      limit: 5,
    })) as { results: Array<{ id?: string; kind?: string }> };
    expect(out.results[0]).toMatchObject({ id: 'p1', kind: 'presentation' });
    // „tabelle" ist ein Fließtext-Dokument, keine Tabelle: `loadSheetState` liest nur `sheets`.
    expect(out.results[1]).toMatchObject({ id: 's1', kind: 'doc' });
  });

  // #5140: zehn gleichnamige Kopien, im Text „24. Mai" — ohne Datum am Treffer
  // nannte das Modell das Textdatum als Dokumentdatum.
  it('search rows carry the date of the last change, not a date from the text', async () => {
    searchOfficeContent.mockResolvedValue([
      {
        id: 'd1',
        title: 'Lindenstraße',
        document_subtype: 'docs',
        updated_at: new Date('2026-10-29T12:00:00Z'),
        content: 'Antrag vom 24. Mai 2024',
      },
      {
        id: 'd2',
        title: 'Lindenstraße',
        document_subtype: 'docs',
        updated_at: '2026-10-28T12:00:00Z',
        content: 'Antrag vom 24. Mai 2024',
      },
      { id: 'd3', title: 'Ohne Datum', document_subtype: 'docs', updated_at: null, content: '' },
    ]);
    const out = (await exec(makeFindContentTool(ctx('u1')), {
      action: 'search',
      query: 'lindenstraße',
      limit: 5,
    })) as { results: Array<{ id?: string; geaendert?: string }> };
    expect(out.results.map((r) => r.geaendert)).toEqual(['29.10.2026', '28.10.2026', undefined]);
    expect(out.results[2]).not.toHaveProperty('geaendert');
  });

  it('recent rows carry the activity date', async () => {
    aggregateRecentActivity.mockResolvedValue([
      {
        id: BOARD_ID,
        title: 'Board X',
        href: '/boards/b1',
        type: 'board',
        content: null,
        date: '2026-10-27T12:00:00Z',
      },
    ]);
    const out = (await exec(makeFindContentTool(ctx('u1')), { action: 'recent', limit: 5 })) as {
      results: Array<{ geaendert?: string }>;
    };
    expect(out.results[0].geaendert).toBe('27.10.2026');
  });

  it('search also surfaces matching reels alongside office content', async () => {
    searchOfficeContent.mockResolvedValue([
      { id: 'd1', title: 'Klimaplan', document_subtype: 'docs', content: 'Auszug' },
    ]);
    searchReels.mockResolvedValue([
      {
        id: 'p9',
        title: 'Klima-Reel',
        snippet: '[00:00.0–00:02.5] Klimageld jetzt.',
        matchedTranscript: true,
        url: '/studio/video?project=p9',
        status: 'exported',
        hasThumbnail: true,
        lastEditedAt: '2026-04-01T10:00:00Z',
      },
    ]);
    const out = (await exec(makeFindContentTool(ctx('u1')), {
      action: 'search',
      query: 'klima',
      limit: 5,
    })) as { results: Array<{ title: string; url: string; type?: string }>; resultCount: number };

    expect(searchReels).toHaveBeenCalledWith('u1', 'klima', 5);
    expect(out.resultCount).toBe(2);
    expect(out.results.map((r) => r.type)).toContain('Reel');
    expect(out.results.find((r) => r.type === 'Reel')?.url).toBe('/studio/video?project=p9');
  });

  it('recent maps the activity feed', async () => {
    aggregateRecentActivity.mockResolvedValue([
      { title: 'Board X', href: '/boards/b1', type: 'board', content: null },
    ]);
    const out = (await exec(makeFindContentTool(ctx('u1')), { action: 'recent', limit: 5 })) as {
      results: Array<{ url: string }>;
    };
    expect(out.results[0].url).toBe('/boards/b1');
  });

  // The live bug: split-mode synth reads ONLY the source registry, so a tool that
  // just returns `{ results }` was invisible → "keine Dokumente liegen mir vor".
  it('registers results into the source registry so the split-mode synth can ground', async () => {
    searchOfficeContent.mockResolvedValue([
      { id: 'd1', title: 'Klimaplan', document_subtype: 'docs', content: 'Auszug' },
    ]);
    const registry = createSourceRegistry();
    await exec(makeFindContentTool(ctx('u1', [], registry)), {
      action: 'search',
      query: 'klima',
      limit: 5,
    });
    expect(registry.size).toBe(1);
    expect(registry.renderAll()).toContain('Klimaplan');
  });

  // #3345: the coverage sentence advertised Notebooks while both paths are
  // Postgres-only (office documents + reels / the activity feed). "such in
  // meinen Notebooks nach X" therefore landed here and got a confidently empty
  // answer. The split is on "NUTZE WENN", this description's own divider between
  // what the tool COVERS and where to go instead — so the redirect may keep
  // naming notebooks while the promise above it may not.
  it('does not claim to cover notebooks, and redirects to the notebooks tool', () => {
    const raw = makeFindContentTool(ctx('u1')).description;
    const description = typeof raw === 'string' ? raw : '';
    const [coverage, guidance] = description.split('NUTZE WENN');
    expect(guidance, 'description lost its "NUTZE WENN" marker').toBeTruthy();
    expect(
      coverage,
      'find_content reaches no notebook: searchOfficeContent reads collaborative_documents ' +
        'and aggregateRecentActivity has no notebook fetcher. Wire one in or leave the claim out.'
    ).not.toMatch(/notizb|notebook/i);
    expect(guidance, 'the redirect to the notebooks tool went missing').toContain("'notebooks'");
  });
});

// --- documents ---------------------------------------------------------------
describe('documents', () => {
  // Fehleingabe-Matrix, documents: „nicht gefunden" nur, wo die Liste vollständig war.
  it('list rows carry the date of the last change (#5140)', async () => {
    listUserDocuments.mockResolvedValue([
      { id: 'd1', title: 'Alt', document_subtype: 'docs', updated_at: '2026-10-29T12:00:00Z' },
    ]);
    const out = (await exec(makeDocumentsTool(ctx('u1')), {
      action: 'list',
      permission: 'viewer',
      confirm: false,
      limit: 15,
    })) as { results: Array<{ geaendert?: string }> };
    expect(out.results[0].geaendert).toBe('29.10.2026');
  });

  it.each([
    ['kurze Liste (vollständig)', 3, /gibt es unter deinen Dokumenten nicht/],
    ['volles 200er-Fenster', 200, /nicht unter deinen neuesten 200.*ältere wurden nicht geprüft/],
  ])('get mit unbekannter id, %s', async (_n, count, ursache) => {
    listUserDocuments.mockResolvedValue(
      Array.from({ length: count }, (_, i) => ({
        id: `d${i}`,
        title: `T${i}`,
        document_subtype: 'docs',
      }))
    );
    const out = (await exec(makeDocumentsTool(ctx('u1')), {
      action: 'get',
      id: 'unbekannt',
      permission: 'viewer',
      confirm: false,
      limit: 15,
    })) as { error?: string; fehlerArt?: string; naechsterSchritt?: string };
    expect(out.fehlerArt).toBe('nicht_gefunden');
    expect(out.error).toMatch(ursache);
    expect(out.naechsterSchritt).toMatch(/documents list.*find_content/);
  });

  it('rename is refused without write access', async () => {
    listUserDocuments.mockResolvedValue([{ id: 'd1', title: 'Alt', document_subtype: 'docs' }]);
    hasWriteAccess.mockResolvedValue(false);
    const out = (await exec(makeDocumentsTool(ctx('u1')), {
      action: 'rename',
      id: 'd1',
      title: 'Neu',
      permission: 'viewer',
      confirm: false,
      limit: 15,
    })) as { error?: string };
    expect(out.error).toMatch(/Berechtigung/);
    expect(dbQuery).not.toHaveBeenCalled();
  });

  it('rename with access updates the title', async () => {
    listUserDocuments.mockResolvedValue([{ id: 'd1', title: 'Alt', document_subtype: 'docs' }]);
    hasWriteAccess.mockResolvedValue(true);
    dbQuery.mockResolvedValue([]);
    const out = (await exec(makeDocumentsTool(ctx('u1')), {
      action: 'rename',
      id: 'd1',
      title: 'Neu',
      permission: 'viewer',
      confirm: false,
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(dbQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE collaborative_documents'),
      ['Neu', 'd1']
    );
  });

  it('delete without confirm asks for confirmation and does NOT delete', async () => {
    listUserDocuments.mockResolvedValue([{ id: 'd1', title: 'Alt', document_subtype: 'docs' }]);
    const out = (await exec(makeDocumentsTool(askingCtx('u1', 'Lösch das Dokument Alt')), {
      action: 'delete',
      id: 'd1',
      permission: 'viewer',
      confirm: false,
      limit: 15,
    })) as { needsConfirmation?: boolean };
    expect(out.needsConfirmation).toBe(true);
    expect(dbQuery).not.toHaveBeenCalled();
  });

  it('delete with confirm soft-deletes only for the owner', async () => {
    listUserDocuments.mockResolvedValue([{ id: 'd1', title: 'Alt', document_subtype: 'docs' }]);
    dbQuery.mockResolvedValueOnce([{ created_by: 'u1' }]).mockResolvedValueOnce([]);
    const out = (await exec(makeDocumentsTool(askingCtx('u1', 'Lösch das Dokument Alt', 'ja')), {
      action: 'delete',
      id: 'd1',
      permission: 'viewer',
      confirm: true,
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(dbQuery).toHaveBeenLastCalledWith(expect.stringContaining('is_deleted = true'), ['d1']);
  });

  it('delete of a blog article’s document passes the refusal on', async () => {
    listUserDocuments.mockResolvedValue([{ id: 'd1', title: 'Alt', document_subtype: 'blank' }]);
    dbQuery
      .mockResolvedValueOnce([{ created_by: 'u1' }])
      .mockResolvedValueOnce([{ site_title: 'Anna', subdomain: 'anna', site_trashed: false }]);
    const out = (await exec(makeDocumentsTool(askingCtx('u1', 'Lösch das Dokument Alt', 'ja')), {
      action: 'delete',
      id: 'd1',
      permission: 'viewer',
      confirm: true,
      limit: 15,
    })) as { error?: string };
    expect(out.error).toBe('Dieses Dokument ist ein Artikel auf Anna. Lösche zuerst den Artikel.');
    expect(dbQuery).not.toHaveBeenCalledWith(
      expect.stringContaining('is_deleted = true'),
      expect.anything()
    );
  });

  it('share_to_group only resolves to a group the user is a MEMBER of', async () => {
    listUserDocuments.mockResolvedValue([{ id: 'd1', title: 'Doc', document_subtype: 'docs' }]);
    // findGroups returns a public non-member group (role '') → must be rejected.
    findGroups.mockResolvedValue([{ id: 'g9', name: 'Öffentlich', slug_suffix: null, role: '' }]);
    const out = (await exec(makeDocumentsTool(ctx('u1')), {
      action: 'share_to_group',
      id: 'd1',
      groupName: 'Öffentlich',
      permission: 'viewer',
      confirm: false,
      limit: 15,
    })) as { error?: string };
    expect(out.error).toMatch(/angehörst/);
    expect(emitToolConfirmAction).not.toHaveBeenCalled();
  });

  it('share_to_group emits a share_doc confirm for a member group', async () => {
    listUserDocuments.mockResolvedValue([{ id: 'd1', title: 'Doc', document_subtype: 'docs' }]);
    findGroups.mockResolvedValue([
      { id: 'g1', name: 'Klima', slug_suffix: 'ab12', role: 'member' },
    ]);
    const out = (await exec(makeDocumentsTool(ctx('u1')), {
      action: 'share_to_group',
      id: 'd1',
      groupName: 'Klima',
      permission: 'editor',
      confirm: false,
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    const [, action] = emitToolConfirmAction.mock.calls[0] as [
      unknown,
      { type: string; payload: unknown },
    ];
    expect(action.type).toBe('share_doc');
    expect(action.payload).toMatchObject({
      docId: 'd1',
      groupId: 'g1',
      permissionLevel: 'editor',
    });
  });

  // Compound "erstelle ein Dokument … und teile es mit meiner Gruppe": share_to_group
  // with no id targets the doc just created this turn (state.createdDocument), even
  // before it surfaces in listUserDocuments.
  it('share_to_group falls back to the just-created document when no id is given', async () => {
    listUserDocuments.mockResolvedValue([]);
    findGroups.mockResolvedValue([
      { id: 'g1', name: 'Klima', slug_suffix: 'ab12', role: 'member' },
    ]);
    const c = ctx('u1');
    (c.state as unknown as { createdDocument: unknown }).createdDocument = {
      documentId: 'new1',
      title: 'Klimaplan',
      subtype: 'docs',
      url: '/office/new1',
    };
    const out = (await exec(makeDocumentsTool(c), {
      action: 'share_to_group',
      groupName: 'Klima',
      permission: 'viewer',
      confirm: false,
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    const [, action] = emitToolConfirmAction.mock.calls[0] as [
      unknown,
      { type: string; payload: unknown },
    ];
    expect(action.type).toBe('share_doc');
    expect(action.payload).toMatchObject({ docId: 'new1', docTitle: 'Klimaplan', groupId: 'g1' });
  });
});

// --- boards_tasks ------------------------------------------------------------
describe('boards_tasks', () => {
  const board = {
    id: BOARD_ID,
    title: 'Kampagne',
    boardType: 'kanban',
    fields: [
      {
        id: 'field-status',
        typeOptions: {
          options: [
            { id: 's-open', name: 'Offen' },
            { id: 's-done', name: 'Erledigt', isDone: true },
          ],
        },
      },
    ],
    rows: [
      {
        id: 'r1',
        cells: {
          'field-status': 's-open',
          'field-assignee': JSON.stringify([{ id: 'u1', name: 'Mia', avatarRobotId: 1 }]),
        },
        snap: {
          cardTitle: 'Plakate',
          statusLabel: 'Offen',
          dueDate: '2026-08-01',
          assigneeNames: ['Mia'],
        },
      },
      {
        id: 'r2',
        cells: {},
        snap: { cardTitle: 'Idee', statusLabel: 'Ideen', dueDate: null, assigneeNames: [] },
      },
      {
        id: 'r3',
        cells: {
          'field-status': 's-done',
          'field-assignee': JSON.stringify([{ id: 'u1', name: 'Mia', avatarRobotId: 1 }]),
        },
        snap: {
          cardTitle: 'Erledigt schon',
          statusLabel: 'Erledigt',
          dueDate: '2026-07-01',
          assigneeNames: ['Mia'],
        },
      },
      {
        id: 'r4',
        cells: {
          'field-status': 's-open',
          'field-assignee': JSON.stringify([{ id: 'u2', name: 'Tom', avatarRobotId: 1 }]),
        },
        snap: {
          cardTitle: 'Tom macht',
          statusLabel: 'Offen',
          dueDate: null,
          assigneeNames: ['Tom'],
        },
      },
    ],
  };
  beforeEach(() => {
    resolveCardDisplay.mockImplementation((_f, row) => (row as { snap: unknown }).snap);
  });

  it('get_cards resolves from loaded state without per-card reloads', async () => {
    loadBoardState.mockResolvedValue(board);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'get_cards',
      boardId: BOARD_ID,
      limit: 15,
    })) as { cards: Array<{ title: string }> };
    expect(out.cards).toHaveLength(4);
    expect(out.cards[0].title).toBe('Plakate');
    // resolved from state, never via a per-card getCardSnapshot reload:
    expect(resolveCardDisplay).toHaveBeenCalledTimes(4);
  });

  it('get_cards: cardCount ist die Gesamtzahl, nicht die gezeigten 50', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({
      id: `r${i}`,
      cells: {},
      snap: { cardTitle: `K${i}`, statusLabel: 'Offen', dueDate: null, assigneeNames: [] },
    }));
    loadBoardState.mockResolvedValue({ ...board, rows });
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'get_cards',
      boardId: BOARD_ID,
      limit: 15,
    })) as { cardCount: number; shownCount: number; cards: unknown[]; hinweis?: string };
    expect(out.cardCount).toBe(120);
    expect(out.shownCount).toBe(50);
    expect(out.cards).toHaveLength(50);
    expect(out.hinweis).toMatch(/50 von 120/);
  });

  it('get_cards on a whiteboard returns its texts instead of an empty card list', async () => {
    loadBoardState.mockResolvedValue({
      id: BOARD_ID,
      title: 'Ideen',
      boardType: 'whiteboard',
      fields: [],
      rows: [],
      views: [],
      whiteboardTexts: ['Plakate drucken', 'Infostand Samstag'],
    });
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'get_cards',
      boardId: BOARD_ID,
      limit: 15,
    })) as { board: { boardType?: string }; texts?: string[]; cards?: unknown; hinweis?: string };
    expect(out.board.boardType).toBe('whiteboard');
    expect(out.texts).toEqual(['Plakate drucken', 'Infostand Samstag']);
    expect(out.cards).toBeUndefined();
    expect(out.hinweis).toMatch(/Whiteboard/);
  });

  it('list_boards labels a whiteboard as Whiteboard', async () => {
    listUserBoards.mockResolvedValue([
      { id: BOARD_ID, title: 'Ideen', content: '{"board_type":"whiteboard"}', updated_at: null },
    ]);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'list_boards',
      limit: 15,
    })) as { results: Array<{ type: string }> };
    expect(out.results[0].type).toBe('Whiteboard');
  });

  it('list_boards rows carry the date of the last change (#5140)', async () => {
    listUserBoards.mockResolvedValue([
      { id: BOARD_ID, title: 'Kampagne', content: null, updated_at: '2026-10-29T12:00:00Z' },
    ]);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'list_boards',
      limit: 15,
    })) as { results: Array<{ geaendert?: string }> };
    expect(out.results[0].geaendert).toBe('29.10.2026');
  });

  it('my_tasks zeigt standardmäßig nur offene Karten, die der Person zugewiesen sind', async () => {
    listUserBoards.mockResolvedValue([{ id: BOARD_ID, title: 'Kampagne', content: null }]);
    loadBoardState.mockResolvedValue(board);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'my_tasks',
      mine: true,
      includeDone: false,
      limit: 15,
    })) as { tasks: Array<{ title: string }> };
    expect(out.tasks.map((t) => t.title)).toEqual(['Plakate']);
  });

  it('my_tasks mine=false liest breit (Datum oder Zuständige), includeDone zeigt Erledigtes', async () => {
    listUserBoards.mockResolvedValue([{ id: BOARD_ID, title: 'Kampagne', content: null }]);
    loadBoardState.mockResolvedValue(board);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'my_tasks',
      mine: false,
      includeDone: true,
      limit: 15,
    })) as { tasks: Array<{ title: string; done: boolean }> };
    expect(out.tasks.map((t) => [t.title, t.done])).toEqual([
      ['Plakate', false],
      ['Erledigt schon', true],
      ['Tom macht', false],
    ]);
  });

  it('im Projekt-Chat suchen list_boards und my_tasks nur im Projekt, scope=all überall', async () => {
    listUserBoards.mockResolvedValue([]);
    const c = ctx('u1');
    (c.state as unknown as { project: unknown }).project = { id: 'g1', documentIds: [] };
    const listed = (await exec(makeBoardsTasksTool(c), { action: 'list_boards', limit: 15 })) as {
      note?: string;
    };
    expect(listUserBoards).toHaveBeenLastCalledWith('u1', 15, 'g1');
    expect(listed.note).toMatch(/scope="all"/);
    await exec(makeBoardsTasksTool(c), { action: 'my_tasks', mine: true, limit: 15 });
    expect(listUserBoards).toHaveBeenLastCalledWith('u1', 12, 'g1');
    await exec(makeBoardsTasksTool(c), { action: 'list_boards', scope: 'all', limit: 15 });
    expect(listUserBoards).toHaveBeenLastCalledWith('u1', 15, null);
    await exec(makeBoardsTasksTool(ctx('u1')), { action: 'list_boards', limit: 15 });
    expect(listUserBoards).toHaveBeenLastCalledWith('u1', 15, null);
  });

  it('add_card headless ohne Opt-in: saubere Verweigerung, keine Karte, kein Confirm', async () => {
    loadBoardState.mockResolvedValue(board);
    const c = ctx('u1');
    c.threadId = null;
    const out = (await exec(makeBoardsTasksTool(c), {
      action: 'add_card',
      boardId: BOARD_ID,
      title: 'Flyer verteilen',
    })) as { error?: string };
    expect(out.error).toBe('Hinzufügen ist in diesem Kontext nicht möglich.');
    expect(emitToolConfirmAction).not.toHaveBeenCalled();
    expect(executeAction).not.toHaveBeenCalled();
  });

  it('add_card headless mit allowWrites: schreibt direkt über executeAction, keine Confirm-Karte', async () => {
    loadBoardState.mockResolvedValue(board);
    executeAction.mockResolvedValue({
      message: 'Board wurde aktualisiert (1 Änderung).',
      url: '/boards/b1',
    });
    const registry = createSourceRegistry();
    const c = ctx('u1', [], registry);
    c.threadId = null;
    c.state.headlessAllowWrites = true;
    const out = (await exec(makeBoardsTasksTool(c), {
      action: 'add_card',
      boardId: BOARD_ID,
      title: 'Flyer verteilen',
    })) as { ok?: boolean; note?: string };
    expect(out.ok).toBe(true);
    expect(out.note).toBe('Board wurde aktualisiert (1 Änderung).');
    expect(executeAction).toHaveBeenCalledOnce();
    const action = executeAction.mock.calls[0]![0] as { type: string };
    expect(action.type).toBe('modify_board');
    expect(emitToolConfirmAction).not.toHaveBeenCalled();
    // Erfolgs-Notiz landet im Registry (single card → feste Erfolgsformulierung)
    expect(registry.renderAll()).toContain('wurde zu');
  });

  it('add_card headless mit allowWrites: Refusal aus dem Executor wird als error durchgereicht', async () => {
    loadBoardState.mockResolvedValue(board);
    const refusal = new Error('Du kannst in diesem Projekt nichts anlegen.');
    refusal.name = 'ConfirmActionRefusal';
    executeAction.mockRejectedValue(refusal);
    const registry = createSourceRegistry();
    const c = ctx('u1', [], registry);
    c.threadId = null;
    c.state.headlessAllowWrites = true;
    const out = (await exec(makeBoardsTasksTool(c), {
      action: 'add_card',
      boardId: BOARD_ID,
      title: 'Flyer verteilen',
    })) as { error?: string };
    expect(out.error).toBe('Du kannst in diesem Projekt nichts anlegen.');
    expect(emitToolConfirmAction).not.toHaveBeenCalled();
    // Fehlgeschlagener Direct Write darf keine Erfolgs-Notiz grounden
    expect(registry.renderAll()).not.toContain('wurde zu');
  });

  it('add_card emits a modify_board confirm (does not write directly)', async () => {
    loadBoardState.mockResolvedValue(board);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'add_card',
      boardId: BOARD_ID,
      title: 'Flyer verteilen',
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    const [, action] = emitToolConfirmAction.mock.calls[0] as [
      unknown,
      { type: string; payload: { rows: unknown[] } },
    ];
    expect(action.type).toBe('modify_board');
    expect(action.payload.rows).toHaveLength(1);
    // Die Id steht schon im Vorschlag: ein wiederholtes Bestätigen schreibt die Karte nicht doppelt.
    expect((action.payload.rows[0] as { id?: string }).id).toMatch(/^row-/);
    expect(updateCard).not.toHaveBeenCalled();
  });

  it('add_card legt die Spalten-Id in den Vorschlag und lehnt eine unbekannte Spalte ab', async () => {
    loadBoardState.mockResolvedValue(board);
    await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'add_card',
      boardId: BOARD_ID,
      title: 'Flyer',
      status: 'offen',
      limit: 15,
    });
    const [, action] = emitToolConfirmAction.mock.calls[0] as [
      unknown,
      { payload: { rows: Array<{ status?: string }> } },
    ];
    expect(action.payload.rows[0].status).toBe('s-open');

    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'add_card',
      boardId: BOARD_ID,
      title: 'Flyer',
      status: 'Später',
      limit: 15,
    })) as { error?: string; spalten?: string[] };
    expect(out.error).toMatch(/Später/);
    expect(out.spalten).toEqual(['Offen', 'Erledigt']);
    expect(emitToolConfirmAction).toHaveBeenCalledTimes(1);
  });

  it('move_card is refused without write access', async () => {
    hasWriteAccess.mockResolvedValue(false);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'move_card',
      boardId: BOARD_ID,
      cardId: 'r1',
      status: 'Erledigt',
      limit: 15,
    })) as { error?: string };
    expect(out.error).toMatch(/Berechtigung/);
    expect(updateCard).not.toHaveBeenCalled();
  });

  it('move_card with access calls updateCard with the target status', async () => {
    hasWriteAccess.mockResolvedValue(true);
    updateCard.mockResolvedValue({ ok: true, cardId: 'r1', applied: ['Status'] });
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'move_card',
      boardId: BOARD_ID,
      cardId: 'r1',
      status: 'Erledigt',
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(updateCard).toHaveBeenCalledWith(BOARD_ID, 'r1', { status: 'Erledigt' });
  });

  it('add_column writes through applyBoardLiveOps after the access check', async () => {
    hasWriteAccess.mockResolvedValue(true);
    applyOps.mockResolvedValue([{ op: 'add_column', note: 'Spalte „In Prüfung" angelegt.' }]);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'add_column',
      boardId: BOARD_ID,
      columns: ['In Prüfung'],
      limit: 15,
    })) as { ok?: boolean; note?: string };
    expect(out).toMatchObject({ ok: true, note: 'Spalte „In Prüfung" angelegt.' });
    expect(applyOps).toHaveBeenCalledWith(
      BOARD_ID,
      [{ op: 'add_column', name: 'In Prüfung' }],
      'u1'
    );
  });

  it('set_done_column without column clears nothing (#6680)', async () => {
    hasWriteAccess.mockResolvedValue(true);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'set_done_column',
      boardId: BOARD_ID,
      limit: 15,
    })) as { error?: string };
    expect(out.error).toContain('keine');
    expect(applyOps).not.toHaveBeenCalled();
  });

  it('set_done_column with "keine" clears the done column on purpose', async () => {
    hasWriteAccess.mockResolvedValue(true);
    applyOps.mockResolvedValue([{ op: 'set_done_column', note: 'Keine Erledigt-Spalte mehr.' }]);
    await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'set_done_column',
      boardId: BOARD_ID,
      column: 'Keine',
      limit: 15,
    });
    expect(applyOps).toHaveBeenCalledWith(
      BOARD_ID,
      [{ op: 'set_done_column', column: null }],
      'u1'
    );
  });

  describe('board itself', () => {
    it('rename_board needs edit access', async () => {
      renameBoard.mockResolvedValue('forbidden');
      const refused = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'rename_board',
        boardId: BOARD_ID,
        title: 'Wahlkampf',
        limit: 15,
      })) as { error?: string };
      expect(refused.error).toContain('Berechtigung');
      renameBoard.mockResolvedValue('ok');
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'rename_board',
        boardId: BOARD_ID,
        title: '  Wahlkampf ',
        limit: 15,
      })) as { ok?: boolean; note?: string };
      expect(out).toMatchObject({ ok: true, note: 'Board in „Wahlkampf" umbenannt.' });
      expect(renameBoard).toHaveBeenLastCalledWith(BOARD_ID, 'u1', 'Wahlkampf');
    });

    it('share_board emits a share_doc confirm', async () => {
      checkBoardAccess.mockResolvedValue({
        hasAccess: true,
        boardTitle: 'Kampagne',
        createdBy: 'u1',
      });
      findGroups.mockResolvedValue([
        { id: 'g1', name: 'Klima', slug_suffix: 'ab12', role: 'member' },
      ]);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'share_board',
        boardId: BOARD_ID,
        groupName: 'Klima',
        permission: 'editor',
        limit: 15,
      })) as { ok?: boolean };
      expect(out.ok).toBe(true);
      const [, action, facts] = emitToolConfirmAction.mock.calls[0] as [
        unknown,
        { type: string; title: string; payload: unknown },
        Array<{ key: string; value: string }>,
      ];
      expect(action.type).toBe('share_doc');
      expect(action.title).toBe('Board teilen');
      expect(action.payload).toMatchObject({
        docId: BOARD_ID,
        docTitle: 'Kampagne',
        groupId: 'g1',
        permissionLevel: 'editor',
      });
      expect(facts[0]).toEqual({ key: 'Board', value: 'Kampagne' });
    });

    it('share_board by a non-owner is refused before any card', async () => {
      checkBoardAccess.mockResolvedValue({
        hasAccess: true,
        boardTitle: 'Kampagne',
        createdBy: 'u2',
      });
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'share_board',
        boardId: BOARD_ID,
        groupName: 'Klima',
        limit: 15,
      })) as { error?: string };
      expect(out.error).toContain('erstellende Person');
      expect(emitToolConfirmAction).not.toHaveBeenCalled();
    });

    it('delete_board asks first', async () => {
      checkBoardAccess.mockResolvedValue({
        hasAccess: true,
        boardTitle: 'Kampagne',
        createdBy: 'u1',
      });
      const out = (await exec(makeBoardsTasksTool(askingCtx('u1', 'lösch das Board Kampagne')), {
        action: 'delete_board',
        boardId: BOARD_ID,
        limit: 15,
      })) as { needsConfirmation?: boolean; note?: string };
      expect(out.needsConfirmation).toBe(true);
      expect(out.note).toContain('„Kampagne"');
      expect(dbQuery).not.toHaveBeenCalled();
    });

    it('delete_board after confirm trashes', async () => {
      checkBoardAccess.mockResolvedValue({
        hasAccess: true,
        boardTitle: 'Kampagne',
        createdBy: 'u1',
      });
      dbQuery.mockResolvedValueOnce([{ created_by: 'u1' }]).mockResolvedValueOnce([]);
      const out = (await exec(
        makeBoardsTasksTool(askingCtx('u1', 'lösch das Board Kampagne', 'ja')),
        { action: 'delete_board', boardId: BOARD_ID, confirm: true, limit: 15 }
      )) as { ok?: boolean; note?: string };
      expect(out.ok).toBe(true);
      expect(out.note).toContain('30 Tage im Papierkorb');
      expect(dbQuery).toHaveBeenCalledWith(expect.stringContaining('document_subtype = ANY'), [
        BOARD_ID,
        ['boards'],
      ]);
      expect(dbQuery).toHaveBeenLastCalledWith(expect.stringContaining('is_deleted = true'), [
        BOARD_ID,
      ]);
    });

    it('delete_board by a non-owner is refused', async () => {
      checkBoardAccess.mockResolvedValue({
        hasAccess: true,
        boardTitle: 'Kampagne',
        createdBy: 'u2',
      });
      const out = (await exec(
        makeBoardsTasksTool(askingCtx('u1', 'lösch das Board Kampagne', 'ja')),
        { action: 'delete_board', boardId: BOARD_ID, confirm: true, limit: 15 }
      )) as { error?: string; needsConfirmation?: boolean };
      expect(out.error).toContain('Eigentümer');
      expect(out.needsConfirmation).toBeUndefined();
      expect(dbQuery).not.toHaveBeenCalled();
    });
  });

  describe('fields and views', () => {
    it('add_field passes type and options straight through', async () => {
      hasWriteAccess.mockResolvedValue(true);
      applyOps.mockResolvedValue([
        { op: 'add_field', note: 'Feld „Priorität" angelegt.', id: 'f1' },
      ]);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_field',
        boardId: BOARD_ID,
        name: 'Priorität',
        fieldType: 'singleSelect',
        options: ['Hoch', 'Niedrig'],
        limit: 15,
      })) as { ok?: boolean; id?: string };
      expect(out).toMatchObject({ ok: true, id: 'f1' });
      expect(applyOps).toHaveBeenCalledWith(
        BOARD_ID,
        [
          {
            op: 'add_field',
            name: 'Priorität',
            fieldType: 'singleSelect',
            options: ['Hoch', 'Niedrig'],
          },
        ],
        'u1'
      );
    });

    it('add_field needs name and fieldType', async () => {
      hasWriteAccess.mockResolvedValue(true);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_field',
        boardId: BOARD_ID,
        name: 'Budget',
        limit: 15,
      })) as { error?: string };
      expect(out.error).toContain('fieldType');
      expect(applyOps).not.toHaveBeenCalled();
    });

    it('add_view without a name keeps the default name', async () => {
      hasWriteAccess.mockResolvedValue(true);
      applyOps.mockResolvedValue([
        { op: 'add_view', note: 'Ansicht „Kalender" angelegt.', id: 'v1' },
      ]);
      await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_view',
        boardId: BOARD_ID,
        layout: 'calendar',
        limit: 15,
      });
      expect(applyOps).toHaveBeenCalledWith(
        BOARD_ID,
        [{ op: 'add_view', layout: 'calendar' }],
        'u1'
      );
    });

    it('add_view without write access writes nothing', async () => {
      hasWriteAccess.mockResolvedValue(false);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_view',
        boardId: BOARD_ID,
        layout: 'table',
        limit: 15,
      })) as { error?: string };
      expect(out.error).toContain('Berechtigung');
      expect(applyOps).not.toHaveBeenCalled();
    });
  });

  describe('whiteboard notes', () => {
    it('add_note writes every note with the chosen colour', async () => {
      hasWriteAccess.mockResolvedValue(true);
      addNotes.mockResolvedValue(['n1', 'n2']);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_note',
        boardId: BOARD_ID,
        notes: ['Plakate', ' Flyer '],
        noteColor: 'pink',
        limit: 15,
      })) as { ok?: boolean; ids?: string[]; note?: string };
      expect(out).toMatchObject({ ok: true, ids: ['n1', 'n2'] });
      expect(out.note).toContain('2 Notizen');
      expect(addNotes).toHaveBeenCalledWith(BOARD_ID, [
        { text: 'Plakate', color: 'pink' },
        { text: 'Flyer', color: 'pink' },
      ]);
    });

    it('add_note passes the refusal of a never-opened whiteboard through', async () => {
      const { BoardCardError } = await import('../../../services/boards/boardLiveWrites.js');
      hasWriteAccess.mockResolvedValue(true);
      addNotes.mockRejectedValue(new BoardCardError('Das Whiteboard wurde noch nie geöffnet.'));
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_note',
        boardId: BOARD_ID,
        notes: ['Plakate'],
        limit: 15,
      })) as { error?: string };
      expect(out.error).toBe('Das Whiteboard wurde noch nie geöffnet.');
    });

    it('add_note without write access writes nothing', async () => {
      hasWriteAccess.mockResolvedValue(false);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_note',
        boardId: BOARD_ID,
        notes: ['Plakate'],
        limit: 15,
      })) as { error?: string };
      expect(out.error).toContain('Berechtigung');
      expect(addNotes).not.toHaveBeenCalled();
    });
  });

  it('get_cards lists columns with card counts', async () => {
    loadBoardState.mockResolvedValue(board);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'get_cards',
      boardId: BOARD_ID,
      limit: 15,
    })) as { columns: unknown };
    expect(out.columns).toEqual([
      { id: 's-open', name: 'Offen', isDone: false, cardCount: 2 },
      { id: 's-done', name: 'Erledigt', isDone: true, cardCount: 1 },
    ]);
  });

  it('delete_column with cards asks first', async () => {
    hasWriteAccess.mockResolvedValue(true);
    loadBoardState.mockResolvedValue(board);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'delete_column',
      boardId: BOARD_ID,
      column: 'Offen',
      moveCardsTo: 'Erledigt',
      limit: 15,
    })) as { needsConfirmation?: boolean; note?: string };
    expect(out.needsConfirmation).toBe(true);
    expect(out.note).toContain('„Offen"');
    expect(out.note).toContain('2 Karten');
    expect(out.note).toContain('„Erledigt"');
    expect(applyOps).not.toHaveBeenCalled();
  });

  it('delete_column after confirm writes', async () => {
    hasWriteAccess.mockResolvedValue(true);
    loadBoardState.mockResolvedValue(board);
    applyOps.mockResolvedValue([{ op: 'delete_column', note: 'Spalte „Offen" gelöscht.' }]);
    const out = (await exec(makeBoardsTasksTool(askingCtx('u1', 'lösch die Spalte Offen')), {
      action: 'delete_column',
      boardId: BOARD_ID,
      column: 'Offen',
      moveCardsTo: 'Erledigt',
      confirm: true,
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(applyOps).toHaveBeenCalledWith(
      BOARD_ID,
      [{ op: 'delete_column', column: 'Offen', moveCardsTo: 'Erledigt' }],
      'u1'
    );
  });

  it('delete_column of an empty column asks too, so the MCP two-step holds', async () => {
    hasWriteAccess.mockResolvedValue(true);
    loadBoardState.mockResolvedValue({ ...board, rows: [] });
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'delete_column',
      boardId: BOARD_ID,
      column: 'Offen',
      limit: 15,
    })) as { needsConfirmation?: boolean; note?: string };
    expect(out.needsConfirmation).toBe(true);
    expect(out.note).toContain('leere Spalte „Offen"');
    expect(applyOps).not.toHaveBeenCalled();
  });

  it('delete_column of an empty column writes after confirm', async () => {
    hasWriteAccess.mockResolvedValue(true);
    loadBoardState.mockResolvedValue({ ...board, rows: [] });
    applyOps.mockResolvedValue([{ op: 'delete_column', note: 'Spalte „Offen" gelöscht.' }]);
    const out = (await exec(makeBoardsTasksTool(askingCtx('u1', 'lösch die Spalte Offen')), {
      action: 'delete_column',
      boardId: BOARD_ID,
      column: 'Offen',
      confirm: true,
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
  });

  describe('background run without allow_writes', () => {
    const headless = () => ({ ...ctx('u1'), threadId: null }) as unknown as PersonalToolCtx;

    it.each([
      ['add_column', { columns: ['Neu'] }],
      ['rename_board', { title: 'Neu' }],
      ['archive_card', { cardId: 'r1' }],
      ['add_note', { notes: ['Plakate'] }],
      ['add_field', { name: 'Budget', fieldType: 'number' }],
    ])('%s writes nothing', async (action, extra) => {
      hasWriteAccess.mockResolvedValue(true);
      const out = (await exec(makeBoardsTasksTool(headless()), {
        action,
        boardId: BOARD_ID,
        limit: 15,
        ...extra,
      })) as { error?: string };
      expect(out.error).toContain('Schreibzugriffe im Lauf erlauben');
      expect(applyOps).not.toHaveBeenCalled();
      expect(addNotes).not.toHaveBeenCalled();
      expect(renameBoard).not.toHaveBeenCalled();
    });

    it('with allow_writes a column is added', async () => {
      hasWriteAccess.mockResolvedValue(true);
      applyOps.mockResolvedValue([{ op: 'add_column', note: 'Spalte „Neu" angelegt.', id: 's1' }]);
      const c = headless();
      c.state.headlessAllowWrites = true;
      const out = (await exec(makeBoardsTasksTool(c), {
        action: 'add_column',
        boardId: BOARD_ID,
        columns: ['Neu'],
        limit: 15,
      })) as { ok?: boolean };
      expect(out.ok).toBe(true);
    });
  });

  it('update_column writes directly', async () => {
    hasWriteAccess.mockResolvedValue(true);
    applyOps.mockResolvedValue([{ op: 'update_column', note: 'Spalte „Zu tun" geändert.' }]);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'update_column',
      boardId: BOARD_ID,
      column: 'Offen',
      newName: 'Zu tun',
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(applyOps).toHaveBeenCalledWith(
      BOARD_ID,
      [{ op: 'update_column', column: 'Offen', name: 'Zu tun' }],
      'u1'
    );
  });

  it('get_cards hides archived cards unless asked', async () => {
    const archived = {
      ...board,
      rows: [...board.rows, { ...board.rows[0]!, id: 'r9', archivedAt: '2026-12-01' }],
    };
    loadBoardState.mockResolvedValue(archived);
    const tool = makeBoardsTasksTool(ctx('u1'));
    const hidden = (await exec(tool, { action: 'get_cards', boardId: BOARD_ID, limit: 15 })) as {
      cards: Array<{ id: string }>;
      cardCount: number;
    };
    expect(hidden.cards.map((c) => c.id)).not.toContain('r9');
    expect(hidden.cardCount).toBe(4);
    const shown = (await exec(tool, {
      action: 'get_cards',
      boardId: BOARD_ID,
      includeArchived: true,
      limit: 15,
    })) as { cards: Array<{ id: string; archived?: boolean }> };
    expect(shown.cards.find((c) => c.id === 'r9')).toMatchObject({ archived: true });
  });

  it('my_tasks skips archived cards', async () => {
    listUserBoards.mockResolvedValue([{ id: BOARD_ID, title: 'Kampagne' }]);
    // Archived first: a filter that drops the card but still pairs cards with
    // `board.rows[i]` would read Tom's cells for the next card.
    loadBoardState.mockResolvedValue({
      ...board,
      rows: [
        { ...board.rows[0]!, archivedAt: '2026-12-01' },
        board.rows[3]!,
        { ...board.rows[0]!, id: 'r5', snap: { ...board.rows[0]!.snap, cardTitle: 'Neu' } },
      ],
    });
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'my_tasks',
      limit: 15,
    })) as { tasks: Array<{ title: string }> };
    expect(out.tasks.map((t) => t.title)).toEqual(['Neu']);
  });

  it('archive_card writes directly', async () => {
    hasWriteAccess.mockResolvedValue(true);
    applyOps.mockResolvedValue([{ op: 'archive_card', note: 'Karte „Plakate" archiviert.' }]);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'archive_card',
      boardId: BOARD_ID,
      cardId: 'r1',
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(applyOps).toHaveBeenCalledWith(BOARD_ID, [{ op: 'archive_card', cardId: 'r1' }], 'u1');
  });

  it('delete_card asks first', async () => {
    hasWriteAccess.mockResolvedValue(true);
    loadBoardState.mockResolvedValue(board);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'delete_card',
      boardId: BOARD_ID,
      cardId: 'r1',
      limit: 15,
    })) as { needsConfirmation?: boolean; note?: string };
    expect(out.needsConfirmation).toBe(true);
    expect(out.note).toContain('„Plakate"');
    expect(out.note).toMatch(/archivier/i);
    expect(applyOps).not.toHaveBeenCalled();
  });

  it('delete_card after confirm writes', async () => {
    hasWriteAccess.mockResolvedValue(true);
    loadBoardState.mockResolvedValue(board);
    applyOps.mockResolvedValue([{ op: 'delete_card', note: 'Karte „Plakate" gelöscht.' }]);
    const out = (await exec(makeBoardsTasksTool(askingCtx('u1', 'lösch die Karte Plakate')), {
      action: 'delete_card',
      boardId: BOARD_ID,
      cardId: 'r1',
      confirm: true,
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(applyOps).toHaveBeenCalledWith(BOARD_ID, [{ op: 'delete_card', cardId: 'r1' }], 'u1');
  });

  it('get_card returns checklist item ids', async () => {
    loadBoardState.mockResolvedValue({
      ...board,
      rows: [
        {
          ...board.rows[0]!,
          cells: {
            ...board.rows[0]!.cells,
            'field-description': 'Bis Freitag',
            'field-checklist': JSON.stringify([
              {
                id: 'cl-1',
                title: 'Checkliste',
                items: [{ id: 'cli-1', text: 'Druckerei', done: true }],
              },
            ]),
            'field-linked-docs': JSON.stringify([{ id: 'd1', title: 'Rede' }]),
          },
          snap: { ...board.rows[0]!.snap, labelNames: ['Dringend'] },
        },
      ],
    });
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'get_card',
      boardId: BOARD_ID,
      cardId: 'r1',
      limit: 15,
    })) as Record<string, unknown>;
    expect(out).toMatchObject({
      card: {
        id: 'r1',
        title: 'Plakate',
        description: 'Bis Freitag',
        labels: ['Dringend'],
        checklists: [
          {
            id: 'cl-1',
            title: 'Checkliste',
            items: [{ id: 'cli-1', text: 'Druckerei', done: true }],
          },
        ],
        linkedDocs: [{ id: 'd1', title: 'Rede' }],
      },
    });
  });

  it('get_cards summarises labels, checklist and linked documents', async () => {
    loadBoardState.mockResolvedValue({
      ...board,
      rows: [
        {
          ...board.rows[0]!,
          cells: {
            ...board.rows[0]!.cells,
            'field-checklist': JSON.stringify([
              {
                id: 'cl-1',
                title: 'C',
                items: [
                  { id: 'a', text: 'A', done: true },
                  { id: 'b', text: 'B', done: false },
                ],
              },
            ]),
          },
          snap: { ...board.rows[0]!.snap, labelNames: ['Dringend'] },
        },
      ],
    });
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'get_cards',
      boardId: BOARD_ID,
      limit: 15,
    })) as { cards: Array<Record<string, unknown>> };
    expect(out.cards[0]).toMatchObject({
      labels: ['Dringend'],
      checklist: { done: 1, total: 2 },
      linkedDocs: 0,
    });
  });

  it('set_labels writes the op directly', async () => {
    hasWriteAccess.mockResolvedValue(true);
    applyOps.mockResolvedValue([{ op: 'set_labels', note: 'Labels von „Plakate": Presse.' }]);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'set_labels',
      boardId: BOARD_ID,
      cardId: 'r1',
      labels: ['Presse'],
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(applyOps).toHaveBeenCalledWith(
      BOARD_ID,
      [{ op: 'set_labels', cardId: 'r1', labels: ['Presse'], mode: 'add' }],
      'u1'
    );
  });

  it('link_document takes the title from the person documents', async () => {
    hasWriteAccess.mockResolvedValue(true);
    listUserDocuments.mockResolvedValue([
      { id: 'd1', title: 'Rede zur Wahl', document_subtype: 'docs' },
    ]);
    applyOps.mockResolvedValue([{ op: 'link_document', note: 'verknüpft' }]);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'link_document',
      boardId: BOARD_ID,
      cardId: 'r1',
      documentId: 'd1',
      limit: 15,
    })) as { ok?: boolean };
    expect(out.ok).toBe(true);
    expect(applyOps).toHaveBeenCalledWith(
      BOARD_ID,
      [{ op: 'link_document', cardId: 'r1', documentId: 'd1', title: 'Rede zur Wahl' }],
      'u1'
    );
  });

  it('link_document refuses a document the person cannot see', async () => {
    hasWriteAccess.mockResolvedValue(true);
    listUserDocuments.mockResolvedValue([]);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'link_document',
      boardId: BOARD_ID,
      cardId: 'r1',
      documentId: 'fremd',
      limit: 15,
    })) as { error?: string };
    expect(out.error).toBeTruthy();
    expect(applyOps).not.toHaveBeenCalled();
  });

  describe('comments', () => {
    const anna = {
      user_id: '11111111-1111-4111-8111-111111111111',
      source: 'group',
      first_name: 'Anna',
      display_name: 'Anna Berg',
      avatar_robot_id: 3,
    };

    it('list_comments needs board access', async () => {
      checkBoardAccess.mockResolvedValue({ hasAccess: false });
      const denied = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'list_comments',
        boardId: BOARD_ID,
        cardId: 'r1',
        limit: 15,
      })) as { error?: string };
      expect(denied.error).toBeTruthy();
      expect(listBoardComments).not.toHaveBeenCalled();

      checkBoardAccess.mockResolvedValue({ hasAccess: true, boardTitle: 'Kampagne' });
      listBoardComments.mockResolvedValue([
        { id: 'c1', author: 'Mia', text: 'Erledigt?', createdAt: 'x', parentId: null },
      ]);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'list_comments',
        boardId: BOARD_ID,
        cardId: 'r1',
        limit: 15,
      })) as { comments: unknown[] };
      expect(out.comments).toHaveLength(1);
    });

    it('comment_card asks first', async () => {
      checkBoardAccess.mockResolvedValue({ hasAccess: true, boardTitle: 'Kampagne' });
      loadBoardState.mockResolvedValue(board);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'comment_card',
        boardId: BOARD_ID,
        cardId: 'r1',
        text: 'Ist bestellt.',
        limit: 15,
      })) as { needsConfirmation?: boolean; note?: string };
      expect(out.needsConfirmation).toBe(true);
      expect(out.note).toContain('„Plakate"');
      expect(createBoardComment).not.toHaveBeenCalled();
      // The open board's state, not the stored one: a card added a moment ago is not stored yet (#6679).
      expect(loadBoardState).toHaveBeenCalledWith(BOARD_ID, 'u1', { live: true });
    });

    it('comment_card after confirm writes with mention blocks', async () => {
      checkBoardAccess.mockResolvedValue({ hasAccess: true, boardTitle: 'Kampagne' });
      loadBoardState.mockResolvedValue(board);
      listAssignableMembers.mockResolvedValue([anna]);
      createBoardComment.mockResolvedValue({ comment: { id: 'c9' } });
      const out = (await exec(makeBoardsTasksTool(askingCtx('u1', 'ja')), {
        action: 'comment_card',
        boardId: BOARD_ID,
        cardId: 'r1',
        text: 'Ist bestellt.',
        mentions: ['Anna'],
        confirm: true,
        limit: 15,
      })) as { ok?: boolean };
      expect(out.ok).toBe(true);
      expect(createBoardComment).toHaveBeenCalledWith(
        expect.objectContaining({
          boardId: BOARD_ID,
          cardId: 'r1',
          userId: 'u1',
          parentId: null,
          boardTitle: 'Kampagne',
          blocks: [
            { type: 'mention', userId: anna.user_id, displayName: 'Anna Berg' },
            { type: 'text', text: ' Ist bestellt.' },
          ],
        })
      );
    });

    it('comment_card refuses an unknown card', async () => {
      checkBoardAccess.mockResolvedValue({ hasAccess: true, boardTitle: 'Kampagne' });
      loadBoardState.mockResolvedValue(board);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'comment_card',
        boardId: BOARD_ID,
        cardId: 'gibts-nicht',
        text: 'Hallo',
        confirm: true,
        limit: 15,
      })) as { error?: string };
      expect(out.error).toContain('get_cards');
      expect(createBoardComment).not.toHaveBeenCalled();
    });
  });

  it('add_column without write access writes nothing', async () => {
    hasWriteAccess.mockResolvedValue(false);
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'add_column',
      boardId: BOARD_ID,
      columns: ['In Prüfung'],
      limit: 15,
    })) as { error?: string };
    expect(out.error).toContain('Berechtigung');
    expect(applyOps).not.toHaveBeenCalled();
  });

  it('a wrong card id comes back as the board refusal, not as a missing file', async () => {
    const { BoardCardError } = await import('../../../services/boards/boardLiveWrites.js');
    hasWriteAccess.mockResolvedValue(true);
    updateCard.mockRejectedValue(
      new BoardCardError('Karte Plakate bestellen nicht auf Board b1 gefunden.')
    );
    const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
      action: 'move_card',
      boardId: BOARD_ID,
      cardId: 'Plakate bestellen',
      status: 'Erledigt',
      limit: 15,
    })) as { error?: string };
    expect(out.error).toBe('Karte Plakate bestellen nicht auf Board b1 gefunden.');
  });

  describe('Zuständige auflösen statt Namen speichern', () => {
    const anna = {
      user_id: '11111111-1111-4111-8111-111111111111',
      source: 'group',
      first_name: 'Anna',
      display_name: 'Anna Berg',
      avatar_robot_id: 3,
    };
    const anna2 = {
      user_id: '22222222-2222-4222-8222-222222222222',
      source: 'group',
      first_name: 'Anna',
      display_name: 'Anna Kurz',
      avatar_robot_id: 1,
    };
    const projectCtx = () => {
      const c = ctx('u1');
      (c.state as unknown as { project: unknown }).project = { id: 'g1', documentIds: [] };
      return c;
    };

    it('assign schreibt die Profil-Id und meldet die Zuweisung wie das Web', async () => {
      hasWriteAccess.mockResolvedValue(true);
      listAssignableMembers.mockResolvedValue([anna]);
      updateCard.mockResolvedValue({
        ok: true,
        cardId: 'r1',
        applied: ['Zuständig'],
        addedAssigneeIds: [anna.user_id],
        assigneeNames: ['Anna Berg'],
        cardTitle: 'Plakate',
      });
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'assign',
        boardId: BOARD_ID,
        cardId: 'r1',
        assignee: 'anna berg',
        assigneeMode: 'add',
        limit: 15,
      })) as { ok?: boolean };
      expect(out.ok).toBe(true);
      expect(updateCard).toHaveBeenCalledWith(BOARD_ID, 'r1', {
        assignees: {
          mode: 'add',
          person: { id: anna.user_id, name: 'Anna Berg', avatarRobotId: 3 },
        },
      });
      expect(recordAssignment).toHaveBeenCalledWith({
        boardId: BOARD_ID,
        cardId: 'r1',
        userId: 'u1',
        names: ['Anna Berg'],
        addedAssigneeIds: [anna.user_id],
        cardTitle: 'Plakate',
      });
    });

    it('zwei Annas: Kandidaten zurück, nichts geschrieben', async () => {
      hasWriteAccess.mockResolvedValue(true);
      listAssignableMembers.mockResolvedValue([anna, anna2]);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'assign',
        boardId: BOARD_ID,
        cardId: 'r1',
        assignee: 'Anna',
        assigneeMode: 'add',
        limit: 15,
      })) as { candidates?: Array<{ id: string }> };
      expect(out.candidates?.map((c) => c.id)).toEqual([anna.user_id, anna2.user_id]);
      expect(updateCard).not.toHaveBeenCalled();
      expect(recordAssignment).not.toHaveBeenCalled();
    });

    it('im Projekt-Chat entscheidet die Mitgliedschaft zwischen zwei Annas', async () => {
      hasWriteAccess.mockResolvedValue(true);
      listAssignableMembers.mockResolvedValue([anna, anna2]);
      listActiveProjectMemberIds.mockResolvedValue(new Set([anna2.user_id]));
      updateCard.mockResolvedValue({
        ok: true,
        cardId: 'r1',
        applied: ['Zuständig'],
        addedAssigneeIds: [anna2.user_id],
        assigneeNames: ['Anna Kurz'],
        cardTitle: 'Plakate',
      });
      await exec(makeBoardsTasksTool(projectCtx()), {
        action: 'assign',
        boardId: BOARD_ID,
        cardId: 'r1',
        assignee: 'Anna',
        assigneeMode: 'add',
        limit: 15,
      });
      expect(listActiveProjectMemberIds).toHaveBeenCalledWith('g1');
      expect(updateCard).toHaveBeenCalledWith(BOARD_ID, 'r1', {
        assignees: { mode: 'add', person: expect.objectContaining({ id: anna2.user_id }) },
      });
    });

    it('wer das Board nicht sieht, wird nicht als Text gespeichert', async () => {
      hasWriteAccess.mockResolvedValue(true);
      listAssignableMembers.mockResolvedValue([anna]);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'assign',
        boardId: BOARD_ID,
        cardId: 'r1',
        assignee: 'Bernd',
        assigneeMode: 'add',
        limit: 15,
      })) as { error?: string; zuweisbar?: string[] };
      expect(out.error).toMatch(/Bernd/);
      expect(out.zuweisbar).toEqual(['Anna Berg']);
      expect(updateCard).not.toHaveBeenCalled();
    });

    it('add_card schlägt die Karte ohne Zuständige vor, wenn die Person das Board nicht sieht', async () => {
      // Live 10.12.2026: der Abbruch ließ das Modell „Zuständig: Maria." in die
      // Beschreibung schreiben, wo kein Briefing und keine Benachrichtigung es findet.
      loadBoardState.mockResolvedValue(board);
      listAssignableMembers.mockResolvedValue([anna]);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_card',
        boardId: BOARD_ID,
        title: 'Kostenkalkulation',
        assignee: 'Maria',
        limit: 15,
      })) as { needsConfirmation?: boolean; hinweise?: string[] };
      expect(out.needsConfirmation).toBe(true);
      expect(out.hinweise?.[0]).toMatch(/Maria/);
      expect(out.hinweise?.[0]).toMatch(/NICHT in die Beschreibung/);
      const [, action] = emitToolConfirmAction.mock.calls[0] as [
        unknown,
        { payload: { rows: Array<{ assignee?: unknown; description?: unknown }> } },
      ];
      expect(action.payload.rows[0].assignee).toBeUndefined();
      expect(action.payload.rows[0].description).toBeUndefined();
    });

    it('add_card mit cards: eine Bestätigung für alle Karten, mit Personen und Terminen', async () => {
      loadBoardState.mockResolvedValue(board);
      listAssignableMembers.mockResolvedValue([anna]);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_card',
        boardId: BOARD_ID,
        cards: [
          { title: 'Haushaltsentwurf', dueDate: '2027-01-05' },
          { title: 'Flyer', assignee: 'Anna', status: 'offen' },
          { title: 'Foyer anfragen' },
        ],
        limit: 15,
      })) as { needsConfirmation?: boolean };
      expect(out.needsConfirmation).toBe(true);
      expect(emitToolConfirmAction).toHaveBeenCalledTimes(1);
      const [, action, facts] = emitToolConfirmAction.mock.calls[0] as [
        unknown,
        {
          title: string;
          payload: { rows: Array<{ title: string; dueDate?: string; status?: string }> };
        },
        Array<{ key: string; value: string }>,
      ];
      expect(action.title).toBe('3 Karten hinzufügen');
      expect(action.payload.rows.map((r) => r.title)).toEqual([
        'Haushaltsentwurf',
        'Flyer',
        'Foyer anfragen',
      ]);
      expect(action.payload.rows[0].dueDate).toBe('2027-01-05');
      expect(action.payload.rows[1].status).toBe('s-open');
      expect(facts).toEqual(
        expect.arrayContaining([
          { key: 'Zuständig', value: 'Anna Berg' },
          { key: 'Termin', value: '05.01.2027' },
        ])
      );
    });

    it('add_card: „ich" ist die Person selbst', async () => {
      // Live 10.12.2026: „mache ich selbst" — das Modell kennt den eigenen Namen nicht.
      loadBoardState.mockResolvedValue(board);
      listAssignableMembers.mockResolvedValue([anna]);
      await exec(makeBoardsTasksTool(ctx(anna.user_id)), {
        action: 'add_card',
        boardId: BOARD_ID,
        cards: [{ title: 'Raum buchen', assignee: 'ich' }],
        limit: 15,
      });
      const [, action] = emitToolConfirmAction.mock.calls[0] as [
        unknown,
        { payload: { rows: Array<{ assignee?: { id: string } }> } },
      ];
      expect(action.payload.rows[0].assignee?.id).toBe(anna.user_id);
    });

    it('ein Board-Titel als boardId bekommt einen Hinweis statt eines DB-Fehlers', async () => {
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'get_cards',
        boardId: 'Test KVV Board',
        limit: 15,
      })) as { error?: string };
      expect(out.error).toMatch(/list_boards/);
      expect(loadBoardState).not.toHaveBeenCalled();
    });

    it('add_card lehnt einen Termin ab, der kein YYYY-MM-DD ist', async () => {
      loadBoardState.mockResolvedValue(board);
      const out = (await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_card',
        boardId: BOARD_ID,
        cards: [{ title: 'Haushalt', dueDate: '5. Januar' }],
        limit: 15,
      })) as { error?: string };
      expect(out.error).toMatch(/YYYY-MM-DD/);
      expect(emitToolConfirmAction).not.toHaveBeenCalled();
    });

    it('add_card legt die aufgelöste Person samt Karten-Id in den Vorschlag', async () => {
      loadBoardState.mockResolvedValue(board);
      listAssignableMembers.mockResolvedValue([anna]);
      await exec(makeBoardsTasksTool(ctx('u1')), {
        action: 'add_card',
        boardId: BOARD_ID,
        title: 'Flyer',
        assignee: 'Anna',
        limit: 15,
      });
      const [, action] = emitToolConfirmAction.mock.calls[0] as [
        unknown,
        { payload: { rows: Array<{ id?: string; assignee?: unknown }> } },
      ];
      expect(action.payload.rows[0].assignee).toEqual({
        id: anna.user_id,
        name: 'Anna Berg',
        avatarRobotId: 3,
      });
      expect(action.payload.rows[0].id).toMatch(/^row-/);
    });
  });
});

// --- media -------------------------------------------------------------------
describe('media', () => {
  it('list merges reels and sharepics with follow-up refs', async () => {
    getUserProjects.mockResolvedValue([{ id: 'p1', title: 'Reel A', status: 'exported' }]);
    getUserShares.mockResolvedValue([{ share_token: 'tok', title: 'Pic', media_type: 'image' }]);
    const out = (await exec(makeMediaTool(ctx('u1')), {
      action: 'list',
      type: 'all',
      limit: 15,
    })) as {
      results: Array<{ type: string; ref?: string }>;
    };
    const refs = out.results.map((r) => r.ref);
    expect(refs).toContain('reel:p1');
    expect(refs).toContain('sharepic:tok');
  });

  // Sharepics and KI-Bilder are separate products with separate sections in
  // every gallery. Before this split the tool called every image a "Sharepic",
  // so asking the chat for "meine Sharepics" answered with KI images too and
  // the model had nothing to tell them apart by.
  const images = [
    { share_token: 'pic', title: 'Dreizeiler', media_type: 'image', content_origin: 'sharepic' },
    { share_token: 'ki', title: 'Windrad', media_type: 'image', content_origin: 'ki' },
    // Written before `content_origin` existed: classified off `image_type`,
    // exactly as the galleries do for those rows.
    { share_token: 'alt', title: 'Alt', media_type: 'image', image_type: 'pure-create' },
  ];

  it('labels images by what made them instead of calling them all Sharepics', async () => {
    getUserProjects.mockResolvedValue([]);
    getUserShares.mockResolvedValue(images);
    const out = (await exec(makeMediaTool(ctx('u1')), {
      action: 'list',
      type: 'all',
      limit: 15,
    })) as { results: Array<{ type: string; ref?: string }> };

    expect(out.results.map((r) => [r.ref, r.type])).toEqual([
      ['sharepic:pic', 'Sharepic'],
      ['sharepic:ki', 'KI-Bild'],
      ['sharepic:alt', 'KI-Bild'],
    ]);
  });

  it('type filters instead of describing: "sharepic" and "ki" each return only their own', async () => {
    getUserProjects.mockResolvedValue([]);
    getUserShares.mockResolvedValue(images);

    const sharepics = (await exec(makeMediaTool(ctx('u1')), {
      action: 'list',
      type: 'sharepic',
      limit: 15,
    })) as { results: Array<{ ref?: string }> };
    expect(sharepics.results.map((r) => r.ref)).toEqual(['sharepic:pic']);

    getUserShares.mockResolvedValue(images);
    const ki = (await exec(makeMediaTool(ctx('u1')), {
      action: 'list',
      type: 'ki',
      limit: 15,
    })) as { results: Array<{ ref?: string }> };
    expect(ki.results.map((r) => r.ref)).toEqual(['sharepic:ki', 'sharepic:alt']);

    // Reels stay out of both image buckets.
    expect(getUserProjects).not.toHaveBeenCalled();
    // A filtered ask reads a wider window than `limit`, or the KI images sitting
    // below the 15 most recent Sharepics would never be reachable at all.
    expect(getUserShares).toHaveBeenLastCalledWith('u1', 'image', ['ready', 'draft'], 100);
  });

  it('still honours limit after filtering', async () => {
    getUserProjects.mockResolvedValue([]);
    getUserShares.mockResolvedValue(
      Array.from({ length: 8 }, (_, i) => ({
        share_token: `k${i}`,
        title: `KI ${i}`,
        media_type: 'image',
        content_origin: 'ki',
      }))
    );
    const out = (await exec(makeMediaTool(ctx('u1')), {
      action: 'list',
      type: 'ki',
      limit: 3,
    })) as { resultCount: number };
    expect(out.resultCount).toBe(3);
  });

  it('delete without confirm asks first; with confirm routes to the right service', async () => {
    const ask = (await exec(makeMediaTool(askingCtx('u1', 'Lösch das Reel')), {
      action: 'delete',
      type: 'all',
      ref: 'reel:p1',
      confirm: false,
      limit: 15,
    })) as { needsConfirmation?: boolean };
    expect(ask.needsConfirmation).toBe(true);
    expect(trashProject).not.toHaveBeenCalled();

    trashProject.mockResolvedValue('ok');
    await exec(makeMediaTool(askingCtx('u1', 'Lösch das Reel', 'ja')), {
      action: 'delete',
      type: 'all',
      ref: 'reel:p1',
      confirm: true,
      limit: 15,
    });
    expect(trashProject).toHaveBeenCalledWith('u1', 'p1');
  });

  it('points a Sticker/Hintergrund file to its own delete instead of trashing the share', async () => {
    trashShare.mockResolvedValue('studio_asset');
    const out = (await exec(makeMediaTool(askingCtx('u1', 'Lösch das Bild', 'ja')), {
      action: 'delete',
      type: 'all',
      ref: 'sharepic:tok',
      confirm: true,
      limit: 15,
    })) as { error?: string; ok?: boolean };
    expect(trashShare).toHaveBeenCalledWith('u1', 'tok');
    expect(out.ok).toBeUndefined();
    expect(out.error).toBe('Dieses Bild gehört zu einem Sticker/Hintergrund – lösche es dort.');
  });

  it('refuses a delete nobody asked for, even with confirm=true', async () => {
    const out = (await exec(
      makeMediaTool(askingCtx('u1', 'Generiere ein Bild', 'Mach es abends mit warmem Licht')),
      { action: 'delete', type: 'all', ref: 'reel:p1', confirm: true, limit: 15 }
    )) as { error?: string };
    expect(out.error).toMatch(/nichts gelöscht/);
    expect(trashProject).not.toHaveBeenCalled();

    listUserDocuments.mockResolvedValue([{ id: 'd1', title: 'Alt', document_subtype: 'docs' }]);
    const doc = (await exec(makeDocumentsTool(askingCtx('u1', 'Entferne den Hintergrund')), {
      action: 'delete',
      id: 'd1',
      permission: 'viewer',
      confirm: true,
      limit: 15,
    })) as { error?: string };
    expect(doc.error).toMatch(/nichts gelöscht/);
    expect(dbQuery).not.toHaveBeenCalled();
  });

  const reelHit = {
    id: 'p9',
    title: 'Windkraft-Reel',
    snippet: '[00:00.0–00:02.5] Heute reden wir über Windkraft.',
    matchedTranscript: true,
    url: '/studio/video?project=p9',
    status: 'exported',
    hasThumbnail: true,
    lastEditedAt: '2026-04-01T10:00:00Z',
  };

  it('search finds reels by spoken content and hands back a transcript ref', async () => {
    searchReels.mockResolvedValue([reelHit]);
    const out = (await exec(makeMediaTool(ctx('u1')), {
      action: 'search',
      type: 'all',
      query: 'Windkraft',
      confirm: false,
      limit: 15,
    })) as {
      resultCount: number;
      results: Array<{ ref?: string; snippet?: string }>;
      note?: string;
    };

    expect(searchReels).toHaveBeenCalledWith('u1', 'Windkraft', 10);
    expect(out.resultCount).toBe(1);
    expect(out.results[0].ref).toBe('reel:p9');
    expect(out.results[0].snippet).toContain('Heute reden wir über Windkraft.');
    expect(out.note).toContain('transcript');
  });

  it('search rejects a blank query', async () => {
    const out = (await exec(makeMediaTool(ctx('u1')), {
      action: 'search',
      type: 'all',
      query: '  ',
      confirm: false,
      limit: 15,
    })) as { error?: string };
    expect(out.error).toContain('query');
    expect(searchReels).not.toHaveBeenCalled();
  });

  it('transcript returns the spoken content and grounds it for the synthesizer', async () => {
    getReelTranscript.mockResolvedValue({
      title: 'Windkraft-Reel',
      transcript: '[00:00.0–00:02.5] Heute reden wir über Windkraft.',
      segmentCount: 1,
    });
    const registry = createSourceRegistry();
    const out = (await exec(makeMediaTool(ctx('u1', [], registry)), {
      action: 'transcript',
      type: 'all',
      ref: 'reel:p9',
      confirm: false,
      limit: 15,
    })) as { title: string; transcript: string; segmentCount: number };

    expect(getReelTranscript).toHaveBeenCalledWith('u1', 'p9');
    expect(out.segmentCount).toBe(1);
    expect(out.transcript).toContain('Heute reden wir über Windkraft.');
    // Split mode: the synthesizer sees only rendered sources, so the transcript
    // must be in the registry, not just the tool return value.
    expect(registry.renderAll()).toContain('Heute reden wir über Windkraft.');
  });

  it('transcript refuses a non-reel ref and reports a missing reel', async () => {
    const bad = (await exec(makeMediaTool(ctx('u1')), {
      action: 'transcript',
      type: 'all',
      ref: 'sharepic:tok',
      confirm: false,
      limit: 15,
    })) as { error?: string };
    expect(bad.error).toContain('Reels');
    expect(getReelTranscript).not.toHaveBeenCalled();

    getReelTranscript.mockResolvedValue(null);
    const missing = (await exec(makeMediaTool(ctx('u1')), {
      action: 'transcript',
      type: 'all',
      ref: 'reel:p9',
      confirm: false,
      limit: 15,
    })) as { error?: string };
    expect(missing.error).toContain('nicht gefunden');
  });
});

// --- notebooks ---------------------------------------------------------------
// --- read_artifact -----------------------------------------------------------

/**
 * Before this tool existed the loop could LIST artifacts and never open one:
 * `documents` action="get" returns `{title, url, type}`. On 03.08.2026 that gap
 * turned "vergleiche das PDF und die Präsentation" into a fabricated answer —
 * which slide had been fixed, that the source matrix was complete.
 */
function artifactState(
  userId: string,
  artifacts: Array<{ kind: string; ref: string | null; label?: string | null }>
): PersonalToolCtx {
  const base = ctx(userId);
  return {
    ...base,
    state: {
      agentConfig: { userId },
      threadArtifacts: artifacts,
    } as unknown as ChatGraphState,
  };
}

describe('read_artifact', () => {
  it('no session → error', async () => {
    const out = (await exec(makeReadArtifactTool(ctx(null)), {
      kind: 'presentation',
    })) as { error?: string };
    expect(out.error).toContain('Nutzer-Sitzung');
  });

  it('reads by explicit id and grounds the content for the split synth', async () => {
    readArtifactContent.mockResolvedValueOnce('Folie 1: Ausgangslage\nFolie 2: Ziel');
    const registry = createSourceRegistry();
    const c = { ...ctx('u1'), sourceRegistry: registry };

    const out = (await exec(makeReadArtifactTool(c), { kind: 'presentation', id: 'deck-1' })) as {
      content: string;
    };

    expect(out.content).toContain('Folie 2: Ziel');
    expect(readArtifactContent).toHaveBeenCalledWith({
      id: 'deck-1',
      kind: 'presentation',
      userId: 'u1',
    });
    // Split mode's writer sees nothing but the rendered sources.
    expect(registry.renderAll()).toContain('Folie 2: Ziel');
  });

  it('resolves the artifact of THIS conversation when no id is given', async () => {
    // The inventory names artifacts by noun and title only — the model has no
    // id to pass, so it must be able to leave it out.
    readArtifactContent.mockResolvedValueOnce('Folientext');
    const c = artifactState('u1', [
      { kind: 'presentation', ref: 'deck-42', label: 'Klimaziel 2040' },
    ]);

    await exec(makeReadArtifactTool(c), { kind: 'presentation' });

    expect(readArtifactContent).toHaveBeenCalledWith({
      id: 'deck-42',
      kind: 'presentation',
      userId: 'u1',
    });
  });

  it('reads a PDF by its asset FILE NAME, not a document uuid', async () => {
    // The asymmetry that produced both a 22P02 and a "nicht gefunden": a PDF's
    // ref is `uuid.pdf`, every other kind's is a collaborative-document UUID.
    readArtifactContent.mockResolvedValueOnce('EU-Klimaziel 2040 — 90 Prozent');
    const c = artifactState('u1', [
      { kind: 'pdf', ref: '3f1c9d20-4b7e-4a11-9c8d-5e2a7b6f0d43.pdf', label: 'Klimaziel' },
    ]);

    await exec(makeReadArtifactTool(c), { kind: 'pdf' });

    expect(readArtifactContent).toHaveBeenCalledWith({
      id: '3f1c9d20-4b7e-4a11-9c8d-5e2a7b6f0d43.pdf',
      kind: 'pdf',
      userId: 'u1',
    });
  });

  it('asks instead of guessing between two artifacts of the same kind', async () => {
    const c = artifactState('u1', [
      { kind: 'presentation', ref: 'deck-1', label: 'Erste' },
      { kind: 'presentation', ref: 'deck-2', label: 'Zweite' },
    ]);

    const out = (await exec(makeReadArtifactTool(c), { kind: 'presentation' })) as {
      needsChoice?: boolean;
      candidates?: Array<{ id: string }>;
    };

    expect(out.needsChoice).toBe(true);
    expect(out.candidates?.map((x) => x.id)).toEqual(['deck-1', 'deck-2']);
    expect(readArtifactContent).not.toHaveBeenCalled();
  });

  it('says so when neither the conversation nor recent activity has that kind', async () => {
    aggregateRecentActivity.mockResolvedValueOnce([
      { id: BOARD_ID, title: 'Board', type: 'board', date: '2026-10-29' },
    ]);
    const c = artifactState('u1', [{ kind: 'sheet', ref: 'sheet-1', label: 'Budget' }]);
    const out = (await exec(makeReadArtifactTool(c), { kind: 'presentation' })) as {
      error?: string;
    };
    expect(out.error).toContain('Präsentation');
    expect(readArtifactContent).not.toHaveBeenCalled();
  });

  /**
   * #5134: the old answer here was "suche es mit find_content". The model took
   * action="recent", read the newest similar title — a document from another
   * thread — and answered about it with full confidence. The newest one is not
   * the meant one: the tool hands back candidates and the choice to the person.
   */
  it('offers recent artifacts of that kind as candidates instead of a search hint', async () => {
    aggregateRecentActivity.mockResolvedValueOnce([
      { id: 'd3', title: 'Trinkbrunnen (3)', type: 'doc', documentType: 'antrag', date: '3' },
      { id: 'img', title: 'Bild', type: 'image', date: '2' },
      { id: 'p1', title: 'Folien', type: 'doc', documentType: 'presentations', date: '2' },
      { id: 'd2', title: 'Trinkbrunnen (2)', type: 'doc', documentType: 'blank', date: '1' },
      { id: 'd1', title: 'Trinkbrunnen (1)', type: 'doc', documentType: 'antrag', date: '1' },
      { id: 'd0', title: 'Radweg', type: 'doc', documentType: 'antrag', date: '0' },
      { id: 'dx', title: 'Zu alt', type: 'doc', documentType: 'antrag', date: '0' },
    ]);

    const out = (await exec(makeReadArtifactTool(ctx('u1')), { kind: 'doc' })) as {
      needsChoice?: boolean;
      note?: string;
      candidates?: Array<{ id: string; title: string }>;
      error?: string;
    };

    expect(out.error).toBeUndefined();
    expect(out.needsChoice).toBe(true);
    // Only documents, newest first, at most four — ask_human takes four options.
    expect(out.candidates?.map((x) => x.id)).toEqual(['d3', 'd2', 'd1', 'd0']);
    expect(out.note).toMatch(/ANDEREN Gesprächen/);
    expect(out.note).toContain('ask_human');
    expect(out.note).not.toContain('find_content');
    expect(readArtifactContent).not.toHaveBeenCalled();
  });

  it('refuses to read an offered candidate before the person has chosen', async () => {
    aggregateRecentActivity.mockResolvedValueOnce([
      { id: 'd2', title: 'Trinkbrunnen (2)', type: 'doc', documentType: 'antrag', date: '2' },
      { id: 'd1', title: 'Trinkbrunnen (1)', type: 'doc', documentType: 'antrag', date: '1' },
    ]);
    const readTool = makeReadArtifactTool(ctx('u1'));
    await exec(readTool, { kind: 'doc' });

    const guess = (await exec(readTool, { kind: 'doc', id: 'd2' })) as { error?: string };

    expect(guess.error).toContain('ask_human');
    expect(readArtifactContent).not.toHaveBeenCalled();

    // The answer resumes as a fresh loop with a fresh tool instance — the
    // chosen id is read there.
    readArtifactContent.mockResolvedValueOnce('Zweiter Absatz');
    const chosen = (await exec(makeReadArtifactTool(ctx('u1')), { kind: 'doc', id: 'd2' })) as {
      content?: string;
    };
    expect(chosen.content).toContain('Zweiter Absatz');
  });

  it('refuses a foreign id taken from find_content action="recent" — the #5134 route', async () => {
    aggregateRecentActivity.mockResolvedValueOnce([
      { id: 'd9', title: 'Trinkbrunnen', type: 'doc', documentType: 'antrag', date: '2' },
      { id: 'own-1', title: 'Unser Antrag', type: 'doc', documentType: 'antrag', date: '1' },
    ]);
    // One ctx per loop: find_content and read_artifact are built on the same one.
    const c = artifactState('u1', [{ kind: 'doc', ref: 'own-1', label: 'Unser Antrag' }]);
    await exec(makeFindContentTool(c), { action: 'recent', limit: 5 });

    const guess = (await exec(makeReadArtifactTool(c), { kind: 'doc', id: 'd9' })) as {
      error?: string;
    };
    expect(guess.error).toContain('ask_human');
    expect(readArtifactContent).not.toHaveBeenCalled();

    // This conversation's own artifact stays readable by id.
    readArtifactContent.mockResolvedValueOnce('Eigener Text');
    const own = (await exec(makeReadArtifactTool(c), { kind: 'doc', id: 'own-1' })) as {
      content?: string;
    };
    expect(own.content).toContain('Eigener Text');
  });

  it('reports an unreadable artifact as an error rather than empty content', async () => {
    readArtifactContent.mockResolvedValueOnce(null);
    const out = (await exec(makeReadArtifactTool(ctx('u1')), {
      kind: 'pdf',
      id: 'weg.pdf',
    })) as { error?: string };
    expect(out.error).toMatch(/nicht gefunden|kein Zugriff/);
  });

  it('übersetzt einen 22P02 in eine Anweisung statt in SQL-Prosa', async () => {
    // 13.08.2026: das Modell las `Dokument a13dc241` aus unserer eigenen
    // Quellenliste und gab die acht Zeichen als id zurück. Postgres antwortete
    // mit „invalid input syntax for type uuid", und genau das stand danach als
    // Werkzeug-Ergebnis im Loop — ein Fehler, mit dem das Modell nichts
    // anfangen kann, über einen Wert, den es für richtig hielt.
    readArtifactContent.mockRejectedValueOnce(
      new Error('Database query failed: invalid input syntax for type uuid: "a13dc241"')
    );
    const out = (await exec(makeReadArtifactTool(ctx('u1')), {
      kind: 'doc',
      id: 'a13dc241',
    })) as { error?: string };

    expect(out.error).not.toMatch(/invalid input syntax|Database query failed/);
    expect(out.error).toMatch(/vollständige id/);
  });

  it('meldet eine Datei, die noch eingelesen wird, nicht als leer', async () => {
    const { ArtifactNotReadableError } = await import('../services/artifactReader.js');
    readArtifactContent.mockRejectedValueOnce(
      new ArtifactNotReadableError('Die Datei wird gerade noch eingelesen.')
    );
    const out = (await exec(makeReadArtifactTool(ctx('u1')), {
      kind: 'file',
      id: '4b134e8c-1811-4516-bb84-c51399364175',
    })) as { error?: string };
    expect(out.error).toBe('Die Datei wird gerade noch eingelesen.');
  });

  it('ein Ausfall heißt nie „leer"', async () => {
    readArtifactContent.mockRejectedValueOnce(
      new Error('Unexpected token\n    at parse (x.js:1:2)')
    );
    const out = (await exec(makeReadArtifactTool(ctx('u1')), {
      kind: 'doc',
      id: '4b134e8c-1811-4516-bb84-c51399364175',
    })) as { error?: string };
    expect(out.error).toMatch(/nicht, dass es leer ist/);
  });

  it('lässt eine PDF-Referenz durch, die keine blanke uuid ist', async () => {
    // Kein Vorab-Filter auf uuid: ein erzeugtes PDF heißt `<uuid>.pdf`, und ein
    // Guard, der das abwiese, nähme dem Modell sein eigenes Artefakt weg.
    readArtifactContent.mockResolvedValueOnce('Fact Sheet, Seite 1');
    const out = (await exec(makeReadArtifactTool(ctx('u1')), {
      kind: 'pdf',
      id: 'b3b6f307-90b7-465a-a5fe-d76ae8a0d69c.pdf',
    })) as { content?: string };
    expect(out.content).toContain('Fact Sheet');
  });

  it('caps a huge artifact and says that it did', async () => {
    readArtifactContent.mockResolvedValueOnce('x'.repeat(20_000));
    const out = (await exec(makeReadArtifactTool(ctx('u1')), {
      kind: 'doc',
      id: 'd1',
    })) as { content: string; truncated: boolean };
    expect(out.truncated).toBe(true);
    expect(out.content.length).toBeLessThan(20_000);
    expect(out.content).toContain('[gekürzt]');
  });

  it('reads on from "weiter.ab" until the end of a long artifact', async () => {
    const text = `${'a'.repeat(ARTIFACT_READ_CHARS)}${'b'.repeat(5_000)}`;
    readArtifactContent.mockResolvedValue(text);
    const first = (await exec(makeReadArtifactTool(ctx('u1')), { kind: 'doc', id: 'd1' })) as {
      weiter?: { ab: number };
      gesamtZeichen: number;
    };
    expect(first.weiter).toEqual({ ab: ARTIFACT_READ_CHARS });
    expect(first.gesamtZeichen).toBe(text.length);

    const second = (await exec(makeReadArtifactTool(ctx('u1')), {
      kind: 'doc',
      id: 'd1',
      ab: first.weiter!.ab,
    })) as { content: string; truncated: boolean; weiter?: unknown };
    expect(second.content).toContain('b'.repeat(5_000));
    expect(second.content).not.toContain('a');
    expect(second.truncated).toBe(false);
    expect(second.weiter).toBeUndefined();
    readArtifactContent.mockReset();
  });

  it('says where the artifact ends when "ab" is past it', async () => {
    readArtifactContent.mockResolvedValueOnce('kurz');
    const out = (await exec(makeReadArtifactTool(ctx('u1')), {
      kind: 'doc',
      id: 'd1',
      ab: 100,
    })) as { error?: string };
    expect(out.error).toContain('4 Zeichen');
  });
});

// --- search_threads ----------------------------------------------------------
describe('search_threads', () => {
  it('no query → lists the most recent chats instead of erroring', async () => {
    dbQuery.mockResolvedValue([]); // getCurrentSpaceId → no space
    listRecentThreads.mockResolvedValue([
      {
        threadId: 'th1',
        threadTitle: 'Hitzeschutz-Tweets',
        threadSlugSuffix: 'ab12cd',
        agentId: 'default',
        snippet: 'Tweet-Optionen zum Abkühl-Sofortprogramm',
        messageRole: 'assistant',
        matchedAt: '2026-08-10T00:00:00.000Z',
        threadUpdatedAt: '2026-08-10T00:00:00.000Z',
      },
    ]);
    const out = (await exec(makeSearchThreadsTool(ctx('u1')), {
      action: 'search',
      scope: 'all',
      limit: 5,
    })) as { resultCount: number; results: Array<{ title: string; url: string }> };
    expect(recallPastChats).not.toHaveBeenCalled();
    expect(listRecentThreads).toHaveBeenCalledWith('u1', { limit: 5, excludeThreadId: 't1' });
    expect(out.resultCount).toBe(1);
    expect(out.results[0].title).toBe('Hitzeschutz-Tweets');
    expect(out.results[0].url).toContain('ab12cd');
    expect(markIfFromPrivateThreads).toHaveBeenCalledWith(expect.anything(), ['th1']);
  });

  it('with query → keyword+semantic recall, not the recency list', async () => {
    dbQuery.mockResolvedValue([]);
    recallPastChats.mockResolvedValue([]);
    await exec(makeSearchThreadsTool(ctx('u1')), {
      action: 'search',
      query: 'Hitzeschutz',
      scope: 'all',
      limit: 5,
    });
    expect(listRecentThreads).not.toHaveBeenCalled();
    expect(recallPastChats).toHaveBeenCalledWith('u1', 'Hitzeschutz', {
      limit: 5,
      excludeThreadId: 't1',
    });
  });

  it('no query in a Space → recency list stays scoped to the sibling threads', async () => {
    dbQuery.mockResolvedValue([{ group_id: 'g1' }]); // getCurrentSpaceId → Space
    resolveSpaceThreadIds.mockResolvedValue({
      ok: true,
      threads: [
        { id: 'th1', title: 'A' },
        { id: 'th2', title: 'B' },
      ],
    });
    listRecentThreads.mockResolvedValue([]);
    const out = (await exec(makeSearchThreadsTool(ctx('u1')), {
      action: 'search',
      scope: 'space',
      limit: 3,
    })) as { durchsucht: string };
    expect(listRecentThreads).toHaveBeenCalledWith('u1', {
      limit: 3,
      excludeThreadId: 't1',
      threadIds: ['th1', 'th2'],
    });
    // Ein leerer Space ist keine leere Chat-Historie — das Ergebnis sagt es.
    expect(out.durchsucht).toContain('nur die Chats dieses Projekts');
  });

  it('outside a Space the result says all chats were searched', async () => {
    dbQuery.mockResolvedValue([]); // getCurrentSpaceId → no space
    recallPastChats.mockResolvedValue([]);
    const out = (await exec(makeSearchThreadsTool(ctx('u1')), {
      action: 'search',
      query: 'Hitzeschutz',
      scope: 'space',
      limit: 5,
    })) as { durchsucht: string };
    expect(out.durchsucht).toBe('alle eigenen Chats');
  });
});
