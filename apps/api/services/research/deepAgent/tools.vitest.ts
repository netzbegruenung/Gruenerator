import { type ToolSet } from 'ai';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The point of these tests is the failure policy, not the happy path: a tool
 * that throws ends the agent's turn, so every failed search must come back as
 * prose instead. Which engine answers is the facade's business and tested in
 * `services/search/web/webSearch.vitest.ts`; here the facade is one call that
 * either answers or throws.
 */

// Typed returns rather than bare `vi.fn()`: the forwarding mocks below hand
// their result straight back to the module under test, and an `any` there is an
// unsafe return the type-aware lint rules reject.
const webSearch = vi.fn<(req: Record<string, unknown>) => Promise<unknown>>();
const canWebSearch = vi.fn<(req: Record<string, unknown>) => boolean>();
const validateUrlForFetch = vi.fn<(url: string) => Promise<unknown>>();
const crawlAndDistill = vi.fn<(...args: unknown[]) => Promise<unknown>>();

vi.mock('../../search/web/webSearch.js', () => ({
  webSearch: (req: Record<string, unknown>) => webSearch(req),
  canWebSearch: (req: Record<string, unknown>) => canWebSearch(req),
}));
vi.mock('../../../utils/validation/urlSecurity.js', () => ({
  validateUrlForFetch: (url: string) => validateUrlForFetch(url),
}));
vi.mock('../../search/CrawlingService.js', () => ({
  crawlAndDistill: (...args: unknown[]) => crawlAndDistill(...args),
}));

const { createResearchTools, toolsFor, SUBAGENT_TOOLSETS, LEAD_ONLY_TOOLS } =
  await import('./tools.js');
const { createBudget } = await import('./types.js');

/** A facade answer with the given hits. */
function answer(...hits: { url: string; title?: string; content?: string }[]) {
  return {
    provider: 'staan',
    hits: hits.map((h) => ({
      url: h.url,
      title: h.title ?? 'Titel',
      content: h.content ?? 'Inhalt',
      fullText: null,
      date: null,
    })),
  };
}

interface RunnableTool {
  invoke: (input: unknown) => Promise<string>;
}

/** The AI SDK tool as the tests drive it: input in, string out. */
function runnable(tools: ToolSet, name: string): RunnableTool {
  const found = tools[name];
  if (!found?.execute) throw new Error(`tool ${name} missing`);
  const execute = found.execute;
  return {
    invoke: async (input) =>
      (await execute(input as never, { toolCallId: 't', messages: [] } as never)) as string,
  };
}

function setup(overrides: { softDeadlineAt?: number } = {}) {
  const ctx = {
    budget: { ...createBudget(Date.now()), ...overrides },
    locale: 'de-DE' as const,
    sources: new Map<string, { url: string; title: string }>(),
    onStep: vi.fn(),
  };
  const tools = createResearchTools(ctx);
  return {
    ctx,
    webSuche: runnable(tools, 'web_suche'),
    tiefenSuche: runnable(tools, 'tiefen_suche'),
    seiteLesen: runnable(tools, 'seite_lesen'),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  canWebSearch.mockReturnValue(true);
});

describe('web_suche', () => {
  it('lists the hits and remembers them as sources', async () => {
    webSearch.mockResolvedValue(answer({ url: 'https://a.example', title: 'A' }));
    const { webSuche, ctx } = setup();

    const out = await webSuche.invoke({ query: 'Wien Klimaziel' });

    expect(out).toContain('https://a.example');
    expect(ctx.sources.get('https://a.example')?.title).toBe('A');
    expect(webSearch.mock.calls[0]?.[0]).toMatchObject({
      query: 'Wien Klimaziel',
      locale: 'de-DE',
    });
  });

  it('returns prose — never throws — when the search fails twice', async () => {
    webSearch.mockRejectedValue(new Error('kaputt'));
    const { webSuche } = setup();

    await expect(webSuche.invoke({ query: 'Wien' })).resolves.toContain('fehlgeschlagen');
  });

  it('retries once, so one blip does not lose the sub-question', async () => {
    webSearch
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(answer({ url: 'https://a.example' }));
    const { webSuche } = setup();

    const out = await webSuche.invoke({ query: 'Wien' });

    expect(webSearch).toHaveBeenCalledTimes(2);
    expect(out).toContain('a.example');
  });

  it('tells the agent to skip the sub-question when both attempts fail', async () => {
    webSearch.mockRejectedValue(new Error('tot'));
    const { webSuche, ctx } = setup();

    const out = await webSuche.invoke({ query: 'Wien' });

    expect(out).toContain('Überspringe');
    expect(ctx.onStep).toHaveBeenCalledWith('Suche: Wien', 'failed');
  });

  it('starts no second attempt once the run is aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const { webSuche, ctx } = setup();
    (ctx as { signal?: AbortSignal }).signal = controller.signal;

    const out = await webSuche.invoke({ query: 'Wien' });

    expect(webSearch).not.toHaveBeenCalled();
    expect(out).toContain('Überspringe');
  });

  it('refunds the search unit when no engine can serve it — nothing was asked of anyone', async () => {
    canWebSearch.mockReturnValue(false);
    const { webSuche, ctx } = setup();
    const before = ctx.budget.searchesLeft;

    const out = await webSuche.invoke({ query: 'Wien' });

    expect(out).toContain('Keine Suchmaschine');
    expect(ctx.budget.searchesLeft).toBe(before);
    expect(webSearch).not.toHaveBeenCalled();
  });

  it('refuses once the search budget is spent, without calling any engine', async () => {
    const { webSuche, ctx } = setup();
    ctx.budget.searchesLeft = 0;

    const out = await webSuche.invoke({ query: 'Wien' });

    expect(out).toContain('Suchbudget aufgebraucht');
    expect(webSearch).not.toHaveBeenCalled();
  });

  it('refuses once the soft deadline has passed, telling the agent to write', async () => {
    const { webSuche } = setup({ softDeadlineAt: Date.now() - 1 });

    const out = await webSuche.invoke({ query: 'Wien' });

    expect(out).toContain('Zeitbudget aufgebraucht');
    expect(webSearch).not.toHaveBeenCalled();
  });
});

