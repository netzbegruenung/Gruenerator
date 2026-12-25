/**
 * Der Vorab-Seed: die angehängten Dokumente werden EINMAL abgerufen, bevor der
 * Planer seinen ersten Zug macht.
 *
 * Eigene Datei und nicht in `catalogAssembly.vitest.ts`, obwohl die Funktion
 * dort wohnt: der Seed braucht ein gemocktes `searchNode`, und in der grossen
 * Nachbardatei — die über `assembleToolCatalog` den halben Werkzeugkatalog
 * lädt — wurde ein Fehler aus diesem Mock dem Test zusätzlich als Fehlschlag
 * angelastet, obwohl er gefangen war. Getrennt laufen beide sauber.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ATTACHED_DOC_SNIPPET_CHARS } from './attachedDocuments.js';
import { rehydrateCarriedSources, seedAttachedDocuments } from './catalogAssembly.js';
import { createSourceRegistry } from './sourceRegistry.js';

import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';

const fanout = vi.hoisted(() => vi.fn<(...a: unknown[]) => Promise<unknown>>());
vi.mock('../../../../agents/langgraph/ChatGraph/nodes/searchNode.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  executeMultiDocFanout: (...a: unknown[]) => fanout(...a),
}));
/**
 * Die beiden Kanäle sind der Kern — der Schreiber liest die Quellenregistry,
 * der Planer sieht sie nie und braucht das Ergebnis als Werkzeug-Wiedergabe.
 * Fiele einer weg, wäre der Ausfall vom 23.08.2026 zur Hälfte wieder da: mit
 * Quellen, aber einem Planer, der weitersucht — oder umgekehrt.
 */
