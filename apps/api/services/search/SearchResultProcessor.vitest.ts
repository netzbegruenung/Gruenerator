/**
 * Die Leseseite muss alte und neue Chunks in derselben Sammlung vertragen.
 *
 * Alte Punkte tragen kein `chunk_type` (Qdrant-Payloads sind schemalos, ein
 * fehlendes Feld kommt als `undefined` zurück). Ein Treffer darauf muss
 * unverändert durchlaufen — nicht mit `undefined` in der Referenz landen und
 * nicht werfen.
 */

import { describe, expect, it } from 'vitest';

import {
  reserveBestPassagePerSource,
  buildReferencesMap,
  deduplicateResults,
  expandResultsToChunks,
  filterAndSortResults,
  sourceTextForPrompt,
  validateAndInjectCitations,
} from './SearchResultProcessor.js';

import type { ExpandedChunkResult } from './types.js';

describe('expandResultsToChunks', () => {
  it('reicht chunk_type eines neuen Chunks durch', () => {
    const [expanded] = expandResultsToChunks([
      {
        document_id: 'doc-1',
        title: 'Wahlprogramm',
        top_chunks: [
          {
            chunk_index: 0,
            preview: 'Vorschau',
            text: '| A | B |\n| --- | --- |\n| 1 | 2 |',
            chunk_type: 'table',
          },
        ],
      },
    ]);
    expect(expanded.chunk_type).toBe('table');
  });

  it('bildet einen alten Punkt ohne chunk_type unverändert ab', () => {
    const [expanded] = expandResultsToChunks([
      {
        document_id: 'doc-2',
        title: 'Altbestand',
        top_chunks: [{ chunk_index: 3, preview: 'Vorschau', text: 'Fließtext.' }],
      },
    ]);
    expect(expanded.chunk_type).toBeNull();
    expect(expanded.chunk_text).toBe('Fließtext.');
    expect(expanded.chunk_index).toBe(3);
  });

  it('bildet auch den Zweig ohne top_chunks ab', () => {
    const [expanded] = expandResultsToChunks([
      { document_id: 'doc-3', title: 'Ohne Chunks', chunk_text: 'Text.' },
    ]);
    expect(expanded.chunk_type).toBeNull();
  });
});

describe('buildReferencesMap', () => {
  it('trägt chunk_type in die Referenz', () => {
    const map = buildReferencesMap([
      {
        document_id: 'doc-1',
        source_url: null,
        title: 'T',
        snippet: 's',
        chunk_text: '| A |',
        filename: null,
        similarity: 0.9,
        chunk_index: 0,
        page_number: null,
        chunk_type: 'table',
      },
    ]);
    expect(map['1'].chunk_type).toBe('table');
  });

  it('lässt chunk_type null, wenn der Punkt es nicht trägt', () => {
    const map = buildReferencesMap([
      {
        document_id: 'doc-2',
        source_url: null,
        title: 'T',
        snippet: 's',
        chunk_text: 'Fließtext.',
        filename: null,
        similarity: 0.5,
        chunk_index: 1,
        page_number: null,
      },
    ]);
    expect(map['1'].chunk_type).toBeNull();
  });
});

describe('buildReferencesMap: Upload-Zeit ist kein Quellendatum', () => {
  const hit = (extra: Partial<ExpandedChunkResult>): ExpandedChunkResult => ({
    document_id: 'doc-1',
    source_url: null,
    title: 'Beschluss',
    snippet: 's',
    filename: null,
    similarity: 0.9,
    chunk_index: 0,
    page_number: null,
    ...extra,
  });

  it('führt ein reines created_at als uploaded_at, nicht als date', () => {
    const map = buildReferencesMap([hit({ created_at: '2026-03-12T10:00:00Z' })], {
      allowCreatedAt: true,
    });
    expect(map['1'].date).toBeNull();
    expect(map['1'].uploaded_at).toBe('2026-03-12T10:00:00Z');
  });

  it('lässt ein echtes Datum gewinnen und trägt dann keine Upload-Zeit', () => {
    const map = buildReferencesMap(
      [hit({ published_at: '2024-01-08', created_at: '2026-03-12T10:00:00Z' })],
      { allowCreatedAt: true }
    );
    expect(map['1'].date).toBe('2024-01-08');
    expect(map['1'].uploaded_at).toBeUndefined();
  });

  it('trägt ohne allowCreatedAt (Systemsammlung) keine Upload-Zeit', () => {
    const map = buildReferencesMap([hit({ created_at: '2026-03-12T10:00:00Z' })]);
    expect(map['1'].date).toBeNull();
    expect(map['1'].uploaded_at).toBeUndefined();
  });

  it('gibt die Upload-Zeit nicht als Zitatdatum weiter', () => {
    const map = buildReferencesMap([hit({ created_at: '2026-03-12T10:00:00Z' })], {
      allowCreatedAt: true,
    });
    const { citations, sources } = validateAndInjectCitations('Aussage [1].', map);
    expect(citations[0].date).toBeNull();
    expect(sources[0].date).toBeNull();
  });
});

