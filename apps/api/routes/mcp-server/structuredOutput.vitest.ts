/**
 * The declared `outputSchema` and what a tool actually returns must agree: once
 * a tool carries a schema, the SDK validates every SUCCESSFUL return against it
 * and turns a mismatch into `-32602 Output validation error`. The empty-result
 * branch is the one that gets forgotten, so it is tested first.
 */
import { McpServer } from '@modelcontextprotocol/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const executeDirectSearch = vi.fn();
const executeDirectExamplesSearch = vi.fn();
const executeDirectPressemitteilungExamples = vi.fn();

vi.mock('../chat/agents/directSearchExecutors.js', () => ({
  executeDirectSearch: (...a: unknown[]) => executeDirectSearch(...a),
  executeDirectExamplesSearch: (...a: unknown[]) => executeDirectExamplesSearch(...a),
  executeDirectPressemitteilungExamples: (...a: unknown[]) =>
    executeDirectPressemitteilungExamples(...a),
}));

vi.mock('../chat/agents/personalDataTools.js', () => ({
  makeBoardsTasksTool: () => ({}),
  makeDocumentsTool: () => ({}),
  makeFindContentTool: () => ({}),
  makeGroupsTool: () => ({}),
  makeMediaTool: () => ({}),
  makeNotebooksTool: () => ({}),
}));

vi.mock('../chat/services/intentExecutionService.js', () => ({
  runBoardGeneration: vi.fn(),
  runDocGeneration: vi.fn(),
}));

vi.mock('../../services/notebook/NotebookQAService.js', () => ({ notebookQAService: {} }));
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {},
}));
vi.mock('../../services/user/ProfileService.js', () => ({ getProfileService: () => ({}) }));
vi.mock('../../services/monitor/UmfragenService.js', () => ({ lookupUmfragen: vi.fn() }));
vi.mock('./mcpMutations.js', () => ({
  addCardDirect: vi.fn(),
  createGroupDirect: vi.fn(),
  joinGroupDirect: vi.fn(),
  shareDocToGroupMcp: vi.fn(),
}));
vi.mock('./chatToolBridge.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./chatToolBridge.js')>()),
  registerAiTool: vi.fn(),
}));

const searchPassages = vi.fn();
vi.mock('./passageSearch.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./passageSearch.js')>()),
  searchPassages: (...a: unknown[]) => searchPassages(...a),
}));

const getMergedFilters = vi.fn();
vi.mock('../research/researchController.js', () => ({
  getMergedFilters: (...a: unknown[]) => getMergedFilters(...a),
}));

const loadNotebookDocs = vi.fn();
vi.mock('../../services/notebook/notebookFacets.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/notebook/notebookFacets.js')>()),
  loadNotebookDocs: (...a: unknown[]) => loadNotebookDocs(...a),
}));
const checkNotebookAccess = vi.fn();
vi.mock('../../services/notebook/notebookAccess.js', () => ({
  checkNotebookAccess: (...a: unknown[]) => checkNotebookAccess(...a),
}));
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: () => ({}) }));

const { buildAuthenticatedMcpServer, renderNotebookAnswer } = await import('./serverFactory.js');

type Handler = (args: Record<string, unknown>) => Promise<{
  structuredContent?: Record<string, unknown>;
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}>;

/** Only the raw-shape form is registered here; `z.object(shape)` below relies on it. */
interface Registered {
  outputSchema?: unknown;
}

function buildTools(scopes: string[] = ['search']) {
  const tools = new Map<string, { handler: Handler; config: Registered }>();
  const spy = vi.spyOn(McpServer.prototype, 'registerTool').mockImplementation(function (
    this: unknown,
    name: string,
    config: Registered,
    cb: unknown
  ) {
    tools.set(name, { handler: cb as Handler, config });
    return {} as never;
  });
  buildAuthenticatedMcpServer({
    userId: 'user-1',
    scopes: new Set(scopes),
    userLocale: 'de-DE',
    req: {} as never,
  });
  spy.mockRestore();
  return tools;
}

/** What the SDK does before it lets a result out: normalizeObjectSchema + parse. */
async function callAndValidate(
  name: string,
  args: Record<string, unknown>,
  scopes: string[] = ['search']
) {
  const entry = buildTools(scopes).get(name);
  if (!entry) throw new Error(`${name} nicht registriert`);
  const result = await entry.handler(args);
  if (result.isError) return result;
  const shape = entry.config.outputSchema as z.ZodRawShape | undefined;
  if (!shape) throw new Error(`${name} hat kein outputSchema`);
  expect(result.structuredContent, `${name} liefert kein structuredContent`).toBeDefined();
  const parsed = z.object(shape).safeParse(result.structuredContent);
  if (!parsed.success) {
    throw new Error(`structuredContent verletzt das outputSchema: ${parsed.error.message}`);
  }
  return result;
}

