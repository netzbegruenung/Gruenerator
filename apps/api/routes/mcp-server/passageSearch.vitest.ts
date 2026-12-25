/**
 * `searchPassages` gegen Fakes: mehrere Ziele, Streuung, Ausfälle je Ziel,
 * und die Zugriffsprüfung bei eigenen Notebooks.
 */
import { describe, expect, it, vi } from 'vitest';

import { fakeSearchDoc } from '../../services/notebook/__fixtures__/fakeSystemCollection.js';

import { renderPassages, searchPassages, type PassageSearchDeps } from './passageSearch.js';

import type { DocumentResult } from '../../services/BaseSearchService/types.js';

const PROG = 'https://www.gruene.de/regierungsprogramm';
const FRAKTION = 'https://www.gruene-bundestag.de/tempolimit';
const ALLOWED = ['deutschland', 'bundestagsfraktion', 'bundestag-dip'];

function makeDeps(opts: {
  byCollection?: Record<string, DocumentResult[]>;
  fail?: Record<string, string>;
  notebookDocs?: DocumentResult[];
  canRead?: boolean;
  /** Postgres-Zeilen der Notebook-Quellen; Standard: doc-1 ohne Metadaten. */
  rows?: Array<Record<string, unknown>>;
  links?: Array<{ document_id: string; priority: 'high' | 'low' | null }>;
}) {
  const search = vi.fn(async (params: { options: Record<string, unknown>; filters?: unknown }) => {
    const target = String(
      params.options.searchCollection ?? params.options.remoteSource ?? 'documents'
    );
    if (opts.fail?.[target]) return { success: false, error: opts.fail[target], results: [] };
    if (target === 'documents') return { success: true, results: opts.notebookDocs ?? [] };
    return { success: true, results: opts.byCollection?.[target] ?? [] };
  });
  const deps: PassageSearchDeps = {
    documentService: {
      search,
      getDocumentChunks: vi.fn(),
      getSystemDocumentFullTextByUrl: vi.fn(),
    } as unknown as PassageSearchDeps['documentService'],
    helper: {
      getCollectionDocuments: vi.fn(
        async () => opts.links ?? [{ document_id: 'doc-1', priority: null }]
      ),
      getNotebookCollection: vi.fn(),
    } as unknown as PassageSearchDeps['helper'],
    access: vi.fn(async () => ({
      exists: opts.canRead !== false,
      isOwner: true,
      canRead: opts.canRead !== false,
      canEdit: true,
    })),
    db: {
      query: vi.fn(async (sql: string) =>
        sql.includes('metadata') ? (opts.rows ?? [row('doc-1')]) : []
      ),
    } as unknown as PassageSearchDeps['db'],
    rerank: vi.fn() as unknown as PassageSearchDeps['rerank'],
  };
  return { deps, search };
}

function row(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    title: id,
    source_type: 'manual',
    document_type: 'upload',
    created_at: '2026-01-10T00:00:00Z',
    metadata: {},
    ...over,
  };
}

const programm = fakeSearchDoc(PROG, 'Regierungsprogramm 2025', 0.82, [
  { chunk_index: 93, text: 'Rufbusse und Carsharing.', similarity: 0.6 },
  {
    chunk_index: 94,
    text: 'Ein Sicherheitstempo von 130 km/h auf Autobahnen als generelles Tempolimit ist überfällig.',
    similarity: 0.93,
    has_term: true,
    page_number: 48,
  },
  { chunk_index: 91, text: 'Sanierung statt Neubau.', similarity: 0.58 },
]);
const fraktion = fakeSearchDoc(FRAKTION, 'Tempolimit jetzt', 0.7, [
  { chunk_index: 0, text: 'Die Fraktion fordert ein Tempolimit.', similarity: 0.7, has_term: true },
]);