describe('validateAndInjectCitations: Quellenlinks', () => {
  const ref = (document_id: string) => ({
    title: `Titel ${document_id}`,
    snippets: [['Vorschau']],
    description: null,
    date: null,
    source: 'qa_documents',
    document_id,
    source_url: null,
    filename: null,
    similarity_score: 0.9,
    chunk_index: 0,
    page_number: null,
  });
  const map = { '1': ref('doc-1'), '2': ref('doc-2') };

  it('zählt eine nur verlinkte Quelle als zitiert und lässt den Link stehen', () => {
    const out = validateAndInjectCitations('Aussage.[1] Siehe [Klimaplan](quelle:2).', map);
    expect(out.cleanDraft).toBe('Aussage.[cite:1] Siehe [Klimaplan](quelle:2).');
    expect(out.citations.map((c) => c.index)).toEqual(['1', '2']);
    expect(out.errors).toBeNull();
  });

  it('liest ein Zahlen-Label nicht als Marker', () => {
    const out = validateAndInjectCitations('[2024](quelle:1) und [1](quelle:2).[1]', map);
    expect(out.cleanDraft).toBe('[2024](quelle:1) und [1](quelle:2).[cite:1]');
    expect(out.errors).toBeNull();
  });

  it('macht aus einem Link auf eine unbekannte Quelle den blanken Titel', () => {
    const out = validateAndInjectCitations('Siehe [Erfunden](quelle:9).[1]', map);
    expect(out.cleanDraft).toBe('Siehe Erfunden.[cite:1]');
    expect(out.errors).toEqual(['Invalid citation [9]']);
  });

  it('teilt Gruppen-Marker weiter auf und lässt unbekannte Nummern stehen', () => {
    const out = validateAndInjectCitations('Aussage.[1, 2, 7]', map);
    expect(out.cleanDraft).toBe('Aussage.[cite:1][cite:2][7]');
    expect(out.errors).toEqual(['Invalid citation [7]']);
  });
});

