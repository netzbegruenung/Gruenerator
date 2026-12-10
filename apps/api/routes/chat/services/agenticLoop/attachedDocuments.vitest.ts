import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  attachedDocsQuery,
  materialReaderTools,
  resolveTurnMaterial,
  retrievableAttachedSources,
  retrieveAttachedDocuments,
} from './attachedDocuments.js';

import type {
  ChatGraphState,
  DocumentSource,
} from '../../../../agents/langgraph/ChatGraph/types.js';

const fanout = vi.hoisted(() => vi.fn<(...a: unknown[]) => Promise<unknown>>());
vi.mock('../../../../agents/langgraph/ChatGraph/nodes/searchNode.js', () => ({
  executeMultiDocFanout: (...a: unknown[]) => fanout(...a),
}));

const scoped = vi.hoisted(() => vi.fn<(...a: unknown[]) => Promise<unknown>>());
vi.mock('../../../../agents/langgraph/ChatGraph/nodes/agentNotebookScope.js', () => ({
  searchScopedDocuments: (...a: unknown[]) => scoped(...a),
}));

const priorityCollections = vi.hoisted(() => vi.fn());
vi.mock('../../../../services/notebook/resolvePriorities.js', () => ({
  loadPriorityLookup: async (collections: unknown) => {
    priorityCollections(collections);
    return (r: { collection_id?: string; document_id: string; content_type?: string | null }) =>
      r.document_id === 'doc-wp' || r.content_type === 'beschluss' ? 'high' : null;
  },
}));

const src = (kind: DocumentSource['kind'], id: string, label = id): DocumentSource => ({
  kind,
  id,
  label,
});

const stateWith = (over: Partial<ChatGraphState> = {}): ChatGraphState =>
  ({
    documentSources: [],
    searchQuery: null,
    lastUserTextNoMentions: '',
    agentConfig: { userId: 'u1' },
    ...over,
  }) as unknown as ChatGraphState;