/**
 * The only genuinely expensive call in the run, so the tests here are about the
 * meter rather than the results: a `deep` call that slips past its own budget,
 * or one that is charged for a request that never happened, costs real money.
 */
describe('tiefen_suche', () => {
  it('spends exactly one deep call and asks at deep depth', async () => {
    webSearch.mockResolvedValue(answer({ url: 'https://a.example' }));
    const { tiefenSuche, ctx } = setup();
    const before = ctx.budget.deepSearchesLeft;

    const out = await tiefenSuche.invoke({ frage: 'Wie ambitioniert ist Wiens Klimaziel?' });

    expect(webSearch).toHaveBeenCalledTimes(1);
    expect(webSearch.mock.calls[0]?.[0]).toMatchObject({ depth: 'deep' });
    expect(ctx.budget.deepSearchesLeft).toBe(before - 1);
    expect(out).toContain('a.example');
    expect(ctx.sources.has('https://a.example')).toBe(true);
  });

  it('never touches the cheap search budget', async () => {
    webSearch.mockResolvedValue(answer());
    const { tiefenSuche, ctx } = setup();
    const cheap = ctx.budget.searchesLeft;

    await tiefenSuche.invoke({ frage: 'Wien' });

    expect(ctx.budget.searchesLeft).toBe(cheap);
  });

  it('refuses once the deep budget is spent, without paying again', async () => {
    const { tiefenSuche, ctx } = setup();
    ctx.budget.deepSearchesLeft = 0;

    const out = await tiefenSuche.invoke({ frage: 'Wien' });

    expect(out).toContain('Tiefensuchen aufgebraucht');
    expect(webSearch).not.toHaveBeenCalled();
  });

  it('refuses once the soft deadline has passed, before spending anything', async () => {
    const { tiefenSuche, ctx } = setup({ softDeadlineAt: Date.now() - 1 });
    const before = ctx.budget.deepSearchesLeft;

    const out = await tiefenSuche.invoke({ frage: 'Wien' });

    expect(out).toContain('Zeitbudget aufgebraucht');
    expect(webSearch).not.toHaveBeenCalled();
    expect(ctx.budget.deepSearchesLeft).toBe(before);
  });

  it('points at web_suche instead of throwing when no engine can go deep', async () => {
    canWebSearch.mockReturnValue(false);
    const { tiefenSuche, ctx } = setup();
    const before = ctx.budget.deepSearchesLeft;

    const out = await tiefenSuche.invoke({ frage: 'Wien' });

    expect(out).toContain('web_suche');
    // Nothing was asked for, so nothing may be charged.
    expect(ctx.budget.deepSearchesLeft).toBe(before);
  });

  it('returns prose — never throws — when the deep call fails', async () => {
    webSearch.mockRejectedValue(new Error('timeout'));
    const { tiefenSuche, ctx } = setup();

    await expect(tiefenSuche.invoke({ frage: 'Wien' })).resolves.toContain('fehlgeschlagen');
    // The call was made, so it counts.
    expect(ctx.budget.deepSearchesLeft).toBe(createBudget(Date.now()).deepSearchesLeft - 1);
  });

  it('marks the step failed so the sidebar does not hang on "running"', async () => {
    webSearch.mockRejectedValue(new Error('timeout'));
    const { tiefenSuche, ctx } = setup();

    await tiefenSuche.invoke({ frage: 'Wien' });

    expect(ctx.onStep).toHaveBeenCalledWith(expect.stringContaining('Tiefensuche'), 'failed');
  });
});