describe('sourceTextForPrompt', () => {
  const tabelle = '| Programm | Satz |\n| --- | --- |\n| Heizungstausch | 30 Prozent |';

  const ref = (extra: Record<string, unknown>) => ({
    title: 'T',
    snippets: [['Vorschau']],
    description: null,
    date: null,
    source: 'qa_documents',
    document_id: 'doc-1',
    source_url: null,
    filename: null,
    similarity_score: 0.9,
    chunk_index: 0,
    page_number: null,
    ...extra,
  });

  it('behält die Zeilenumbrüche eines Tabellen-Chunks', () => {
    const out = sourceTextForPrompt(ref({ chunk_text: tabelle, chunk_type: 'table' }));
    expect(out.split('\n')).toHaveLength(3);
    expect(out).toContain('| Heizungstausch | 30 Prozent |');
  });

  it('kollabiert Fließtext weiterhin auf eine Zeile', () => {
    const out = sourceTextForPrompt(
      ref({ chunk_text: 'Erster Satz.\n\nZweiter   Satz.', chunk_type: 'text' })
    );
    expect(out).toBe('Erster Satz. Zweiter Satz.');
  });

  it('kollabiert einen alten Punkt ohne chunk_type wie bisher', () => {
    const out = sourceTextForPrompt(ref({ chunk_text: 'Erster Satz.\nZweiter Satz.' }));
    expect(out).toBe('Erster Satz. Zweiter Satz.');
  });

  it('deckelt eine Tabelle weiter bei maxChars', () => {
    const lang = ['| A | B |', '| --- | --- |', ...Array(200).fill('| x | y |')].join('\n');
    const out = sourceTextForPrompt(ref({ chunk_text: lang, chunk_type: 'table' }));
    expect(out.length).toBeLessThanOrEqual(1800);
  });

  it('lässt eine gedeckelte Tabelle mit einer ganzen Zeile enden', () => {
    // Der Schnitt bei maxChars landet mitten in einer Zeile; die angeschnittene
    // Zeile ordnet keine Zelle mehr einer Spalte zu und muss wegfallen.
    const lang = [
      '| Kommune | Betrag |',
      '| --- | --- |',
      ...Array(200).fill('| Musterstadt | 125000 Euro |'),
    ].join('\n');
    const out = sourceTextForPrompt(ref({ chunk_text: lang, chunk_type: 'table' }));
    const zeilen = out.split('\n');

    expect(zeilen[zeilen.length - 1].endsWith('|')).toBe(true);
    expect(zeilen[zeilen.length - 1]).toBe('| Musterstadt | 125000 Euro |');
  });

  it('wirft eine Zeile weg, deren Schnitt hinter einem inneren Trenner liegt', () => {
    // Fünf Spalten; der Deckel sitzt genau hinter dem vierten `|` der letzten
    // Zeile. Die Zeile endet dann sauber auf `|` und hat trotzdem die Spalte E
    // verloren — sie darf nicht als ganze Zeile durchgehen.
    const kopf = '| A | B | C | D | E |';
    const trenner = '| --- | --- | --- | --- | --- |';
    const zeile = '| 1 | 2 | 3 | 4 | 5 |';
    const text = [kopf, trenner, zeile, zeile].join('\n');
    const maxChars = text.lastIndexOf('| 5 |') + 1;
    expect(text.slice(0, maxChars).endsWith('| 4 |')).toBe(true);

    const out = sourceTextForPrompt(ref({ chunk_text: text, chunk_type: 'table' }), maxChars);
    expect(out.split('\n')).toEqual([kopf, trenner, zeile]);
  });

  it('behält die letzte Zeile, wenn der Schnitt genau auf einem Zeilenende liegt', () => {
    const text = [tabelle, '| Dämmung | 20 Prozent |'].join('\n');
    const maxChars = tabelle.length;
    const out = sourceTextForPrompt(ref({ chunk_text: text, chunk_type: 'table' }), maxChars);
    expect(out.split('\n')).toHaveLength(3);
  });

  it('kürzt eine Tabelle, die ganz ins Fenster passt, um keine Zeile', () => {
    const out = sourceTextForPrompt(ref({ chunk_text: tabelle, chunk_type: 'table' }));
    expect(out.split('\n')).toHaveLength(3);
  });

  it('wirft leere Zeilen aus der Tabelle', () => {
    const out = sourceTextForPrompt(
      ref({ chunk_text: '| A |\n\n| --- |\n\n| 1 |', chunk_type: 'table' })
    );
    expect(out.split('\n')).toHaveLength(3);
  });
});

/**
 * #3166: Auf einer server-seitig fusionierten Sammlung ist `similarity` ein
 * Fusionswert und kein Kosinus — die 0,35 in `filterAndSortResults` ist aber
 * als Kosinus geschrieben (dieselbe Zahl steht in den Tiefenprofilen und in
 * NotebookQAService). Geschnitten wird deshalb auf dem gemessenen dichten
 * Kosinus, wo einer vorliegt, und sonst wie bisher.
 */
const cut = (
  doc: string,
  similarity: number,
  denseSimilarity?: number | null
): ExpandedChunkResult => ({
  document_id: doc,
  source_url: null,
  title: doc,
  snippet: doc,
  filename: null,
  similarity,
  chunk_index: 0,
  page_number: null,
  ...(denseSimilarity !== undefined && { dense_similarity: denseSimilarity }),
});