describe('retrievableAttachedSources', () => {
  it('nimmt die drei Dokumentarten und lässt alles andere liegen', () => {
    const state = stateWith({
      documentSources: [
        src('document', 'a'),
        src('document_chat', 'b'),
        src('doc_mention', 'c'),
        src('notebook', 'n'),
        src('wolke', 'w'),
        src('connect', 'x'),
        src('current_doc', 'd'),
      ],
    });
    expect(retrievableAttachedSources(state).map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  /**
   * Notebooks haben im Loop eigene Werkzeuge. Nähme der Filter sie mit, zahlte
   * JEDER Notebook-Turn den Vorab-Abruf ein zweites Mal — der Seed läuft
   * unbedingt, sobald diese Liste nicht leer ist.
   */
  it('lässt einen reinen Notebook-Turn leer — sonst sucht der Seed doppelt', () => {
    const state = stateWith({ documentSources: [src('notebook', 'berlin')] });
    expect(retrievableAttachedSources(state)).toEqual([]);
  });

  it('verträgt einen Zustand ohne Dokumentquellen', () => {
    expect(retrievableAttachedSources(stateWith())).toEqual([]);
  });
});

describe('resolveTurnMaterial', () => {
  it('ordnet jede Quellart genau einem Leseweg zu', () => {
    const state = stateWith({
      documentSources: [
        src('document', 'a'),
        src('system_document', 's'),
        src('wolke', 'w'),
        src('connect', 'x'),
        src('notebook', 'n'),
        src('attachment', 't'),
        src('current_doc', 'd'),
      ],
    });
    const m = resolveTurnMaterial(state);
    expect(m.qdrantDocs.map((s) => s.id)).toEqual(['a', 's']);
    expect(m.cloudFiles.map((s) => s.id)).toEqual(['w', 'x']);
    expect(m.notebooks.map((s) => s.id)).toEqual(['n']);
    expect(m.pageUrls).toEqual([]);
  });

  /**
   * Die Falle aus #5266: die Modi von `dokumente_lesen` lesen per Dokument-Id
   * aus Qdrant. Eine Wolke- oder Connect-Datei dort hiesse, Modi zu montieren,
   * die sie nicht lesen können.
   */
  it('hält Cloud-Dateien aus der Qdrant-Gruppe heraus', () => {
    const state = stateWith({ documentSources: [src('wolke', 'w'), src('connect', 'x')] });
    expect(resolveTurnMaterial(state).qdrantDocs).toEqual([]);
    expect(retrievableAttachedSources(state)).toEqual([]);
  });

  // Live-Test 06.11.2026: ein 30-seitiges PDF mit „fasse zusammen" stand ganz
  // im Prompt, trotzdem erzwang `material_order` noch `dokumente_lesen`.
  it('lässt ein Dokument weg, das ein Ganzdokument-Turn ganz im Prompt hat', () => {
    const state = stateWith({
      documentSources: [src('document_chat', 'pdf'), src('document', 'datei')],
      wholeDocument: {
        origin: 'turn',
        ask: 'summary',
        docs: [{ name: 'Vereinbarung.pdf', text: 'x', documentId: 'pdf' }],
        chars: 1,
        budgetChars: 151_550,
        fits: true,
      },
    });
    expect(resolveTurnMaterial(state).qdrantDocs.map((s) => s.id)).toEqual(['datei']);
  });

  it('nimmt die @link-Seiten des Turns mit, aber keinen Wolke-Freigabe-Link', () => {
    const state = stateWith({
      attachedWebpageUrls: ['https://gruene.de/a', 'https://wolke.netzbegruenung.de/s/abc'],
    });
    expect(resolveTurnMaterial(state).pageUrls).toEqual(['https://gruene.de/a']);
  });
});

describe('materialReaderTools', () => {
  it('nennt je Gruppe das Werkzeug, das sie im Loop nachliest', () => {
    const state = stateWith({
      documentSources: [src('document', 'a'), src('wolke', 'w'), src('notebook', 'n')],
      attachedWebpageUrls: ['https://gruene.de/a'],
    });
    expect(materialReaderTools(resolveTurnMaterial(state))).toEqual([
      'dokumente_lesen',
      'cloud_files',
      'scrape_url',
      'notebook_quellen',
    ]);
  });

  it('hat für eine Connect-Datei kein Lesewerkzeug', () => {
    const state = stateWith({ documentSources: [src('connect', 'x')] });
    expect(materialReaderTools(resolveTurnMaterial(state))).toEqual([]);
  });

  it('bleibt ohne Material leer', () => {
    expect(materialReaderTools(resolveTurnMaterial(stateWith()))).toEqual([]);
  });
});

describe('attachedDocsQuery', () => {
  it('nimmt die vom Klassifikator verfeinerte Suchanfrage', () => {
    const state = stateWith({
      searchQuery: 'Zusammenfassung des PDFs',
      lastUserTextNoMentions: 'fasse das pdf zusammen',
    });
    expect(attachedDocsQuery(state)).toBe('Zusammenfassung des PDFs');
  });

  it('fällt auf den Nutzertext zurück, wenn QueryRefine nichts geliefert hat', () => {
    const state = stateWith({ searchQuery: null, lastUserTextNoMentions: 'was steht da zum Rad?' });
    expect(attachedDocsQuery(state)).toBe('was steht da zum Rad?');
  });
});

describe('retrieveAttachedDocuments', () => {
  const originalLoopRerank = process.env.LOOP_RERANK_ENABLED;

  beforeEach(() => {
    fanout.mockReset();
    scoped.mockReset();
  });

  afterEach(() => {
    if (originalLoopRerank === undefined) delete process.env.LOOP_RERANK_ENABLED;
    else process.env.LOOP_RERANK_ENABLED = originalLoopRerank;
  });

  it('fährt den Fan-out und sortiert über alle Dokumente nach Relevanz', async () => {
    fanout.mockResolvedValue({
      perSourceResults: {
        a: [{ source: 'documentchat:a', title: 'A', content: 'schwach', relevance: 0.2 }],
        b: [{ source: 'documentchat:b', title: 'B', content: 'stark', relevance: 0.9 }],
      },
      searchedCollections: [],
      errors: [],
    });
    const state = stateWith({
      documentSources: [src('document_chat', 'a'), src('document_chat', 'b')],
    });

    const results = await retrieveAttachedDocuments(state, 'Radverkehr');
    expect(results.map((r) => r.content)).toEqual(['stark', 'schwach']);
    expect(fanout).toHaveBeenCalledTimes(1);
  });

  /**
   * `rerankChunks` hängt am selben Flag wie der Loop-Suchpfad
   * (`LOOP_RERANK_ENABLED`) — seit der Validator-Reparatur in 03e297cca4
   * kommt die Option beim Dienst tatsächlich an, und ein unbedingtes `true`
   * würde den Cross-Encoder für jeden Anhang unbemerkt scharfschalten.
   */
  it('lässt das Chunk-Reranking ohne LOOP_RERANK_ENABLED weg', async () => {
    delete process.env.LOOP_RERANK_ENABLED;
    fanout.mockResolvedValue({ perSourceResults: {}, searchedCollections: [], errors: [] });
    const state = stateWith({ documentSources: [src('document_chat', 'a')] });

    await retrieveAttachedDocuments(state, 'Löschfristen');

    expect(fanout.mock.calls[0]?.[3]).toEqual({});
  });

  it('bestellt das Chunk-Reranking mit LOOP_RERANK_ENABLED=true', async () => {
    process.env.LOOP_RERANK_ENABLED = 'true';
    fanout.mockResolvedValue({ perSourceResults: {}, searchedCollections: [], errors: [] });
    const state = stateWith({ documentSources: [src('document_chat', 'a')] });

    await retrieveAttachedDocuments(state, 'Löschfristen');

    expect(fanout.mock.calls[0]?.[3]).toEqual({ rerankChunks: true });
  });

  it('stempelt die Priorität aus dem eigenen Notebook und der LV-Kategorie', async () => {
    fanout.mockResolvedValue({
      perSourceResults: {
        'doc-wp': [
          {
            source: 'document:doc-wp',
            title: 'WP',
            content: 'a',
            relevance: 0.5,
            documentId: 'doc-wp',
          },
        ],
        'doc-pm': [
          {
            source: 'document:doc-pm',
            title: 'PM',
            content: 'b',
            relevance: 0.6,
            documentId: 'doc-pm',
          },
        ],
        nrw: [
          {
            source: 'gruenerator:nrw',
            title: 'Beschluss',
            content: 'c',
            relevance: 0.4,
            documentId: 'lv-1',
            collectionId: 'nrw',
            contentType: 'beschluss',
          },
        ],
      },
      searchedCollections: [],
      errors: [],
    });
    const state = stateWith({
      documentSources: [src('document', 'doc-wp'), src('document', 'doc-pm')],
      documentNotebookIds: { 'doc-wp': 'nb-1', 'doc-pm': 'nb-1' },
    });

    const results = await retrieveAttachedDocuments(state, 'Tempo');

    expect(results.map((r) => [r.title, r.priority ?? null])).toEqual([
      ['PM', null],
      ['WP', 'high'],
      ['Beschluss', 'high'],
    ]);
    expect(priorityCollections).toHaveBeenCalledWith(
      expect.arrayContaining([{ id: 'nb-1', isSystem: false }])
    );
  });

  it('sucht ein eigenes Notebook über seine Dokumente, nicht über den leeren Fan-out', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'nb-1': [] },
      searchedCollections: [],
      errors: [],
    });
    scoped.mockResolvedValue([
      {
        source: 'document:doc-wp',
        title: 'WP',
        content: 'Tempo 30',
        relevance: 0.7,
        documentId: 'doc-wp',
      },
    ]);
    const state = stateWith({
      documentSources: [src('notebook', 'nb-1', 'PRIO-TEST')],
      notebookDocumentIds: ['doc-wp', 'doc-pm'],
      documentNotebookIds: { 'doc-wp': 'nb-1', 'doc-pm': 'nb-1' },
    });

    const results = await retrieveAttachedDocuments(state, 'Tempo', {
      sources: state.documentSources,
    });

    expect(scoped).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'Tempo', userId: 'u1', documentIds: ['doc-wp', 'doc-pm'] })
    );
    expect(results).toEqual([expect.objectContaining({ title: 'WP', priority: 'high' })]);
  });

  it('behält die übrigen Treffer, wenn die Suche im eigenen Notebook ausfällt', async () => {
    fanout.mockResolvedValue({
      perSourceResults: {
        nrw: [{ source: 'gruenerator:nrw', title: 'Beschluss', content: 'c', relevance: 0.4 }],
      },
      searchedCollections: [],
      errors: [],
    });
    scoped.mockRejectedValue(new Error('qdrant down'));
    const state = stateWith({
      documentSources: [
        src('notebook', 'nb-1'),
        { ...src('notebook', 'nrw-notebook'), collectionIds: ['nrw'] },
      ],
      notebookDocumentIds: ['doc-wp'],
    });
    const results = await retrieveAttachedDocuments(state, 'Tempo', {
      sources: state.documentSources,
    });
    expect(results.map((r) => r.title)).toEqual(['Beschluss']);
  });

  it('sucht ohne eigenes Notebook nicht zusätzlich nach Dokumenten', async () => {
    fanout.mockResolvedValue({ perSourceResults: {}, searchedCollections: [], errors: [] });
    const state = stateWith({
      documentSources: [{ ...src('notebook', 'nrw-notebook'), collectionIds: ['nrw'] }],
      notebookDocumentIds: ['doc-x'],
    });
    await retrieveAttachedDocuments(state, 'Tempo', { sources: state.documentSources });
    expect(scoped).not.toHaveBeenCalled();
  });

  it('ruft ohne Dokumente und ohne Abfrage gar nichts ab', async () => {
    await expect(retrieveAttachedDocuments(stateWith(), 'x')).resolves.toEqual([]);
    const state = stateWith({ documentSources: [src('document_chat', 'a')] });
    await expect(retrieveAttachedDocuments(state, '')).resolves.toEqual([]);
    expect(fanout).not.toHaveBeenCalled();
  });
});