beforeEach(() => {
  executeDirectSearch.mockReset();
  searchPassages.mockReset();
  executeDirectExamplesSearch.mockReset();
  executeDirectPressemitteilungExamples.mockReset();
  getMergedFilters.mockReset();
  loadNotebookDocs.mockReset();
  checkNotebookAccess.mockReset();
});

function hit(over: Record<string, unknown> = {}) {
  return {
    ref: 'abc123',
    rank: 1,
    title: 'Grundsatzprogramm',
    url: 'https://gruene.de/programm',
    collection: 'deutschland',
    notebookId: 'deutschland',
    sourceId: 'https://gruene.de/programm',
    page: 12,
    charStart: 300,
    charEnd: 1700,
    date: '2024-11-01',
    contentType: 'Programm',
    publisher: null,
    score: 0.912,
    relevance: 'Sehr hoch',
    matched: true,
    excerpt: 'Auszug.',
    ...over,
  };
}

function passages(results: unknown[], unavailable: unknown[] = [], targets = ['deutschland']) {
  return { query: 'Klima', targets, resultsCount: results.length, results, unavailable };
}

describe('gruenerator_search', () => {
  it('erfüllt das Schema und trägt ref, sourceId und Fundstelle', async () => {
    searchPassages.mockResolvedValue(passages([hit()]));
    const result = await callAndValidate('gruenerator_search', {
      query: 'Klima',
      collection: 'deutschland',
      limit: 5,
    });
    const first = (result.structuredContent as { results: Array<{ ref: string }> }).results[0];
    expect(first?.ref).toBeTruthy();
    expect(result.content[0]?.text).toContain('ref: abc123');
    expect(result.content[0]?.text).toContain('sourceId: https://gruene.de/programm');
    expect(result.content[0]?.text).toContain('S. 12');
    expect(result.structuredContent).toMatchObject({ collection: 'deutschland' });
  });

  it('liefert auch ohne Treffer structuredContent — sonst kippt die Antwort in -32602', async () => {
    searchPassages.mockResolvedValue(passages([]));
    const result = await callAndValidate('gruenerator_search', {
      query: 'Klima',
      collection: 'deutschland',
      limit: 5,
    });
    expect(result.structuredContent).toMatchObject({ resultsCount: 0, results: [] });
    expect(result.content[0]?.text).toBe('Keine Treffer.');
  });

  it('durchsucht collections und notebookIds in einem Aufruf', async () => {
    searchPassages.mockResolvedValue(passages([hit()], [], ['deutschland', 'bayern', 'nb-1']));
    await callAndValidate('gruenerator_search', {
      query: 'Klima',
      collection: 'deutschland',
      collections: ['deutschland', 'bayern'],
      notebookIds: ['nb-1'],
      limit: 5,
    });
    expect(searchPassages.mock.calls[0][0]).toMatchObject({
      targets: ['deutschland', 'bayern', 'nb-1'],
      // Ohne content:read keine Person — ein Notebook-Ziel wird abgewiesen.
      userId: null,
    });
  });

  it('meldet ein ausgefallenes Ziel, statt es als „keine Treffer" zu tarnen', async () => {
    searchPassages.mockResolvedValue(
      passages(
        [hit()],
        [{ target: 'bundestag-dip', reason: 'Bundestag-Quelle nicht erreichbar.' }],
        ['deutschland', 'bundestag-dip']
      )
    );
    const result = await callAndValidate('gruenerator_search', {
      query: 'Klima',
      collection: 'deutschland',
      collections: ['deutschland', 'bundestag-dip'],
      limit: 5,
    });
    expect(result.content[0]?.text).toContain('Nicht durchsucht: bundestag-dip');
    expect(result.structuredContent).toMatchObject({
      unavailable: [{ target: 'bundestag-dip' }],
    });
  });

  it('ist ein Fehler ohne structuredContent, wenn KEIN Ziel durchsucht werden konnte', async () => {
    searchPassages.mockResolvedValue(
      passages([], [{ target: 'deutschland', reason: 'Die Suche ist gerade gestört.' }])
    );
    const result = await callAndValidate('gruenerator_search', {
      query: 'Klima',
      collection: 'deutschland',
      limit: 5,
    });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
  });
});

describe('gruenerator_examples_search', () => {
  it('erfüllt das Schema bei Social-Beispielen', async () => {
    executeDirectExamplesSearch.mockResolvedValue({
      resultsCount: 1,
      examples: [{ id: 'p1', platform: 'instagram', content: 'Post', url: 'https://insta/p/1' }],
    });
    const result = await callAndValidate('gruenerator_examples_search', {
      type: 'social',
      query: 'Klima',
      country: 'DE',
      limit: 6,
    });
    const examples = (result.structuredContent as { examples: Array<{ ref: string }> }).examples;
    expect(examples[0]?.ref).toBeTruthy();
  });

  it('erfüllt das Schema bei Pressemitteilungen', async () => {
    executeDirectPressemitteilungExamples.mockResolvedValue({
      resultsCount: 1,
      examples: [{ id: 'pm1', title: 'PM', body: 'Text', lv: 'HH' }],
    });
    await callAndValidate('gruenerator_examples_search', {
      type: 'pressemitteilung',
      query: 'Klima',
      country: 'DE',
      limit: 6,
    });
  });
});