describe('filterAndSortResults schneidet auf dem dichten Kosinus', () => {
  it('wirft einen hohen Fusionswert mit zu kleinem Kosinus weg', () => {
    // Genau die Naht aus #3166: RRF liefert auf Rang 1 ≈ 1,0, der Chunk ist
    // aber nur zu 0,21 ähnlich. Vor der Reparatur überlebte er die Schwelle.
    const results = filterAndSortResults([cut('a', 0.98, 0.21)], { threshold: 0.35 });
    expect(results).toHaveLength(0);
  });

  it('behält einen niedrigen Fusionswert mit ausreichendem Kosinus', () => {
    // Und die Gegenrichtung: DBSF läuft nahe 0 aus, der Chunk ist trotzdem nah.
    const results = filterAndSortResults([cut('b', 0.04, 0.62)], { threshold: 0.35 });
    expect(results.map((r) => r.document_id)).toEqual(['b']);
  });

  it('fällt ohne dichten Kosinus auf similarity zurück', () => {
    // Der Alt-Pfad und jedes Dokument, dessen Chunks alle aus der BM25-Lane
    // stammen. Beide Formen der Abwesenheit müssen gleich behandelt werden.
    const results = filterAndSortResults(
      [cut('kein-feld', 0.4), cut('null-feld', 0.4, null), cut('zu-klein', 0.2)],
      { threshold: 0.35 }
    );
    expect(results.map((r) => r.document_id)).toEqual(['kein-feld', 'null-feld']);
  });

  it('behandelt einen Kosinus von exakt 0 als Messwert, nicht als Abwesenheit', () => {
    const results = filterAndSortResults([cut('c', 0.9, 0)], { threshold: 0.35 });
    expect(results).toHaveLength(0);
  });

  it('sortiert weiter auf similarity, nicht auf dem Kosinus', () => {
    // Der Fusionswert bleibt das Ranking-Signal — sonst wäre der auf dem
    // qa-Pfad gemessene dbsf-Vorsprung weg. Neu ist nur, WORAUF geschnitten
    // wird.
    const results = filterAndSortResults(
      [cut('niedriger-fusionswert', 0.5, 0.95), cut('hoeherer-fusionswert', 0.9, 0.5)],
      { threshold: 0.35 }
    );
    expect(results.map((r) => r.document_id)).toEqual([
      'hoeherer-fusionswert',
      'niedriger-fusionswert',
    ]);
  });
});

describe('expandResultsToChunks reicht den dichten Kosinus durch', () => {
  it('trägt dense_similarity_score in dense_similarity, im Zweig mit top_chunks', () => {
    const [expanded] = expandResultsToChunks([
      {
        document_id: 'doc-1',
        title: 'Wahlprogramm',
        similarity_score: 0.98,
        dense_similarity_score: 0.42,
        top_chunks: [{ chunk_index: 0, preview: 'Vorschau', text: 'Fließtext.' }],
      },
    ]);
    expect(expanded?.similarity).toBe(0.98);
    expect(expanded?.dense_similarity).toBe(0.42);
  });

  it('trägt ihn auch im Zweig ohne top_chunks', () => {
    const [expanded] = expandResultsToChunks([
      {
        document_id: 'doc-2',
        title: 'Ohne Chunks',
        chunk_text: 'Text.',
        similarity_score: 0.5,
        dense_similarity_score: 0.31,
      },
    ]);
    expect(expanded?.dense_similarity).toBe(0.31);
  });

  it('lässt das Feld weg, wo die Suchschicht keinen Kosinus geliefert hat', () => {
    const [expanded] = expandResultsToChunks([
      { document_id: 'doc-3', title: 'Alt-Pfad', chunk_text: 'Text.', similarity_score: 0.5 },
    ]);
    expect(expanded).not.toHaveProperty('dense_similarity');
  });
});

describe('reserveBestPassagePerSource', () => {
  // Ranked as the search returns them: every passage carries its document's score.
  const p = (document_id: string, chunk_index: number, collection_id = 'c1') =>
    ({ document_id, chunk_index, collection_id, similarity: 0.9 }) as ExpandedChunkResult;
  const ids = (rows: ExpandedChunkResult[]) => rows.map((r) => `${r.document_id}${r.chunk_index}`);

  it('lets a weak source in with its best passage instead of cutting it whole', () => {
    const ranked = [p('a', 1), p('a', 2), p('a', 3), p('a', 4), p('b', 1), p('b', 2), p('c', 7)];
    expect(ids(reserveBestPassagePerSource(ranked, 6))).toEqual([
      'a1',
      'a2',
      'a3',
      'a4',
      'b1',
      'c7',
    ]);
  });

  it('refills by score, so the strongest source keeps its depth', () => {
    const ranked = [p('a', 1), p('a', 2), p('a', 3), p('b', 1), p('b', 2), p('b', 3), p('c', 1)];
    expect(ids(reserveBestPassagePerSource(ranked, 6))).toEqual([
      'a1',
      'a2',
      'a3',
      'b1',
      'b2',
      'c1',
    ]);
  });

  it('reserves at most half the window when the pool has as many sources as slots', () => {
    const ranked = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((d) => [p(d, 1), p(d, 2)]);
    const out = reserveBestPassagePerSource(ranked, 6);
    expect(ids(out)).toEqual(['a1', 'a2', 'b1', 'b2', 'c1', 'c2']);
  });

  it('treats the same document id in two collections as two sources', () => {
    const ranked = [
      p('a', 1, 'c1'),
      p('a', 2, 'c1'),
      p('a', 3, 'c1'),
      p('a', 4, 'c1'),
      p('a', 1, 'c2'),
    ];
    expect(reserveBestPassagePerSource(ranked, 4).map((r) => r.collection_id)).toContain('c2');
  });

  it('returns everything when the pool fits the window', () => {
    const ranked = [p('a', 1), p('b', 1)];
    expect(reserveBestPassagePerSource(ranked, 10)).toEqual(ranked);
  });
});