describe('searchPassages', () => {
  it('mischt mehrere Sammlungen nach dem Wert der Passage und streut je Quelle', async () => {
    const { deps } = makeDeps({
      byCollection: { grundsatz_documents: [programm], bundestag_content: [fraktion] },
    });
    const out = await searchPassages(
      {
        query: 'Tempolimit',
        targets: ['deutschland', 'bundestagsfraktion'],
        userId: null,
        allowedCollections: ALLOWED,
        limit: 3,
        perSource: 1,
      },
      deps
    );
    expect(out.unavailable).toEqual([]);
    expect(out.results[0]).toMatchObject({
      collection: 'deutschland',
      notebookId: 'deutschland',
      sourceId: PROG,
      page: 48,
      score: 0.93,
      matched: true,
    });
    expect(out.results[0]!.ref).toBeTruthy();
    // perSource 1: aus dem Programm nur die beste Passage, dann die Fraktion.
    expect(out.results[1]).toMatchObject({ collection: 'bundestagsfraktion', sourceId: FRAKTION });
  });

  it('nennt ein ausgefallenes Ziel und liefert die anderen trotzdem', async () => {
    const { deps } = makeDeps({
      byCollection: { grundsatz_documents: [programm] },
      fail: { bundestag_content: 'qdrant down' },
    });
    const out = await searchPassages(
      {
        query: 'Tempolimit',
        targets: ['deutschland', 'bundestagsfraktion'],
        userId: null,
        allowedCollections: ALLOWED,
      },
      deps
    );
    expect(out.resultsCount).toBeGreaterThan(0);
    expect(out.unavailable).toHaveLength(1);
    expect(out.unavailable[0]!.target).toBe('bundestagsfraktion');
    expect(renderPassages(out)).toContain('Nicht durchsucht: bundestagsfraktion');
  });

  it('weist eine Sammlung außerhalb der Freigabe ab, ohne zu suchen', async () => {
    const { deps, search } = makeDeps({});
    const out = await searchPassages(
      { query: 'x', targets: ['oesterreich'], userId: null, allowedCollections: ALLOWED },
      deps
    );
    expect(search).not.toHaveBeenCalled();
    expect(out.unavailable[0]!.reason).toContain('nicht zur Verfügung');
  });

  it('sucht ein eigenes Notebook nur mit Leserecht', async () => {
    const notebookDoc = fakeSearchDoc('doc-1', 'Haushalt 2026', 0.7, [
      { chunk_index: 2, text: 'Radwege bekommen 2 Mio.', similarity: 0.77, page_number: 3 },
    ]);
    const allowed = makeDeps({ notebookDocs: [{ ...notebookDoc, document_id: 'doc-1' }] });
    const ok = await searchPassages(
      { query: 'Radwege', targets: ['nb-1'], userId: 'u1', allowedCollections: ALLOWED },
      allowed.deps
    );
    expect(ok.results[0]).toMatchObject({ notebookId: 'nb-1', sourceId: 'doc-1', page: 3 });

    const denied = makeDeps({ canRead: false });
    const no = await searchPassages(
      { query: 'Radwege', targets: ['nb-1'], userId: 'u1', allowedCollections: ALLOWED },
      denied.deps
    );
    expect(denied.search).not.toHaveBeenCalled();
    expect(no.unavailable[0]!.reason).toBe('Notebook nicht gefunden oder kein Zugriff.');
  });

  it('nimmt ohne Person keine Notebook-ID an', async () => {
    const { deps, search } = makeDeps({});
    const out = await searchPassages(
      { query: 'x', targets: ['nb-1'], userId: null, allowedCollections: ALLOWED },
      deps
    );
    expect(search).not.toHaveBeenCalled();
    expect(out.unavailable[0]!.reason).toContain('content:read');
  });

  it('sucht eine Remote-Sammlung über die Dokumentsuche', async () => {
    const { deps, search } = makeDeps({
      byCollection: {
        'bundestag-wrapped': [
          fakeSearchDoc('https://dip.bundestag.de/x', 'Rede', 0.6, [
            { chunk_index: 0, text: 'Tempolimit.', similarity: 0.6 },
          ]),
        ],
      },
    });
    const out = await searchPassages(
      {
        query: 'Tempolimit',
        targets: ['bundestag-dip'],
        userId: null,
        allowedCollections: ALLOWED,
      },
      deps
    );
    const opts = (search.mock.calls[0] as unknown as [{ options: Record<string, unknown> }])[0]
      .options;
    expect(opts.remoteSource).toBeTruthy();
    expect(out.unavailable).toEqual([]);
  });

  it('nennt Art, Herausgeber und Datum der Quelle', async () => {
    const beschluss = {
      ...fakeSearchDoc('https://gruene.berlin/beschluesse/hitzeschutz', 'Hitzeschutz', 0.8, [
        { chunk_index: 0, text: 'Mehr Klimaanlagen erhöhen den Stromverbrauch.', similarity: 0.8 },
      ]),
      published_at: '2023-06-17T00:00:00Z',
      content_type_label: 'Beschluss',
      source_name: 'Grüne Berlin',
    };
    const { deps } = makeDeps({ byCollection: { grundsatz_documents: [beschluss] } });
    const out = await searchPassages(
      {
        query: 'Klimaanlagen',
        targets: ['deutschland'],
        userId: null,
        allowedCollections: ALLOWED,
      },
      deps
    );
    expect(out.results[0]).toMatchObject({
      contentType: 'Beschluss',
      publisher: 'Grüne Berlin',
      date: '2023-06-17',
    });
    expect(renderPassages(out)).toContain('Beschluss, Grüne Berlin, 2023-06-17');
  });

  it('erfindet keinen Tag, wo nur das Jahr bekannt ist', async () => {
    const pdf = {
      ...fakeSearchDoc('https://gruene.berlin/beschluss.pdf', 'Beschluss', 0.8, [
        { chunk_index: 0, text: 'Klimaanlagen verbrauchen Strom.', similarity: 0.8 },
      ]),
      published_at: '2023-06-15T00:00:00Z',
      date_precision: 'year' as const,
    };
    const { deps } = makeDeps({ byCollection: { grundsatz_documents: [pdf] } });
    const out = await searchPassages(
      {
        query: 'Klimaanlagen',
        targets: ['deutschland'],
        userId: null,
        allowedCollections: ALLOWED,
      },
      deps
    );
    expect(out.results[0]!.date).toBe('2023');
  });

  it('gibt den ganzen Text nur mit detail=full', async () => {
    const { deps } = makeDeps({ byCollection: { grundsatz_documents: [programm] } });
    const base = {
      query: 'Tempolimit',
      targets: ['deutschland'],
      userId: null,
      allowedCollections: ALLOWED,
    };
    const concise = await searchPassages(base, deps);
    const full = await searchPassages({ ...base, detail: 'full' }, deps);
    expect(concise.results[0]!.text).toBeUndefined();
    expect(full.results[0]!.text).toContain('Sicherheitstempo');
  });

  describe('Notebook-Filter', () => {
    const chunk = (id: string, similarity: number) => ({
      ...fakeSearchDoc(id, id, similarity, [
        { chunk_index: 0, text: `Radwege in ${id}.`, similarity },
      ]),
      document_id: id,
    });
    const rows = [
      row('kt', { metadata: { doc_meta: { gremium: 'Kreistag', date: '2024-03-18' } } }),
      row('sr', { metadata: { doc_meta: { gremium: 'Stadtrat', date: '2025-06-01' } } }),
    ];
    const links = [
      { document_id: 'kt', priority: null },
      { document_id: 'sr', priority: null },
    ];

    it('sucht nur in den Quellen, die zum Filter passen', async () => {
      const { deps, search } = makeDeps({ rows, links, notebookDocs: [chunk('kt', 0.8)] });
      await searchPassages(
        {
          query: 'Radwege',
          targets: ['nb-1'],
          userId: 'u1',
          allowedCollections: ALLOWED,
          filters: { gremium: 'kreistag' },
        },
        deps
      );
      const call = search.mock.calls[0] as unknown as [{ filters: { documentIds: string[] } }];
      expect(call[0].filters.documentIds).toEqual(['kt']);
    });

    it('filtert nach Zeitraum über das Dokumentdatum', async () => {
      const { deps, search } = makeDeps({ rows, links, notebookDocs: [chunk('sr', 0.8)] });
      await searchPassages(
        {
          query: 'Radwege',
          targets: ['nb-1'],
          userId: 'u1',
          allowedCollections: ALLOWED,
          filters: { date_from: '2025-01-01' },
        },
        deps
      );
      const call = search.mock.calls[0] as unknown as [{ filters: { documentIds: string[] } }];
      expect(call[0].filters.documentIds).toEqual(['sr']);
    });

    it('meldet einen unbekannten Filter statt ungefiltert zu suchen', async () => {
      const { deps, search } = makeDeps({ rows, links });
      const out = await searchPassages(
        {
          query: 'Radwege',
          targets: ['nb-1'],
          userId: 'u1',
          allowedCollections: ALLOWED,
          filters: { themes: 'klima' },
        },
        deps
      );
      expect(search).not.toHaveBeenCalled();
      expect(out.unavailable[0]!.reason).toContain('themes');
    });

    it('hebt eine Quelle mit hoher Priorität und trägt ihr Datum', async () => {
      const { deps } = makeDeps({
        rows,
        links: [
          { document_id: 'kt', priority: 'high' },
          { document_id: 'sr', priority: null },
        ],
        notebookDocs: [chunk('sr', 0.81), chunk('kt', 0.8)],
      });
      const out = await searchPassages(
        { query: 'Radwege', targets: ['nb-1'], userId: 'u1', allowedCollections: ALLOWED },
        deps
      );
      expect(out.results.map((r) => r.sourceId)).toEqual(['kt', 'sr']);
      expect(out.results[0]!.date).toBe('2024-03-18');
    });

    it('ordnet mit sortBy=date_desc die Treffer nach Datum', async () => {
      const { deps } = makeDeps({
        rows,
        links,
        notebookDocs: [chunk('kt', 0.9), chunk('sr', 0.7)],
      });
      const out = await searchPassages(
        {
          query: 'Radwege',
          targets: ['nb-1'],
          userId: 'u1',
          allowedCollections: ALLOWED,
          sortBy: 'date_desc',
        },
        deps
      );
      expect(out.results.map((r) => r.date)).toEqual(['2025-06-01', '2024-03-18']);
    });
  });

  it('meldet Ziele über dem Limit in unavailable, statt sie still zu verwerfen', async () => {
    const { deps } = makeDeps({ byCollection: { grundsatz_documents: [programm] } });
    const out = await searchPassages(
      {
        query: 'Tempolimit',
        targets: ['deutschland', 'bundestagsfraktion', 'bundestag-dip', 'x1', 'x2', 'nb-1', 'nb-2'],
        userId: 'u1',
        allowedCollections: ALLOWED,
      },
      deps
    );
    expect(out.targets).toHaveLength(7);
    const dropped = out.unavailable.filter((u) => u.reason.includes('höchstens'));
    expect(dropped.map((u) => u.target)).toEqual(['nb-1', 'nb-2']);
    // Die beiden liefen nie: nicht einmal der Zugriff wurde geprüft.
    const checked = (deps.access as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(
      (c) => c[0]
    );
    expect(checked).toEqual(['x1', 'x2']);
  });
});