describe('gruenerator_get_filters', () => {
  it('erfüllt das Schema und trägt die volle Werteliste, nicht die gekürzte Prosa', async () => {
    const values = Array.from({ length: 30 }, (_, i) => ({ value: `v${i}`, count: 30 - i }));
    getMergedFilters.mockResolvedValue({
      filters: {
        content_type: { label: 'Inhaltstyp', type: 'keyword', values },
        published: { label: 'Datum', type: 'date_range', min: '2020-01-01', max: '2026-01-01' },
      },
    });
    const result = await callAndValidate('gruenerator_get_filters', { collection: 'deutschland' });
    const fields = (result.structuredContent as { fields: Array<{ values?: unknown[] }> }).fields;
    expect(fields).toHaveLength(2);
    expect(fields[0]?.values).toHaveLength(30);
    expect(result.content[0]?.text).toContain('Inhaltstyp');
  });

  it('nennt für ein eigenes Notebook die Felder seiner Quellen', async () => {
    checkNotebookAccess.mockResolvedValue({ exists: true, canRead: true });
    loadNotebookDocs.mockResolvedValue([
      {
        priority: 'high',
        row: {
          id: 'd1',
          sourceType: 'manual',
          documentType: 'upload',
          gremium: 'Kreistag',
          tags: [],
          docDate: '2024-03-18',
          createdAt: null,
        },
      },
      {
        priority: null,
        row: {
          id: 'd2',
          sourceType: 'manual',
          documentType: 'upload',
          gremium: null,
          tags: [],
          docDate: null,
          createdAt: '2026-01-01',
        },
      },
    ]);
    const result = await callAndValidate('gruenerator_get_filters', { notebookId: 'nb-1' }, [
      'search',
      'content:read',
    ]);
    expect(getMergedFilters).not.toHaveBeenCalled();
    const fields = (result.structuredContent as { fields: Array<{ field: string }> }).fields;
    expect(fields.map((f) => f.field)).toEqual([
      'source_type',
      'document_type',
      'gremium',
      'priority',
      'date',
    ]);
  });

  it('gibt ohne content:read keine Notebook-Filter heraus', async () => {
    const result = await callAndValidate('gruenerator_get_filters', { notebookId: 'nb-1' });
    expect(result.isError).toBe(true);
    expect(loadNotebookDocs).not.toHaveBeenCalled();
  });

  it('liefert auch ohne Filterfelder structuredContent — sonst kippt die Antwort in -32602', async () => {
    getMergedFilters.mockResolvedValue({ filters: {} });
    const result = await callAndValidate('gruenerator_get_filters', { collection: 'deutschland' });
    expect(result.structuredContent).toMatchObject({ fields: [] });
    expect(result.isError).toBeUndefined();
  });
});

/**
 * `notebooks` carries no `outputSchema` on purpose — it returns a finished cited
 * answer, not material, and a schema would force `list`/`rename`/`delete` and the
 * confirmation prompt into a common envelope. The `ref` therefore travels in the
 * prose, and that is what these assert.
 */
describe('renderNotebookAnswer', () => {
  const answer = 'Die Antwort [1].';

  it('hängt jeder Quellenzeile ein ref an', () => {
    const out = renderNotebookAnswer(
      {
        answer,
        citations: [
          { index: '1', document_title: 'Papier', source_url: '/docs/a', document_id: 'doc-a' },
        ],
      } as never,
      'Mein Notebook'
    );
    expect(out).toMatch(/\[1\] Papier — \S+\/docs\/a \[ref: [a-z0-9]+\]/);
  });

  it('hält das ref über zwei Antworten stabil, obwohl [n] sich dreht', () => {
    const cite = (index: string) => ({
      index,
      document_title: 'Papier',
      source_url: '/docs/a',
      document_id: 'doc-a',
    });
    const first = renderNotebookAnswer({ answer, citations: [cite('1')] } as never, 'NB');
    const second = renderNotebookAnswer(
      {
        answer,
        citations: [
          { index: '1', document_title: 'Anderes', source_url: '/docs/b', document_id: 'doc-b' },
          cite('2'),
        ],
      } as never,
      'NB'
    );
    const ref = /\[ref: ([a-z0-9]+)\]/.exec(first)?.[1];
    expect(ref).toBeTruthy();
    expect(second).toContain(`[2] Papier — `);
    expect(second.split('\n').find((l) => l.startsWith('[2]'))).toContain(`[ref: ${ref}]`);
  });

  it('fällt ohne source_url auf document_id zurück statt das ref wegzulassen', () => {
    const out = renderNotebookAnswer(
      {
        answer,
        citations: [{ index: '1', document_title: 'Upload', document_id: 'doc-c' }],
      } as never,
      'NB'
    );
    expect(out).toMatch(/\[ref: [a-z0-9]+\]/);
  });
});
