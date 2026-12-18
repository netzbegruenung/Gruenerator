import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The turn's contract in one sentence: it either hands over a finished document
 * or it returns `null` and lets the old `@deepresearch` path answer.
 *
 * Almost every case below is therefore about what happens when something goes
 * wrong. The budget is not this module's question at all: the caller books one
 * run for both engines and hands it back when neither delivered — see
 * `searchBranch.vitest.ts`.
 */

// Typed returns rather than bare `vi.fn()`: the forwarding mocks below hand
// their result straight back to the module under test, and an `any` there is an
// unsafe return the type-aware lint rules reject.
const runDeepAgentResearch = vi.fn<(...args: unknown[]) => Promise<unknown>>();
const createDocumentWithContent = vi.fn<(...args: unknown[]) => Promise<{ id: string }>>();
const recordRunDocument = vi.fn<(...args: unknown[]) => Promise<void>>();
let searchAvailable = true;
const envMock = {
  CORTECS_API_KEY: 'sk-test',
};

vi.mock('../../../config/env.js', () => ({ env: envMock }));
vi.mock('../../../services/research/deepAgent/index.js', () => ({
  runDeepAgentResearch: (...args: unknown[]) => runDeepAgentResearch(...args),
}));
// The registry writes through the real PostgresService, which boots and migrates
// whatever database answers on localhost:5432 (#3552).
vi.mock('../../../services/research/deepAgent/runRegistry.js', () => ({
  recordRunDocument: (...args: unknown[]) => recordRunDocument(...args),
}));
vi.mock('../../../services/docs/DocGenerationService.js', () => ({
  createDocumentWithContent: (...args: unknown[]) => createDocumentWithContent(...args),
}));
vi.mock('../../../services/search/web/webSearch.js', () => ({
  canWebSearch: () => searchAvailable,
}));
const { runDeepAgentTurn } = await import('./deepAgentTurn.js');

function makeSse() {
  const sent: { event: string; payload: unknown }[] = [];
  return {
    sent,
    send: (event: string, payload: unknown) => sent.push({ event, payload }),
    sendRaw: () => {},
    // sendChatWarning checks this before writing; a double without it throws
    // where production would simply have emitted the warning.
    isEnded: () => false,
    events: () => sent.map((s) => s.event),
    payloadOf: (event: string) => sent.find((s) => s.event === event)?.payload,
  };
}

const STATE = {
  searchQuery: 'Wiens Klimaziel 2040',
  userLocale: 'de-AT',
  agentConfig: { userId: 'user-1' },
};

const GOOD_RESULT = {
  markdown: `# Bericht\n\n${'Text. '.repeat(100)}\n\n## Quellen\n\n1. A — https://a.example`,
  title: 'Bericht',
  threadId: 'thread-7',
  summary: 'Wien will 2040 klimaneutral sein.',
  partial: false,
  sources: [{ url: 'https://a.example', title: 'A' }],
};

// The two casts are the boundary of the test double: `STATE` is the handful of
// fields this turn reads out of a ChatGraphState with dozens, and `makeSse` is a
// recording stand-in for the writer. Naming the full types here would assert
// nothing extra and would have to be rewritten on every unrelated state change.
const run = (sse: ReturnType<typeof makeSse>, state: object = STATE) =>
  runDeepAgentTurn({
    state: state as unknown as Parameters<typeof runDeepAgentTurn>[0]['state'],
    sse: sse as unknown as Parameters<typeof runDeepAgentTurn>[0]['sse'],
  });

/** Unwraps a served patch, failing loudly on `null` — which would otherwise
 *  slip past a `toBeTruthy` on one of its fields further down. */
async function runServed(sse: ReturnType<typeof makeSse>, state: object = STATE) {
  const patch = await run(sse, state);
  if (!patch) throw new Error('erwartet: ein Zustands-Patch, war: null');
  return patch;
}

beforeEach(() => {
  vi.clearAllMocks();
  envMock.CORTECS_API_KEY = 'sk-test';
  searchAvailable = true;
  createDocumentWithContent.mockResolvedValue({ id: 'doc-42' });
  runDeepAgentResearch.mockResolvedValue(GOOD_RESULT);
});

describe('gates — each one falls through to the old path', () => {
  it('does nothing without a Cortecs key, and stays silent doing it', async () => {
    envMock.CORTECS_API_KEY = '';
    const sse = makeSse();

    expect(await run(sse)).toBeNull();
    expect(runDeepAgentResearch).not.toHaveBeenCalled();
    // The old path is about to answer — a gate must not narrate its own absence.
    expect(sse.sent).toHaveLength(0);
  });

  it('does nothing without a web search engine', async () => {
    searchAvailable = false;
    expect(await run(makeSse())).toBeNull();
    expect(runDeepAgentResearch).not.toHaveBeenCalled();
  });

  it('does nothing without a question', async () => {
    expect(await run(makeSse(), { ...STATE, searchQuery: '   ' })).toBeNull();
    expect(runDeepAgentResearch).not.toHaveBeenCalled();
  });

  it('does nothing without a userId, since the run could not be metered', async () => {
    expect(await run(makeSse(), { ...STATE, agentConfig: {} })).toBeNull();
    expect(runDeepAgentResearch).not.toHaveBeenCalled();
  });

  it('stays handed-over on a failed run — nothing was charged, so allowance remains', async () => {
    runDeepAgentResearch.mockResolvedValue(null);

    expect(await run(makeSse())).toBeNull();
  });
});