describe('seedAttachedDocuments', () => {
  const stateWith = (over: Record<string, unknown> = {}) =>
    ({
      documentSources: [{ kind: 'document_chat', id: 'doc-1', label: 'Beschluss.pdf' }],
      searchQuery: 'Zusammenfassung des PDFs',
      lastUserTextNoMentions: 'fasse das pdf zusammen',
      agentConfig: { userId: 'u1' },
      ...over,
    }) as unknown as ChatGraphState;

  const hit = {
    source: 'documentchat:doc-1',
    title: 'Beschluss.pdf',
    content: 'Radverkehr wird ausgebaut.',
    relevance: 0.8,
  };

  const run = (state: ChatGraphState, over: Record<string, unknown> = {}) => {
    const sourceRegistry = createSourceRegistry();
    return seedAttachedDocuments({
      state,
      sourceRegistry,
      toolName: 'dokumente_lesen',
      isMounted: true,
      onInfo: () => {},
      onError: () => {},
      ...over,
    }).then((seeded) => ({ ...seeded, sourceRegistry }));
  };

  beforeEach(() => fanout.mockReset());

  /**
   * Der Deckel ist die Retrieval-Qualität dieses Turns: was hier abgeschnitten
   * wird, sieht der Schreiber nie. Beim Standardmass von 1500 blieb von einem
   * angehängten Dokument nach dem Anheben des Ausschnitts genau ein Chunk übrig
   * — Tiefe statt Breite, während die Frage nach den Löschfristen beides
   * brauchte.
   */
  it('gibt dem Anhang mehr Platz als einem gewöhnlichen Suchtreffer', async () => {
    const long = 'y'.repeat(ATTACHED_DOC_SNIPPET_CHARS - 100);
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [{ ...hit, content: long }] },
      searchedCollections: [],
      errors: [],
    });

    const { sourceRegistry } = await run(stateWith());

    expect(sourceRegistry.renderAll()).toContain(long);
  });

  it('trägt die Treffer zitierbar ein, aber nicht als frühere Recherche', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [hit] },
      searchedCollections: [],
      errors: [],
    });

    const { sourceRegistry } = await run(stateWith());

    // `seedCarried` würde `prior` setzen — Ehrlichkeitshinweis „frühere
    // Recherche". Ein Dokument, das gerade hochgeladen wurde, ist keine
    // Alt-Recherche, also steht es in `size` und ist zitierbar.
    expect(sourceRegistry.size).toBe(1);
    expect(sourceRegistry.carriedSize).toBe(0);
  });

  /**
   * Der Vorab-Abruf ist nicht die Arbeit des Planers, und beide Wächter, die
   * gegen `freshSize` budgetieren, urteilen über genau die.
   *
   * `emptyResultFallback` erzwingt die Websuche, wenn die interne Suche lief
   * und leer blieb — mit den geseedeten Passagen im Zähler bliebe sie aus.
   * `checkSearchBudget` deckelt bei `MAX_SOURCES` (20): zwölf geseedete Chunks
   * nähmen 60 % weg, bevor der erste Aufruf läuft.
   */
  it('zählt nicht als Recherche des Planers', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [hit] },
      searchedCollections: [],
      errors: [],
    });

    const { sourceRegistry } = await run(stateWith());

    expect(sourceRegistry.freshSize).toBe(0);
  });

  it('zählt ab dem Moment mit, in dem der Planer denselben Chunk selbst findet', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [hit] },
      searchedCollections: [],
      errors: [],
    });

    const { sourceRegistry } = await run(stateWith());
    sourceRegistry.register([hit]);

    // Dieselbe Regel wie bei `prior`: wiedergefunden heisst gefunden — und
    // unter DERSELBEN Nummer, nicht als zweiter Chip.
    expect(sourceRegistry.freshSize).toBe(1);
    expect(sourceRegistry.size).toBe(1);
  });

  it('zeigt dem Planer den Abruf als Werkzeug-Paar', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [hit] },
      searchedCollections: [],
      errors: [],
    });

    const { replay } = await run(stateWith());

    expect(replay).toHaveLength(2);
    expect(replay[0]?.role).toBe('assistant');
    expect(replay[1]?.role).toBe('tool');
    const call = (replay[0]?.content as { toolName: string; toolCallId: string }[])[0];
    const result = (replay[1]?.content as { toolCallId: string; output: { value: string } }[])[0];
    expect(call?.toolName).toBe('dokumente_lesen');
    // Aufruf und Ergebnis MÜSSEN dieselbe id tragen, sonst weist mistral-common
    // die Nachrichtenfolge ab.
    expect(result?.toolCallId).toBe(call?.toolCallId);
    expect(result?.output.value).toContain('Radverkehr wird ausgebaut.');
  });

  it('erdet den Schreiber auch dann, wenn das Werkzeug nicht montiert ist', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [hit] },
      searchedCollections: [],
      errors: [],
    });

    const { replay, delivered, sourceRegistry } = await run(stateWith(), { isMounted: false });

    // Ohne Montage darf der Replay nicht auf ein Werkzeug zeigen, das es diesen
    // Turn nicht gibt — die Quellen bleiben trotzdem.
    expect(replay).toEqual([]);
    expect(sourceRegistry.size).toBe(1);
    // …und `delivered` bleibt wahr. Es beantwortet eine andere Frage als der
    // Replay: `shouldForceFirstToolCall` fragt, ob der Stoff da IST, nicht ob
    // der Planer ihn als Werkzeugaufruf zu sehen bekommt. Am leeren Replay
    // abgelesen würde der Zwang hier fälschlich wieder zuschlagen.
    expect(delivered).toBe(true);
  });

  it('rührt einen Turn ohne angehängte Dokumente nicht an', async () => {
    const { replay, delivered, sourceRegistry } = await run(stateWith({ documentSources: [] }));

    expect(replay).toEqual([]);
    expect(delivered).toBe(false);
    expect(sourceRegistry.size).toBe(0);
    expect(fanout).not.toHaveBeenCalled();
  });

  // Live 27.10.2026: der Tabellenauszug als Quelle [1] stach das berechnete
  // Ergebnis aus — der Schreiber zitierte B-0142 statt B-0060.
  it('legt mit montiertem tabelle_auswerten keinen Tabellenauszug als Quelle hin', async () => {
    const table = {
      ...hit,
      source: 'documentchat:doc-2',
      title: 'Buchungen.xlsx',
      content: '| B-0142 |',
    };
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [hit], 'doc-2': [table] },
      searchedCollections: [],
      errors: [],
    });
    const state = stateWith({
      documentSources: [
        { kind: 'document_chat', id: 'doc-1', label: 'Beschluss.pdf' },
        { kind: 'document_chat', id: 'doc-2', label: 'Buchungen.xlsx' },
      ],
    });

    const { sourceRegistry } = await run(state, { skipTables: true });

    expect(sourceRegistry.renderAll()).toContain('Radverkehr wird ausgebaut.');
    expect(sourceRegistry.renderAll()).not.toContain('B-0142');
  });

  // #6174, live 01.12.2026: die Tabellenzeilen aus dem PDF-Text lagen als
  // Quelle vor, und das Modell zählte selbst statt `tabelle_auswerten` zu rufen.
  it('legt auch kein PDF hin, dessen Tabelle als CSV gerechnet wird', async () => {
    const pdf = {
      ...hit,
      source: 'documentchat:doc-2',
      title: 'Umfrage.pdf',
      content: '| 412 | Nordviertel |',
    };
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [hit], 'doc-2': [pdf] },
      searchedCollections: [],
      errors: [],
    });
    const state = stateWith({
      documentSources: [
        { kind: 'document_chat', id: 'doc-1', label: 'Beschluss.pdf' },
        { kind: 'document_chat', id: 'doc-2', label: 'Umfrage.pdf' },
      ],
      turnTabularTexts: [{ name: 'Umfrage (Tabelle).csv', text: 'ID\n412\n' }],
    });

    const { sourceRegistry } = await run(state, { skipTables: true });

    expect(sourceRegistry.renderAll()).toContain('Radverkehr wird ausgebaut.');
    expect(sourceRegistry.renderAll()).not.toContain('Nordviertel');
  });

  /**
   * Support 12/2026: ein PDF mit einer Tabelle irgendwo darin bekam eine
   * abgeleitete CSV, `tabelle_auswerten` hing, und der Filter warf das GANZE
   * PDF aus den Quellen. Auf „Was ist das für ein Dokument?" antwortete das
   * Modell „du hast kein Dokument angehängt". Weg darf nur die Tabelle.
   */
  it('behält den Fließtext eines PDFs, dessen Tabelle gerechnet wird', async () => {
    const pdf = {
      ...hit,
      source: 'documentchat:doc-1',
      title: 'Datenschutz.pdf',
      content:
        'Server-Logs werden 7 Tage gespeichert.\n\n| Art | Frist |\n| --- | --- |\n| Logs | 7 Tage |',
    };
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [pdf] },
      searchedCollections: [],
      errors: [],
    });
    const state = stateWith({
      documentSources: [{ kind: 'document_chat', id: 'doc-1', label: 'Datenschutz.pdf' }],
      turnTabularTexts: [{ name: 'Datenschutz (Tabelle).csv', text: 'Art,Frist\n' }],
    });

    const { delivered, sourceRegistry, writerNote } = await run(state, { skipTables: true });

    expect(delivered).toBe(true);
    expect(sourceRegistry.renderAll()).toContain('Server-Logs werden 7 Tage gespeichert.');
    expect(sourceRegistry.renderAll()).not.toContain('| Logs | 7 Tage |');
    expect(writerNote).toContain('„Datenschutz.pdf"');
    expect(writerNote).toContain('tabelle_auswerten');
  });

  /**
   * Die Person soll erfahren, was das Modell sieht. Ein großer Anhang steht
   * nicht im Prompt; findet der Abruf nichts, hätte der Schreiber sonst keine
   * Spur der Datei.
   */
  it('sagt dem Schreiber, dass die Datei angehängt ist, auch ohne Treffer', async () => {
    fanout.mockResolvedValue({ perSourceResults: {}, searchedCollections: [], errors: [] });

    const { delivered, writerNote } = await run(stateWith());

    expect(delivered).toBe(false);
    expect(writerNote).toContain('„Beschluss.pdf"');
    expect(writerNote).toContain('behaupte NIE, es sei keine Datei angehängt');
    expect(writerNote).toContain('keine passende Passage');
    expect(writerNote).toContain('dokumente_lesen');
  });

  it('nennt kein Lesewerkzeug, das nicht montiert ist', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [hit] },
      searchedCollections: [],
      errors: [],
    });

    const { writerNote } = await run(stateWith(), { isMounted: false });

    expect(writerNote).toContain('nur die Passagen');
    expect(writerNote).not.toContain('dokumente_lesen');
  });

  it('schreibt keine Notiz für ein Notebook ohne angehängte Datei', async () => {
    fanout.mockResolvedValue({ perSourceResults: {}, searchedCollections: [], errors: [] });
    const notebook = { kind: 'notebook', id: 'nb-1', label: 'Verkehr', collectionIds: ['c1'] };

    const { writerNote } = await run(stateWith({ documentSources: [notebook] }));

    expect(writerNote).toBe('');
  });

  // Ein gewähltes Notebook läuft im Loop (routing.ts, Phase 7); ohne den Seed
  // beantwortete er die Frage am Notebook vorbei.
  it('ruft auch das gewählte Notebook ab', async () => {
    fanout.mockResolvedValue({
      perSourceResults: {
        'nb-1': [{ ...hit, source: 'gruenerator:nb', content: 'Beschlusslage Verkehr.' }],
      },
      searchedCollections: [],
      errors: [],
    });
    const notebook = { kind: 'notebook', id: 'nb-1', label: 'Verkehr', collectionIds: ['c1'] };
    const state = stateWith({ documentSources: [notebook] });

    const { sourceRegistry } = await run(state);

    expect(fanout.mock.calls[0]?.[1]).toEqual([notebook]);
    expect(sourceRegistry.renderAll()).toContain('Beschlusslage Verkehr.');
  });

  /**
   * Live 25.11.2026: „suche nur im notebook" nach „was haben wir beschlossen".
   * Die Art kam beim Fan-out nicht an, und der Planer, der nur `{query}` sah,
   * suchte dieselbe Frage mit Beschluss-Filter ein zweites Mal.
   */
  it('reicht die Dokumentart des Turns durch und sagt sie dem Planer', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'nb-1': [{ ...hit, source: 'gruenerator:hessen' }] },
      searchedCollections: [],
      errors: [],
    });
    const notebook = { kind: 'notebook', id: 'nb-1', label: 'Hessen', collectionIds: ['hessen'] };
    const state = stateWith({
      documentSources: [notebook],
      detectedFilters: { content_type: 'beschluss' },
    });

    const { replay } = await run(state);

    expect(fanout.mock.calls[0]?.[3]).toMatchObject({ contentType: ['beschluss'] });
    const result = JSON.stringify(replay[1]);
    expect(result).toContain('Gefiltert auf Inhaltstyp beschluss.');
    // Im Aufruf steht nur, was `dokumente_lesen` als Argument kennt.
    expect(JSON.stringify(replay[0])).not.toContain('contentType');
  });

  it('ohne Dokumentart bleibt der Abruf ungefiltert', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'nb-1': [{ ...hit, source: 'gruenerator:hessen' }] },
      searchedCollections: [],
      errors: [],
    });
    const notebook = { kind: 'notebook', id: 'nb-1', label: 'Hessen', collectionIds: ['hessen'] };
    const { replay } = await run(stateWith({ documentSources: [notebook] }));

    expect(fanout.mock.calls[0]?.[3]).not.toHaveProperty('contentType');
    expect(JSON.stringify(replay[1])).not.toContain('Gefiltert auf');
  });

  it('ohne tabelle_auswerten bleibt der Tabellenauszug zitierbar', async () => {
    fanout.mockResolvedValue({
      perSourceResults: { 'doc-1': [{ ...hit, title: 'Buchungen.xlsx', content: '| B-0142 |' }] },
      searchedCollections: [],
      errors: [],
    });

    const { sourceRegistry } = await run(stateWith());

    expect(sourceRegistry.renderAll()).toContain('B-0142');
  });

  it('bleibt still, wenn der Abruf nichts findet', async () => {
    fanout.mockResolvedValue({ perSourceResults: {}, searchedCollections: [], errors: [] });

    const { replay, delivered, sourceRegistry } = await run(stateWith());

    expect(replay).toEqual([]);
    // Kein Treffer heisst kein Stoff — der Zwang muss hier greifen.
    expect(delivered).toBe(false);
    expect(sourceRegistry.size).toBe(0);
  });

  it('reisst den Turn nicht mit, wenn der Abruf scheitert', async () => {
    // Ein kaputtes Ergebnis statt eines geworfenen Fehlers: vitest rechnet einen
    // Wurf aus dem Mock dem Test zusätzlich als Fehlschlag an, auch wenn er
    // gefangen wird. Der Zweig ist derselbe — `Object.values(null)` wirft
    // innerhalb desselben try.
    fanout.mockResolvedValue({ perSourceResults: null });
    const onError = vi.fn();

    const { replay, delivered } = await run(stateWith(), { onError });

    expect(replay).toEqual([]);
    expect(delivered).toBe(false);
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe('rehydrateCarriedSources — Tabellen', () => {
  const prior = [
    { source: 's1', title: 'Beschluss.pdf', content: 'Radverkehr wird ausgebaut.' },
    { source: 's2', title: 'Buchungen.xlsx', content: '| B-0142 |' },
  ];
  const run = async (skipTables: boolean) => {
    const sourceRegistry = createSourceRegistry();
    await rehydrateCarriedSources({
      threadId: 't1',
      sourceRegistry,
      toolHistory: { sources: () => prior } as never,
      skipTables,
      onInfo: () => {},
      onError: () => {},
    });
    return sourceRegistry.renderAll();
  };

  it('führt mit montiertem tabelle_auswerten keinen Tabellenauszug mit', async () => {
    const rendered = await run(true);
    expect(rendered).toContain('Radverkehr wird ausgebaut.');
    expect(rendered).not.toContain('B-0142');
  });

  it('führt ihn ohne das Werkzeug weiter mit', async () => {
    expect(await run(false)).toContain('B-0142');
  });
});