describe('seite_lesen', () => {
  it('rejects an SSRF-invalid URL without ever reaching the crawler', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: false, error: 'private address' });
    const { seiteLesen, ctx } = setup();

    const out = await seiteLesen.invoke({ url: 'http://169.254.169.254/' });

    expect(out).toContain('nicht erlaubt');
    expect(crawlAndDistill).not.toHaveBeenCalled();
    // The refusal must not cost the run one of its crawls.
    expect(ctx.budget.crawlsLeft).toBe(createBudget(Date.now()).crawlsLeft);
  });

  it('returns the distilled page content on success', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: true, url: new URL('https://ok.example/x') });
    crawlAndDistill.mockResolvedValue([
      { url: 'https://ok.example/x', title: 'Seite', content: 'Der Inhalt', crawled: true },
    ]);
    const { seiteLesen, ctx } = setup();

    const out = await seiteLesen.invoke({ url: 'https://ok.example/x' });

    expect(out).toContain('Der Inhalt');
    expect(ctx.sources.has('https://ok.example/x')).toBe(true);
  });

  it('reports an unreadable page as prose and suggests another source', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: true, url: new URL('https://ok.example/x') });
    crawlAndDistill.mockResolvedValue([{ url: 'https://ok.example/x', crawled: false }]);
    const { seiteLesen } = setup();

    const out = await seiteLesen.invoke({ url: 'https://ok.example/x' });

    expect(out).toContain('nicht lesbar');
  });

  it('returns prose — never throws — when the crawler itself blows up', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: true, url: new URL('https://ok.example/x') });
    crawlAndDistill.mockRejectedValue(new Error('boom'));
    const { seiteLesen } = setup();

    await expect(seiteLesen.invoke({ url: 'https://ok.example/x' })).resolves.toContain(
      'nicht lesbar'
    );
  });

  it('retries a page that failed once, before giving up on it', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: true, url: new URL('https://ok.example/x') });
    crawlAndDistill
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce([
        { url: 'https://ok.example/x', title: 'Seite', content: 'Der Inhalt', crawled: true },
      ]);
    const { seiteLesen, ctx } = setup();
    const before = ctx.budget.crawlsLeft;

    const out = await seiteLesen.invoke({ url: 'https://ok.example/x' });

    expect(crawlAndDistill).toHaveBeenCalledTimes(2);
    expect(out).toContain('Der Inhalt');
    // One page read, one unit spent — the retry is part of the same read.
    expect(ctx.budget.crawlsLeft).toBe(before - 1);
  });

  it('refunds a failed crawl, so a run of 503s does not spend the reading allowance on nothing', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: true, url: new URL('https://ok.example/x') });
    crawlAndDistill.mockRejectedValue(new Error('503'));
    const { seiteLesen, ctx } = setup();
    const before = ctx.budget.crawlsLeft;

    await seiteLesen.invoke({ url: 'https://ok.example/x' });

    expect(ctx.budget.crawlsLeft).toBe(before);
    expect(ctx.budget.crawlRefundsLeft).toBe(createBudget(Date.now()).crawlRefundsLeft - 1);
  });

  it('also refunds a page that came back unreadable', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: true, url: new URL('https://ok.example/x') });
    crawlAndDistill.mockResolvedValue([{ url: 'https://ok.example/x', crawled: false }]);
    const { seiteLesen, ctx } = setup();
    const before = ctx.budget.crawlsLeft;

    await seiteLesen.invoke({ url: 'https://ok.example/x' });

    expect(ctx.budget.crawlsLeft).toBe(before);
  });

  it('stops refunding once the refund cap is spent — failures then cost the run again', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: true, url: new URL('https://ok.example/x') });
    crawlAndDistill.mockRejectedValue(new Error('503'));
    const { seiteLesen, ctx } = setup();
    ctx.budget.crawlRefundsLeft = 0;
    const before = ctx.budget.crawlsLeft;

    await seiteLesen.invoke({ url: 'https://ok.example/x' });

    expect(ctx.budget.crawlsLeft).toBe(before - 1);
  });

  it('a successful read never touches the refund pool', async () => {
    validateUrlForFetch.mockResolvedValue({ isValid: true, url: new URL('https://ok.example/x') });
    crawlAndDistill.mockResolvedValue([
      { url: 'https://ok.example/x', title: 'Seite', content: 'Der Inhalt', crawled: true },
    ]);
    const { seiteLesen, ctx } = setup();

    await seiteLesen.invoke({ url: 'https://ok.example/x' });

    expect(ctx.budget.crawlRefundsLeft).toBe(createBudget(Date.now()).crawlRefundsLeft);
  });
});

