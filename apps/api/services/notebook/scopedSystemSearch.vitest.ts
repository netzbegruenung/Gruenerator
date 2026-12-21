/**
 * Chatbot scope: an own notebook plus the system notebooks its owner released (#6810). The
 * search touches exactly the released collections; a collection nobody released never reaches the
 * search, so it can never contribute a source.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const search = vi.fn();

vi.mock('../document-services/index.js', () => ({
  DocumentSearchService: class {
    search = (...args: unknown[]) => search(...args);
  },
}));
vi.mock('../document-services/trashedDocuments.js', () => ({
  withoutTrashedDocuments: async (ids: string[]) => ids,
}));
vi.mock('../QueryIntentService/QueryIntentService.js', () => ({
  queryIntentService: {
    detectDocumentScope: () => ({ collections: [], subcategoryFilters: {} }),
  },
}));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: vi.fn() }),
}));
vi.mock('../bundestag/index.js', () => ({
  getEnrichedPersonSearchService: () => null,
}));
vi.mock('../../routes/notebook/notebookAccess.js', () => ({
  checkNotebookAccess: async () => ({ canRead: true }),
}));

const { notebookQAService } = await import('./NotebookQAService.js');

/** Which collection a search call went to: a system target names its Qdrant collection. */
const targetOf = (call: unknown[]) =>
  JSON.stringify((call[0] as { options: Record<string, unknown> }).options.searchCollection);

function hit(prefix: string, i: number) {
  return {
    document_id: `${prefix}-${i}`,
    title: `${prefix} ${i}`,
    similarity_score: 0.9 - i / 100,
    source_url: null,
    top_chunks: [
      { text: `${prefix} Inhalt ${i}`, preview: `${prefix} Inhalt ${i}`, chunk_index: i },
    ],
  };
}

const ask = (scopeSystemCollectionIds?: string[]) =>
  notebookQAService.getSearchContext({
    question: 'Was plant ihr für Radwege?',
    collectionId: 'nb-own',
    scopeCollectionIds: ['nb-own'],
    ...(scopeSystemCollectionIds && { scopeSystemCollectionIds }),
    userId: 'owner-1',
    depth: 'fast',
    getCollectionFn: async () => ({ name: 'Mein Notebook', user_id: 'owner-1' }),
    getDocumentIdsFn: async () => Array.from({ length: 10 }, (_, i) => `own-${i}`),
  });

beforeEach(() => {
  vi.clearAllMocks();
  search.mockImplementation(async (args: { options: { searchCollection?: string } }) => {
    const collection = args.options.searchCollection ?? 'documents';
    const prefix =
      collection === 'documents'
        ? 'own'
        : collection === 'gruene_de_documents'
          ? 'gruene-de'
          : 'other';
    return { results: Array.from({ length: 10 }, (_, i) => hit(prefix, i)) };
  });
});

describe('getSearchContext — released system notebooks beside an own one', () => {
  it('searches the own notebook and the released system collection, nothing else', async () => {
    const context = await ask(['gruene-de-system']);
    const targets = new Set(search.mock.calls.map(targetOf));
    expect(targets).toEqual(new Set(['"documents"', '"gruene_de_documents"']));

    const cited = new Set(context?.sortedResults.map((r) => r.collection_id));
    expect(cited).toEqual(new Set(['nb-own', 'gruene-de-system']));
    expect(context?.effectiveCollectionIds).toEqual(['nb-own', 'gruene-de-system']);
  });

  it('a collection that was not released contributes no source and is never searched', async () => {
    // The Landesverband notebook exists and would have matching passages, but is not in the scope.
    const context = await ask(['gruene-de-system']);
    expect(search.mock.calls.map(targetOf)).not.toContain('"bayern_documents"');
    expect(context?.sortedResults.map((r) => r.document_id)).not.toContain('other-0');

    search.mockClear();
    const own = await ask();
    expect(new Set(search.mock.calls.map(targetOf))).toEqual(new Set(['"documents"']));
    expect(own?.sortedResults.every((r) => r.collection_id === 'nb-own')).toBe(true);
  });
});