describe('success', () => {
  it('files the report, links it, and returns only a summary', async () => {
    const sse = makeSse();

    const patch = await runServed(sse);

    expect(createDocumentWithContent).toHaveBeenCalledOnce();
    const [title, markdown, subtype, userId] = createDocumentWithContent.mock.calls[0];
    expect(title).toBe('Bericht');
    expect(markdown).toContain('## Quellen');
    expect(subtype).toBe('docs');
    expect(userId).toBe('user-1');
    expect(recordRunDocument).toHaveBeenCalledWith('thread-7', 'doc-42');

    expect(patch.deepResearchAnswer).toBe('Wien will 2040 klimaneutral sein.');
    expect(sse.payloadOf('document_created')).toMatchObject({
      documentId: 'doc-42',
      url: '/office/doc-42',
    });
  });

  it('announces the wait in the chat itself before any work starts', async () => {
    const sse = makeSse();

    await run(sse);

    // The first thing the user sees must be prose, not a progress event: this
    // turn is silent for minutes otherwise. No fixed duration (#6697): logged
    // runs finished in ~80s, so a named number was a lie in both directions.
    expect(sse.sent[0]?.event).toBe('text_delta');
    expect(String((sse.sent[0]?.payload as { text: string }).text)).toContain(
      'Das kann eine Weile dauern'
    );
    expect(sse.events()).toContain('research_log_start');
  });

  it('strips mention artifacts from the question before announcing it', async () => {
    const sse = makeSse();

    await run(sse, {
      ...STATE,
      searchQuery: '@[Tiefenrecherche](tool:deepresearch) Wie hat sich Windenergie entwickelt?',
    });

    const text = String((sse.sent[0]?.payload as { text: string }).text);
    expect(text).not.toContain('Tiefenrecherche');
    expect(text).not.toContain('deepresearch');
    expect(text).toContain('Wie hat sich Windenergie entwickelt?');

    const logStart = sse.payloadOf('research_log_start') as { title: string };
    expect(logStart.title).not.toContain('Tiefenrecherche');
    expect(logStart.title).toBe('Recherche: Wie hat sich Windenergie entwickelt?');
  });

  it('strips hand-typed @mention forms from the question', async () => {
    const sse = makeSse();

    await run(sse, {
      ...STATE,
      searchQuery: '@Tiefenrecherche Wie hat sich Windenergie entwickelt?',
    });

    const text = String((sse.sent[0]?.payload as { text: string }).text);
    expect(text).not.toContain('@Tiefenrecherche');
    expect(text).toContain('Wie hat sich Windenergie entwickelt?');
  });

  it('strips @mention labels with umlauts without leaving a fragment', async () => {
    const sse = makeSse();

    await run(sse, {
      ...STATE,
      searchQuery: '@Grünerator Wie hat sich Windenergie entwickelt?',
    });

    const text = String((sse.sent[0]?.payload as { text: string }).text);
    expect(text).not.toContain('Grünerator');
    expect(text).not.toContain('ünerator');
    expect(text).toContain('Wie hat sich Windenergie entwickelt?');
  });

  it('closes the sidebar log with the document link', async () => {
    const sse = makeSse();

    await run(sse);

    const updates = sse.sent.filter((s) => s.event === 'research_log_update');
    expect(updates.at(-1)?.payload).toMatchObject({
      status: 'done',
      documentUrl: '/office/doc-42',
    });
  });

  it('marks a partial report in the chat message', async () => {
    runDeepAgentResearch.mockResolvedValue({ ...GOOD_RESULT, partial: true });

    const patch = await runServed(makeSse());

    expect(patch.deepResearchAnswer).toContain('Zwischenstand');
  });

  it('passes the Austrian locale through to the agent', async () => {
    await run(makeSse());
    expect(runDeepAgentResearch.mock.calls[0][0]).toMatchObject({ locale: 'de-AT' });
  });

  /**
   * The notebook scope is the whole access story: what the turn does not put in
   * is what the agent cannot reach. Personal notebooks arrive as document ids
   * the controller already checked ownership for — nothing is resolved here.
   */
  it('hands the agent the notebooks this turn already had in hand', async () => {
    await run(makeSse(), {
      ...STATE,
      notebookCollectionIds: ['hamburg'],
      notebookDocumentIds: ['d1'],
    });

    const params = runDeepAgentResearch.mock.calls[0][0] as {
      notebookScope?: {
        mentionedCollections: string[];
        documentIds: string[];
        userId: string;
        corpora: { id: string }[];
      };
    };
    expect(params.notebookScope).toMatchObject({
      mentionedCollections: ['hamburg'],
      documentIds: ['d1'],
      userId: 'user-1',
    });
    // Der Turn ist de-AT, also gehört kein deutsches Landesverbands-Korpus dazu.
    const ids = params.notebookScope?.corpora.map((c) => c.id) ?? [];
    expect(ids).toContain('oesterreich-notebook');
    expect(ids).not.toContain('berlin-notebook');
  });
});

describe('failure', () => {
  // No warning of its own: the caller answers a null with the one
  // "unavailable" message, so a warning here would say it twice.
  it('returns null when the run yields no report', async () => {
    runDeepAgentResearch.mockResolvedValue(null);
    const sse = makeSse();

    expect(await run(sse)).toBeNull();
    expect(createDocumentWithContent).not.toHaveBeenCalled();
    expect(sse.events()).not.toContain('warning');
  });

  it('returns null when the agent throws', async () => {
    runDeepAgentResearch.mockRejectedValue(new Error('boom'));

    expect(await run(makeSse())).toBeNull();
  });

  it('returns null when the document cannot be created', async () => {
    createDocumentWithContent.mockRejectedValue(new Error('db down'));
    const sse = makeSse();

    expect(await run(sse)).toBeNull();
    expect(sse.events()).not.toContain('warning');
  });
});