describe('deduplicateResults', () => {
  const r = (
    document_id: string,
    chunk_index: number,
    chunk_text: string,
    title = 'Statut.pdf',
    collection_id = 'c1'
  ) => ({ document_id, chunk_index, chunk_text, title, collection_id }) as ExpandedChunkResult;

  it('drops a chunk with the same document and index', () => {
    expect(deduplicateResults([r('a', 1, 'x'), r('a', 1, 'y')])).toHaveLength(1);
  });

  it('drops the identical text of a second upload of the same file, keeping the first', () => {
    const out = deduplicateResults([
      r('original', 3, 'Das Statut tritt am 1. Mai in Kraft.'),
      r('kopie', 3, 'Das Statut  tritt am 1. Mai\nin Kraft.'),
      r('kopie', 4, 'Anderer Text.'),
    ]);
    expect(out.map((x) => `${x.document_id}:${x.chunk_index}`)).toEqual(['original:3', 'kopie:4']);
  });

  it('keeps two different sources that quote the same paragraph verbatim', () => {
    const quote = '§ 3 Abs. 2: Die Mitgliederversammlung ist beschlussfähig.';
    const out = deduplicateResults([
      r('lv-berlin', 2, quote, 'Beschluss LV Berlin.pdf'),
      r('lv-hamburg', 5, quote, 'Beschluss LV Hamburg.pdf'),
    ]);
    expect(out.map((x) => x.document_id)).toEqual(['lv-berlin', 'lv-hamburg']);
  });

  it('keeps the same file in two collections apart when the collection is part of the key', () => {
    const out = deduplicateResults(
      [
        r('a', 1, 'Gleicher Text.', 'Statut.pdf', 'c1'),
        r('b', 1, 'Gleicher Text.', 'Statut.pdf', 'c2'),
      ],
      true
    );
    expect(out).toHaveLength(2);
  });

  it('keeps chunks without text apart', () => {
    expect(deduplicateResults([r('a', 1, ''), r('b', 1, '')])).toHaveLength(2);
  });
});

describe('filterAndSortResults priority', () => {
  it('high sorts above a slightly stronger normal hit', () => {
    const results = filterAndSortResults(
      [{ ...cut('wahlprogramm', 0.8), priority: 'high' }, cut('pm', 0.81)],
      { threshold: 0.35 }
    );
    expect(results.map((r) => r.document_id)).toEqual(['wahlprogramm', 'pm']);
  });

  it('priority never rescues a hit below the threshold', () => {
    const results = filterAndSortResults([{ ...cut('schwach', 0.34), priority: 'high' }], {
      threshold: 0.35,
    });
    expect(results).toHaveLength(0);
  });

  it('no priority keeps the old order', () => {
    const results = filterAndSortResults([cut('a', 0.7), cut('b', 0.75)], { threshold: 0.35 });
    expect(results.map((r) => r.document_id)).toEqual(['b', 'a']);
  });
});

describe('priority and content_type travel with the result', () => {
  it('expandResultsToChunks carries content_type from top_chunks[0]', () => {
    const [expanded] = expandResultsToChunks([
      {
        document_id: 'doc-1',
        title: 'Beschluss',
        top_chunks: [{ chunk_index: 0, preview: 'x', content_type: 'beschluss' }],
      },
    ]);
    expect(expanded.content_type).toBe('beschluss');
  });

  it('buildReferencesMap carries priority', () => {
    const refs = buildReferencesMap([{ ...cut('a', 0.9), priority: 'high' }]);
    expect(refs['1'].priority).toBe('high');
  });
});
