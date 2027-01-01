/**
 * PastChatRecallService Unit Tests
 *
 * Covers the keyword/semantic merge, the deep-read fallback (summary vs last-N),
 * ownership scoping, and the German prompt block formatter. DB + embedding
 * dependencies are mocked.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { ChatSearchResult } from '../../../agents/langgraph/ChatGraph/types.js';

const mockQuery = vi.fn().mockResolvedValue([]);
const mockSearchChatHistory = vi.fn();
const mockSearchThreadRecall = vi.fn();
const mockSearchOfficeContent = vi.fn();
const mockRerankPipeline = vi.fn();

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: mockQuery }),
}));

vi.mock('./chatSearchService.js', () => ({
  searchChatHistory: (...args: unknown[]) => mockSearchChatHistory(...args),
}));

vi.mock('../../../services/chat/threadRecallEmbeddingService.js', () => ({
  searchThreadRecall: (...args: unknown[]) => mockSearchThreadRecall(...args),
}));

vi.mock('../../docs/docsSearch.js', async () => {
  // Keep the pure formatting re-exports (officeKindLabel/officeUrl/…) real;
  // only the DB-backed search is mocked.
  const fmt = await import('../../docs/officeContentFormat.js');
  return {
    ...fmt,
    searchOfficeContent: (...args: unknown[]) => mockSearchOfficeContent(...args),
  };
});

vi.mock('../../../services/search/rerankPipeline.js', () => ({
  rerankPipeline: (...args: unknown[]) => mockRerankPipeline(...args),
}));

const {
  recallPastChats,
  recallOfficeDocuments,
  rerankRecall,
  getThreadRecallContext,
  formatPastChatsBlock,
  formatOfficeDocsBlock,
  formatReelsBlock,
  formatSpaceContentBlock,
} = await import('./pastChatRecallService.js');

function makeReel(id: string, title: string) {
  return {
    id,
    title,
    snippet: '[00:00.0–00:02.5] Heute reden wir über Windkraft.',
    matchedTranscript: true,
    url: `/studio/video?project=${id}`,
    status: 'exported',
    hasThumbnail: true,
    lastEditedAt: '2026-04-01T10:00:00Z',
  };
}

function makeHit(id: string, title: string): ChatSearchResult {
  return {
    threadId: id,
    threadTitle: title,
    threadSlugSuffix: 'abc123',
    agentId: 'universal',
    snippet: `snippet for ${title}`,
    messageRole: 'assistant',
    matchedAt: '2026-04-01T10:00:00Z',
    threadUpdatedAt: '2026-04-01T10:00:00Z',
    threadStatus: 'regular',
  };
}

describe('recallPastChats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchChatHistory.mockResolvedValue([]);
    mockSearchThreadRecall.mockResolvedValue([]);
    mockQuery.mockResolvedValue([]);
  });

  it('scopes the keyword search to owned threads', async () => {
    await recallPastChats('user-1', 'Newsletter');
    const opts = mockSearchChatHistory.mock.calls[0][2];
    expect(opts.ownedOnly).toBe(true);
  });

  it('keeps keyword hits first, then appends semantic-only extras', async () => {
    mockSearchChatHistory.mockResolvedValue([makeHit('t-kw', 'Keyword Thread')]);
    mockSearchThreadRecall.mockResolvedValue(['t-kw', 't-sem']);
    mockQuery.mockResolvedValue([
      {
        thread_id: 't-sem',
        thread_title: 'Semantic Thread',
        agent_id: 'universal',
        thread_slug_suffix: 'sem999',
        thread_updated_at: '2026-03-01T10:00:00Z',
        compaction_summary: null,
        snippet_content: 'a semantic snippet',
      },
    ]);

    const results = await recallPastChats('user-1', 'Newsletter', { limit: 5 });
    expect(results.map((r) => r.threadId)).toEqual(['t-kw', 't-sem']);
  });

  it('falls back to keyword-only when semantic search throws', async () => {
    mockSearchChatHistory.mockResolvedValue([makeHit('t-kw', 'Keyword Thread')]);
    mockSearchThreadRecall.mockRejectedValue(new Error('qdrant down'));

    const results = await recallPastChats('user-1', 'Newsletter');
    expect(results.map((r) => r.threadId)).toEqual(['t-kw']);
  });

  it('respects the limit across merged sources', async () => {
    mockSearchChatHistory.mockResolvedValue([makeHit('t-1', 'One'), makeHit('t-2', 'Two')]);
    mockSearchThreadRecall.mockResolvedValue(['t-3']);
    mockQuery.mockResolvedValue([
      {
        thread_id: 't-3',
        thread_title: 'Three',
        agent_id: 'universal',
        thread_slug_suffix: 's3',
        thread_updated_at: '2026-03-01T10:00:00Z',
        compaction_summary: null,
        snippet_content: 'three',
      },
    ]);

    const results = await recallPastChats('user-1', 'q', { limit: 2 });
    expect(results.length).toBe(2);
  });
});

describe('getThreadRecallContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when the thread is not owned/visible', async () => {
    mockQuery.mockResolvedValueOnce([]);
    const ctx = await getThreadRecallContext('t-1', 'user-1');
    expect(ctx).toBeNull();
  });

  it('prefers the compaction summary when present', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        title: 'Langer Chat',
        updated_at: '2026-04-01T10:00:00Z',
        compaction_summary: 'die Zusammenfassung',
      },
    ]);
    const ctx = await getThreadRecallContext('t-1', 'user-1');
    expect(ctx?.transcript).toBe('die Zusammenfassung');
    expect(mockQuery).toHaveBeenCalledTimes(1); // no message fetch needed
  });

  it('falls back to the last N messages in chronological order', async () => {
    mockQuery
      .mockResolvedValueOnce([
        { title: 'Chat', updated_at: '2026-04-01T10:00:00Z', compaction_summary: null },
      ])
      .mockResolvedValueOnce([
        { role: 'assistant', content: 'zweite Antwort' },
        { role: 'user', content: 'erste Frage' },
      ]);
    const ctx = await getThreadRecallContext('t-1', 'user-1');
    // rows come DESC from SQL; service reverses to chronological
    expect(ctx?.transcript).toBe('[user] erste Frage\n[assistant] zweite Antwort');
  });

  it('caps transcript length at maxChars', async () => {
    mockQuery.mockResolvedValueOnce([
      { title: 'Chat', updated_at: '2026-04-01T10:00:00Z', compaction_summary: 'X'.repeat(9000) },
    ]);
    const ctx = await getThreadRecallContext('t-1', 'user-1', { maxChars: 100 });
    expect(ctx?.transcript.length).toBe(100);
  });
});

describe('formatPastChatsBlock', () => {
  it('renders the German header, titles and de-DE dates', () => {
    const block = formatPastChatsBlock([makeHit('t-1', 'Newsletter Planung')]);
    expect(block).toContain('## RELEVANTE VERGANGENE GESPRÄCHE');
    expect(block).toContain('NICHT ZITIEREN');
    expect(block).toContain('„Newsletter Planung"');
    expect(block).toContain('Gespräch vom 01.04.2026');
  });

  it('marks earlier lookups as dated and asks for a fresh check (#5138)', () => {
    const block = formatPastChatsBlock([makeHit('t-1', 'A')]);
    expect(block).toContain('ist der Stand von damals');
    expect(block).toContain('sieh mit dem\npassenden Werkzeug erneut nach');
  });

  it('appends the deep-read section only when a transcript is supplied', () => {
    const without = formatPastChatsBlock([makeHit('t-1', 'A')]);
    expect(without).not.toContain('Vollständiger Verlauf');

    const withDeep = formatPastChatsBlock([makeHit('t-1', 'A')], {
      title: 'A',
      transcript: '[user] hallo',
    });
    expect(withDeep).toContain('Vollständiger Verlauf des relevantesten Gesprächs');
    expect(withDeep).toContain('[user] hallo');
  });
});

describe('recallOfficeDocuments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps subtypes to labels, per-subtype URLs and snippets (incl. boards)', async () => {
    mockSearchOfficeContent.mockResolvedValue([
      {
        id: 'd1',
        title: 'Klimastrategie',
        document_subtype: 'presentations',
        updated_at: '2026-04-01T10:00:00Z',
        content: '<ol><li>Ziele</li><li>Maßnahmen</li></ol>',
      },
      {
        id: 'b1',
        title: 'Kampagnen-Board',
        document_subtype: 'boards',
        updated_at: '2026-03-20T10:00:00Z',
        content: JSON.stringify({
          board_type: 'kanban',
          preview: { columns: [{ name: 'To Do' }], notes: [] },
        }),
      },
    ]);
    const docs = await recallOfficeDocuments('user-1', 'Klima', 5);
    expect(docs[0]).toMatchObject({
      id: 'd1',
      kind: 'Präsentation',
      subtype: 'presentations',
      url: '/office/d1',
    });
    expect(docs[0].snippet).toContain('Ziele');
    expect(docs[1]).toMatchObject({
      id: 'b1',
      kind: 'Board',
      subtype: 'boards',
      url: '/boards/b1',
    });
    expect(docs[1].snippet).toContain('To Do');
  });

  it('returns [] for an empty query without hitting the DB', async () => {
    const docs = await recallOfficeDocuments('user-1', '   ', 5);
    expect(docs).toEqual([]);
    expect(mockSearchOfficeContent).not.toHaveBeenCalled();
  });

  it('degrades to [] when the office search throws', async () => {
    mockSearchOfficeContent.mockRejectedValue(new Error('DB down'));
    const docs = await recallOfficeDocuments('user-1', 'Klima', 5);
    expect(docs).toEqual([]);
  });
});

describe('formatOfficeDocsBlock', () => {
  it('returns empty string when there are no docs', () => {
    expect(formatOfficeDocsBlock([])).toBe('');
  });

  it('renders a header and one line per item with kind + date', () => {
    const block = formatOfficeDocsBlock([
      {
        id: 'd1',
        title: 'Klimastrategie',
        subtype: 'presentations',
        kind: 'Präsentation',
        snippet: '',
        url: '/office/d1',
        updatedAt: '2026-04-01T10:00:00Z',
      },
    ]);
    expect(block).toContain('## RELEVANTE EIGENE INHALTE');
    expect(block).toContain('„Klimastrategie" (Präsentation, 01.04.2026)');
  });
});

describe('rerankRecall', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function makeOffice(id: string, title: string) {
    return {
      id,
      title,
      subtype: 'docs',
      kind: 'Dokument',
      snippet: `about ${title}`,
      url: `/office/${id}`,
      updatedAt: '2026-04-01T10:00:00Z',
    };
  }

  it('reorders across sources by rerank result and keeps top-N', async () => {
    // Rank office(index 2) first, then chat(index 0); drop the rest.
    mockRerankPipeline.mockResolvedValue({ rankedIndices: [2, 0], scores: new Map() });
    const chats = [makeHit('c1', 'One'), makeHit('c2', 'Two')];
    const office = [makeOffice('o1', 'Doc A')];
    const out = await rerankRecall('query', chats, office, 2);
    expect(out.officeDocs.map((d) => d.id)).toEqual(['o1']);
    expect(out.chats.map((c) => c.threadId)).toEqual(['c1']);
  });

  it('falls back to unranked order (truncated) when rerank throws', async () => {
    mockRerankPipeline.mockRejectedValue(new Error('rerank down'));
    const chats = [makeHit('c1', 'One'), makeHit('c2', 'Two')];
    const office = [makeOffice('o1', 'Doc A')];
    const out = await rerankRecall('query', chats, office, 2);
    expect(out.chats.map((c) => c.threadId)).toEqual(['c1', 'c2']);
    expect(out.officeDocs).toEqual([]);
  });

  it('skips rerank for a single candidate', async () => {
    const out = await rerankRecall('query', [makeHit('c1', 'One')], [], 3);
    expect(out.chats.map((c) => c.threadId)).toEqual(['c1']);
    expect(mockRerankPipeline).not.toHaveBeenCalled();
  });

  it('ranks reels alongside chats and office docs', async () => {
    // Candidate order is chats, then office, then reels → the reel is index 2.
    mockRerankPipeline.mockResolvedValue({ rankedIndices: [2, 0], scores: new Map() });
    const out = await rerankRecall(
      'query',
      [makeHit('c1', 'One')],
      [makeOffice('o1', 'Doc A')],
      2,
      [makeReel('r1', 'Windkraft-Reel')]
    );
    expect(out.reels.map((r) => r.id)).toEqual(['r1']);
    expect(out.chats.map((c) => c.threadId)).toEqual(['c1']);
    expect(out.officeDocs).toEqual([]);
  });

  it('defaults reels to [] when the caller passes none', async () => {
    const out = await rerankRecall('query', [makeHit('c1', 'One')], [], 3);
    expect(out.reels).toEqual([]);
  });
});

describe('formatReelsBlock', () => {
  it('returns empty string for no reels', () => {
    expect(formatReelsBlock([])).toBe('');
  });

  it('carries the transcript excerpt so a caption can be written from it', () => {
    const block = formatReelsBlock([makeReel('r1', 'Windkraft-Reel')]);
    expect(block).toContain('RELEVANTE EIGENE REELS');
    expect(block).toContain('KEINE QUELLEN, NICHT ZITIEREN');
    expect(block).toContain('„Windkraft-Reel"');
    expect(block).toContain('[00:00.0–00:02.5] Heute reden wir über Windkraft.');
  });

  it('notes a reel that has no subtitles instead of emitting a blank line', () => {
    const block = formatReelsBlock([{ ...makeReel('r1', 'Stumm'), snippet: '' }]);
    expect(block).toContain('(keine Untertitel vorhanden)');
  });
});

describe('formatSpaceContentBlock', () => {
  const empty = {
    documents: [],
    generators: [],
    notebooks: [],
    texts: [],
    templates: [],
    collaborative_documents: [],
    system_notebooks: [],
    system_agents: [],
    user_agents: [],
    canvas_templates: [],
    group_posts: [],
    recipes: [],
    system_recipes: [],
    schedule_polls: [],
  };

  it('names project notebooks with the id `notebooks` expects', () => {
    const block = formatSpaceContentBlock({
      ...empty,
      notebooks: [{ id: 'nb-1', name: 'Hintergrund Wärmeplanung' }],
    });
    expect(block).toContain('„Hintergrund Wärmeplanung" (id: nb-1)');
    expect(block).toContain('`notebooks` action="search"');
  });

  it('lists project files and marks the ones still being read in', () => {
    const block = formatSpaceContentBlock({
      ...empty,
      documents: [
        { id: 'd1', title: 'Förderbescheid.pdf', status: 'completed' },
        { id: 'd2', title: null, filename: 'Entwurf.docx', status: 'processing' },
      ],
    });
    expect(block).toContain('Dateien dieses Projekts:');
    expect(block).toContain('- „Förderbescheid.pdf"\n');
    expect(block).toContain('- „Entwurf.docx" (wird noch eingelesen)');
    expect(block).toContain('`dokumente_lesen`');
  });

  it('says a failed file will not arrive, instead of "still being read in"', () => {
    const block = formatSpaceContentBlock({
      ...empty,
      documents: [{ id: 'd3', title: 'Angebot.txt', status: 'failed' }],
    });
    expect(block).toContain('- „Angebot.txt" (konnte nicht eingelesen werden');
    expect(block).not.toContain('wird noch eingelesen');
  });

  it('adds no file section without project files', () => {
    expect(formatSpaceContentBlock({ ...empty })).not.toContain('Dateien dieses Projekts');
  });

  it('names project recipes with the catalog key `rezept_laden` expects', () => {
    const block = formatSpaceContentBlock({
      ...empty,
      recipes: [{ mention: 'pm-waermeplanung', title: 'Pressemitteilung Wärmeplanung' }],
    });
    expect(block).toContain('„Pressemitteilung Wärmeplanung" (Kennung: pm-waermeplanung)');
    expect(block).toContain('`rezept_laden`');
  });

  it('adds nothing when the project shares neither, or could not be read', () => {
    expect(formatSpaceContentBlock(empty)).toBe('');
    expect(formatSpaceContentBlock(null)).toBe('');
  });
});

describe('Temporärer Chat never enters recall', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sqlOf = (call: number): string => String(mockQuery.mock.calls[call]?.[0] ?? '');

  it('listRecentThreads and the hydration both exclude temporary threads', async () => {
    const { listRecentThreads } = await import('./pastChatRecallService.js');
    mockQuery.mockResolvedValueOnce([{ id: 't-1' }]).mockResolvedValueOnce([]);

    await listRecentThreads('user-1');

    expect(sqlOf(0)).toContain('is_temporary = false');
    expect(sqlOf(1)).toContain('t.is_temporary = false');
  });

  it('getThreadRecallContext does not deep-read a temporary thread', async () => {
    mockQuery.mockResolvedValueOnce([]);
    await getThreadRecallContext('t-1', 'user-1');
    expect(sqlOf(0)).toContain('is_temporary = false');
  });

  it('the Space scope lists no temporary thread, but a temporary chat keeps its Projekt scope', async () => {
    const { resolveSpaceThreadIds, getSpaceRecallScope } =
      await import('./pastChatRecallService.js');
    mockQuery.mockResolvedValueOnce([]);
    await resolveSpaceThreadIds('g-1', 'user-1');
    expect(sqlOf(0)).toContain('is_temporary = false');

    // getSpaceRecallScope looks up the CURRENT thread's Projekt — a temporary
    // chat filed in one must still recall inside it, not across all chats.
    mockQuery.mockReset();
    mockQuery
      .mockResolvedValueOnce([{ id: 'g-1', name: 'Kreisverband', is_member: false }])
      .mockResolvedValue([]);
    const scope = await getSpaceRecallScope('t-1', 'user-1');
    expect(sqlOf(0)).not.toContain('is_temporary');
    expect(scope).not.toBeNull();
    expect(scope?.spaceName).toBe('Kreisverband');
  });
});