/**
 * Caps that look like cost controls and bound nothing: the engine returns the
 * long text whether we keep it or throw it away, so a short cut only ever
 * capped how much the agent could learn per call. The chat path made the same
 * mistake with a flat 300-char snippet until #2227.
 */
describe('what a search is allowed to bring back', () => {
  /** A hit whose text is far longer than any cap under test. Filler that
   *  appears nowhere else in the output — 'x' would also match "example". */
  const longHit = { url: 'https://a.example', title: 'Lang', content: 'y'.repeat(4000) };

  it('keeps far more of a hit than the old 400 characters', async () => {
    webSearch.mockResolvedValue(answer(longHit));
    const { webSuche } = setup();

    const out = await webSuche.invoke({ query: 'Wien Klimaziel' });

    expect(out.match(/y+/)?.[0].length).toBe(1200);
  });

  it('keeps even more of a deep hit — the expensive call, and the worst place to truncate', async () => {
    webSearch.mockResolvedValue(answer(longHit));
    const { tiefenSuche } = setup();

    const out = await tiefenSuche.invoke({ frage: 'Wie steht Wien zum Klimaziel 2040?' });

    expect(out.match(/y+/)?.[0].length).toBe(1500);
  });

  it('lets a search ask for twenty hits', async () => {
    webSearch.mockResolvedValue(answer());
    const { webSuche } = setup();

    await webSuche.invoke({ query: 'Wien', maxResults: 20 });

    expect(webSearch).toHaveBeenCalledWith(expect.objectContaining({ maxResults: 20 }));
  });

  it('asks for eight hits when the model names no count', async () => {
    webSearch.mockResolvedValue(answer());
    const { webSuche } = setup();

    await webSuche.invoke({ query: 'Wien' });

    expect(webSearch).toHaveBeenCalledWith(expect.objectContaining({ maxResults: 8 }));
  });

  it('still clamps a nonsensical request', async () => {
    webSearch.mockResolvedValue(answer());
    const { webSuche } = setup();

    await webSuche.invoke({ query: 'Wien', maxResults: 500 });

    expect(webSearch).toHaveBeenCalledWith(expect.objectContaining({ maxResults: 20 }));
  });
});

describe('subagent toolsets', () => {
  /**
   * Built from the REAL tool list, not a hand-written one — the guard below is
   * only worth anything if it sees every tool the agent actually has.
   */
  const leadTools = createResearchTools({
    budget: createBudget(Date.now()),
    locale: 'de-DE' as const,
    sources: new Map(),
    onStep: vi.fn(),
    notebooks: {
      corpora: [{ id: 'nb', title: 'Notebook', description: 'Beschlüsse', collections: ['nb'] }],
      mentionedCollections: [],
      documentIds: [],
      userId: 'u1',
    },
  } as never);
  const leadNames = Object.keys(leadTools);

  it('gives the web researcher no way into the corpora', () => {
    const names = Object.keys(toolsFor(leadTools, 'web-recherche'));

    expect(names).toEqual(['web_suche', 'seite_lesen']);
  });

  it('gives the programme researcher no way into the open web', () => {
    // The point of the split: a question about the party's own resolutions
    // cannot be answered out of a newspaper by accident.
    const names = Object.keys(toolsFor(leadTools, 'programm-recherche'));

    expect(names).toContain('notebook_suche');
    expect(names).not.toContain('web_suche');
  });

  it('keeps the deep tier with the lead', () => {
    // The `deep` tier, two calls for the whole run. Since delegation is
    // concurrent, several workers would race for them — the cap holds either
    // way, but which sub-question gets them should be a decision, not a race.
    for (const subagent of Object.keys(SUBAGENT_TOOLSETS) as (keyof typeof SUBAGENT_TOOLSETS)[]) {
      expect(Object.keys(toolsFor(leadTools, subagent))).not.toContain('tiefen_suche');
    }
    expect(leadNames).toContain('tiefen_suche');
  });

  /**
   * The price of allow-lists: a new tool reaches nobody unless someone says
   * where it goes. This turns that omission into a failing test rather than a
   * tool that silently exists for the lead alone.
   */
  it('leaves no tool unassigned', () => {
    const assigned = new Set<string>([
      ...Object.values(SUBAGENT_TOOLSETS).flat(),
      ...LEAD_ONLY_TOOLS,
    ]);

    expect(leadNames.filter((name) => !assigned.has(name))).toEqual([]);
  });

  it('names no tool that does not exist', () => {
    const known = new Set(leadNames);
    const named = [...new Set([...Object.values(SUBAGENT_TOOLSETS).flat(), ...LEAD_ONLY_TOOLS])];

    expect(named.filter((name) => !known.has(name))).toEqual([]);
  });
});
