import { describe, it, expect, vi } from 'vitest';

import {
  buildSystemMessage,
  formatSearchContext,
  formatTabularComputeGuidance,
  getModeGuidance,
  citableSourcesAvailable,
  truncateDocument,
  limitMaterialTexts,
  formatThreadAttachmentsContext,
  restoreAttachmentsDroppedWithHistory,
} from './respondNode.js';
import { NO_CAPABILITY_DENIAL_RULE } from './artifactInventory.js';
import { PASTED_TEXT_HEADING } from '../../../../routes/chat/services/attachmentProcessingService.js';

import type {
  ChatGraphState,
  ComputeData,
  SearchResult,
  ThreadAttachment,
  TurnMaterialItem,
} from '../types.js';
import { type AgentConfig } from '../../../../routes/chat/agents/types.js';

vi.mock('../../../../utils/logger.js', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

function makeResults(n: number): SearchResult[] {
  return Array.from({ length: n }, (_, i) => ({
    source: `gruenerator:test-${i}`,
    title: `Result ${i}`,
    content: `Content for result ${i}`.repeat(5),
    relevance: 0.8,
  }));
}

function makeState(overrides: Partial<ChatGraphState> = {}): ChatGraphState {
  return {
    intent: 'research',
    searchResults: makeResults(4),
    searchQuery: 'wer ist moritz wächter',
    researchBrief: null,
    documentSources: [],
    perSourceResults: {},
    documentChatIds: [],
    notebookCollectionIds: [],
    notebookDocumentIds: [],
    searchSources: ['web'],
    complexity: 'simple',
    // Default to a run_python-capable client (web) so the pandas-guidance
    // assertions below exercise the historical behavior; capability-less
    // clients (mobile/voice) are covered explicitly.
    clientCanRunPython: true,
    ...overrides,
  } as unknown as ChatGraphState;
}

function makeComputeResult(overrides: Partial<ComputeData> = {}): ComputeData {
  return {
    operation: 'Zeichen zählen',
    entries: [
      { label: 'Zeichen (inkl. Leerzeichen)', value: '591' },
      { label: 'Wörter (durch Leerzeichen getrennt)', value: '100' },
    ],
    summary: '591 Zeichen (inkl. Leerzeichen), 100 Wörter, 1 Zeile.',
    ...overrides,
  };
}

describe('truncateDocument', () => {
  const long = 'A'.repeat(10_000);

  it('returns short text untouched', () => {
    expect(truncateDocument('kurz', 500)).toBe('kurz');
  });

  it('keeps intro and outro at a generous limit', () => {
    const out = truncateDocument(long + 'ZZZ', 2000);
    expect(out.startsWith('AAAA')).toBe(true);
    expect(out.endsWith('ZZZ')).toBe(true);
    expect(out).toContain('Zeichen gekürzt');
  });

  // The arithmetic used to produce outroLength === 0 here, and `slice(-0)` is
  // `slice(0)` — the cap returned the WHOLE text. 150 is exactly the per-chunk
  // floor in formatSourceChunks, so this fired on the multi-chunk path.
  it('caps instead of expanding at the 150-char floor', () => {
    const out = truncateDocument(long, 150);
    expect(out.length).toBeLessThan(300);
    expect(out).not.toBe(long);
  });

  it('caps instead of expanding below the floor', () => {
    for (const limit of [10, 50, 100, 149]) {
      const out = truncateDocument(long, limit);
      expect(out.length, `limit=${limit}`).toBeLessThan(200);
      expect(out, `limit=${limit}`).not.toBe(long);
    }
  });

  it('never returns more than it was given', () => {
    for (const limit of [1, 60, 149, 150, 151, 400, 5000]) {
      expect(truncateDocument(long, limit).length, `limit=${limit}`).toBeLessThan(long.length);
    }
  });
});

describe('truncateDocument — mit Anfrage (#2824)', () => {
  /** Antwort weit hinten: genau der Fall, den 60/40 wegschneidet. */
  const filler = Array.from(
    { length: 40 },
    (_, i) =>
      `## Abschnitt ${i}\n\nAllgemeine Ausführungen zu Zuständigkeiten und Zeitplänen im Haus.`
  ).join('\n\n');
  const doc = `${filler}\n\n## Löschfristen\n\nDie Löschfristen betragen sechs Monate.\n\n${filler}`;

  it('behält die Passage zur Frage, wo der 60/40-Schnitt sie verlöre', () => {
    const positional = truncateDocument(doc, 1200);
    expect(positional).not.toContain('Die Löschfristen betragen');

    const focused = truncateDocument(doc, 1200, 'Wie lang sind die Löschfristen?');
    expect(focused).toContain('Die Löschfristen betragen');
    expect(focused.length).toBeLessThanOrEqual(1200);
  });

  it('fällt ohne verwertbares Signal auf den alten Schnitt zurück', () => {
    // Byte-gleich: das ist die Zusicherung, die alle Aufrufer ohne Anfrage tragen.
    expect(truncateDocument(doc, 1200, '')).toBe(truncateDocument(doc, 1200));
    expect(truncateDocument(doc, 1200, 'und was ist mit dem')).toBe(truncateDocument(doc, 1200));
  });

  it('fällt zurück, wenn der Begriff überall gleich oft steht', () => {
    // „fasse das Dokument zusammen" darf keine beliebige Auswahl auslösen.
    const flat = Array.from(
      { length: 60 },
      (_, i) => `## Teil ${i}\n\nDieses Dokument beschreibt das Dokument und seine Teile.`
    ).join('\n\n');
    expect(truncateDocument(flat, 1200, 'fasse das Dokument zusammen')).toBe(
      truncateDocument(flat, 1200)
    );
  });
});

describe('limitMaterialTexts — fair per-document split (M1/M3)', () => {
  const total = (texts: string[]): number => texts.reduce((n, t) => n + t.length, 0);

  it('keeps all N documents instead of dropping the last one under budget pressure', () => {
    // Old first-come-first-served behavior exhausted the budget on A and B,
    // dropping C entirely — the exact failure mode of a 3-file comparison.
    const out = limitMaterialTexts(
      ['A'.repeat(8000), 'B'.repeat(8000), 'C'.repeat(8000)],
      undefined,
      10_000
    );
    expect(out).toHaveLength(3);
    for (const text of out) expect(text.length).toBeGreaterThan(1000);
  });

  it('leaves a single document untouched under a generous budget', () => {
    const solo = 'A'.repeat(500);
    expect(limitMaterialTexts([solo], undefined, 10_000)).toEqual([solo]);
  });

  it('gives every document at least the minimum floor even with many attachments', () => {
    const out = limitMaterialTexts(
      Array.from({ length: 10 }, (_, i) => `F${i} ${'x'.repeat(5000)}`),
      undefined,
      5_000
    );
    out.forEach((text, i) => expect(text).toContain(`F${i}`));
  });

  // #5429: gemessen auf master 7d9fdb0260 — 34.405 Zeichen rein, 34.522 raus bei
  // 20.000 Budget, 30 `---` im Text, und jede `### Termin N`-Zeile im Hinweis
  // „nicht einbezogen", obwohl ihr Text im Prompt stand.
  it('treats ### headings inside a paste as text, not as documents', () => {
    const paste = Array.from(
      { length: 30 },
      (_, i) =>
        `### Termin ${i + 1}\n### Ort ${i + 1}\n${'Beschreibung der Veranstaltung. '.repeat(35)}`
    ).join('\n\n');
    const [out] = limitMaterialTexts([paste], undefined, 20_000);
    expect(paste.length).toBeGreaterThan(30_000);
    expect(out!.length).toBeLessThan(paste.length);
    expect(out).not.toContain('nicht einbezogen');
    expect(out).not.toContain('---');
    expect(total([out!])).toBeLessThanOrEqual(20_000);
  });
});

// Live 06.11.2026, Thread f421f2a5: „fasse zusammen" über ein 30-seitiges PDF.
// Fragen an ein Dokument kommen mit 25.000 Zeichen je Dokument aus; eine
// Zusammenfassung braucht das Ganze (routes/chat/services/wholeDocument.ts).
describe('whole-document turn — the full text reaches the prompt', () => {
  const pdf = 'Absatz über die Löschfristen. '.repeat(3_000); // 90.000 Zeichen

  it('keeps a document whole under the whole-document budget', () => {
    expect(limitMaterialTexts([pdf], 86_600)[0]!.length).toBeLessThan(30_000);
    expect(limitMaterialTexts([pdf], 86_600, 151_550, null, Infinity)).toEqual([pdf]);
  });

  it('splits an over-budget pair by budget, not by the 25.000 cap', () => {
    const size = (texts: string[]): number => texts.reduce((n, t) => n + t.length, 0);
    const capped = limitMaterialTexts([pdf, pdf], 86_600, 151_550);
    const whole = limitMaterialTexts([pdf, pdf], 86_600, 151_550, null, Infinity);
    expect(size(capped)).toBeLessThan(55_000);
    expect(size(whole)).toBeGreaterThan(140_000);
  });

  it('puts a vectorised earlier document back in full', () => {
    const row = {
      id: 'a1',
      name: 'document.pdf',
      isImage: false,
      extractedText: pdf,
      documentId: 'doc-old',
      summary: null,
    } as ThreadAttachment;
    expect(formatThreadAttachmentsContext([row], 86_600)).toBe('');
    const out = formatThreadAttachmentsContext([row], 86_600, '', [], '', {
      origin: 'thread',
      ask: 'summary',
      docs: [{ name: 'document.pdf', text: pdf, documentId: 'doc-old' }],
      chars: pdf.length,
      budgetChars: 151_550,
      fits: true,
    });
    expect(out).toContain('FRÜHERE DOKUMENTE');
    expect(out).toContain(pdf.trim());
  });
});

/**
 * Ein Such-Turn, der zugleich eine bestellte Textform schuldet.
 *
 * Live auf beta am 20.08.2026, zwei Turns im selben Thread: `/presse mehr
 * artenschutz in ludwigshafen` kam als Recherche-Briefing zurueck, das
 * mention-lose „schreibe eine pressemitteilung …" danach als korrekte
 * Pressemitteilung. Die ausdrueckliche Wahl war der schwaechere Weg — sie
 * unterdrueckt `rezept_laden` und legt den Rezepttext an den Anfang des
 * System-Prompts, weit vor SEARCH_GUIDANCE.
 */
describe('getModeGuidance — bestellte Textform auf einem Such-Turn', () => {
  it('nennt die gewaehlte Textform und sagt, dass sie das Ergebnis ist', () => {
    const out = getModeGuidance(makeState({ intent: 'search', activeSkillMention: 'presse' }));
    // Der Name kommt aus der Registry, nicht aus einer Tabelle in respondNode.
    expect(out).toContain('Pressemitteilung');
    expect(out).toMatch(/Recherche ist das Mittel/);
    // Die Recherche-Anweisung bleibt daneben stehen.
    expect(out).toContain('Recherche-Ergebnisse');
  });

  it('greift auch auf dem agentischen Pfad (intent=agentic faellt in den default-Zweig)', () => {
    const out = getModeGuidance(makeState({ intent: 'agentic', activeSkillMention: 'presse' }));
    expect(out).toMatch(/Recherche ist das Mittel/);
  });

  it('nimmt den LV-Titel, nicht den generischen', () => {
    const out = getModeGuidance(
      makeState({ intent: 'search', activeSkillMention: 'presse-hamburg' })
    );
    expect(out).toContain('PM Hamburg');
  });

  it('schweigt bei einer gewoehnlichen Recherchefrage', () => {
    const out = getModeGuidance(makeState({ intent: 'search' }));
    expect(out).not.toMatch(/Recherche ist das Mittel/);
  });

  // Der Kern des Umbaus: ein GENANNTES Textsorten-Nomen ist keine Bestellung.
  // Genau diese Formulierungen sind auf den Abruf-Pfaden der Normalfall, und
  // ein Hinweis darauf liesse das Modell schreiben statt suchen.
  it('schweigt, wenn die Textsorte nur genannt und nicht bestellt ist', () => {
    const out = getModeGuidance(
      makeState({
        intent: 'search',
        documentSubtype: 'pressemitteilung',
        lastUserTextNoMentions: 'Was steht in der Pressemitteilung zum Radentscheid?',
      })
    );
    expect(out).not.toMatch(/Recherche ist das Mittel/);
  });
});

/**
 * Der Einzeldurchlauf mit `edit_current_doc` heisst seit #3428: die Bearbeitung
 * findet NICHT statt. Bearbeitet wird nur noch aus der Schleife heraus, und
 * hierher kommt genau der Zug, den `decideEditToolLoop` draussen gehalten hat
 * (Bildanhang, Notebook, Zweit-Intent). Der alte Text versprach trotzdem eine
 * Änderung — die Stufe, die sie ausgelöst hätte, gibt es nicht mehr.
 */
describe('getModeGuidance — compute im Loop', () => {
  it('verweist im Loop auf das Werkzeug statt auf ein fehlendes Ergebnis', () => {
    const out = getModeGuidance(makeState({ intent: 'compute' }), { loop: true });
    expect(out).toContain('`rechnen`');
    expect(out).not.toMatch(/kein sicheres Ergebnis/);
  });

  it('behält im Einzeldurchlauf die Ehrlichkeitsregel ohne Ergebnis', () => {
    const out = getModeGuidance(makeState({ intent: 'compute' }));
    expect(out).toMatch(/kein sicheres Ergebnis/);
  });

  it('nimmt im Loop das frische Tabellenergebnis, sobald eines vorliegt', () => {
    const out = getModeGuidance(
      makeState({
        intent: 'compute',
        computedResult: { operation: 'Summe', entries: [], summary: 'x' },
        computedResultFresh: true,
      }),
      { loop: true }
    );
    expect(out).toContain('BERECHNUNGSERGEBNIS');
  });
});

describe('getModeGuidance — edit_current_doc ohne Bearbeitungsweg', () => {
  it('verspricht keine Bearbeitung mehr, sondern bestellt den Vorschlag als Text', () => {
    const out = getModeGuidance(makeState({ intent: 'edit_current_doc' }));
    expect(out).toContain('nicht direkt bearbeiten');
    expect(out).toContain('hier ist mein Vorschlag als Text');
    expect(out).not.toContain('die Bearbeitung passiert direkt im Dokument');
  });

  it('nennt die Tabelle, wenn der Doc-Fast-Path in der Tabellen-Seitenleiste feuert', () => {
    const out = getModeGuidance(
      makeState({
        intent: 'edit_current_doc',
        agentConfig: { identifier: 'gruenerator-sheets-editor' } as never,
        enabledTools: { edit_current_sheet: true },
      })
    );
    expect(out).toContain('Ich kann die Tabelle in diesem Zug nicht direkt bearbeiten');
    expect(out).not.toContain('das Dokument');
  });

  // Der Intent allein entscheidet das nicht: derselbe Prompt-Bau beliefert den
  // Loop, und dort IST das Werkzeug montiert. Der Absagetext stünde dann neben
  // „Rufe IMMER edit_document auf" — siehe docsEditPrompt.vitest.ts für die
  // Prüfung am fertigen Prompt.
  it('schweigt, sobald das edit_document der Dokument-Fläche montiert ist', () => {
    const out = getModeGuidance(makeState({ intent: 'edit_current_doc', editToolSurface: 'doc' }));
    expect(out).toBe('');
  });
});

describe('getModeGuidance turn-outcome honesty (direct path)', () => {
  it('a direct turn carries the no-research/no-artifact honesty note', () => {
    const out = getModeGuidance(makeState({ intent: 'direct', searchResults: [] }));
    expect(out).toContain('NICHTS recherchiert');
    expect(out).toMatch(/keine Recherche/i);
  });
  // #3778: „Ich verfüge über keine Tools, mit denen ich … auf Notebooks
  // zugreifen kann" — der Turn hatte keins, das Produkt hat sie.
  it('a direct turn forbids denying the product has tools', () => {
    const out = getModeGuidance(makeState({ intent: 'direct', searchResults: [] }));
    expect(out).toContain(NO_CAPABILITY_DENIAL_RULE);
  });
  it('save_as_doc keeps plain direct guidance (it DOES create a doc)', () => {
    const out = getModeGuidance(makeState({ intent: 'save_as_doc', searchResults: [] }));
    expect(out).not.toContain('NICHTS recherchiert');
  });
  it('a search turn does not get the direct honesty note', () => {
    const out = getModeGuidance(makeState({ intent: 'search' }));
    expect(out).not.toContain('NICHTS recherchiert');
  });
});

/**
 * Der Turn, der am 02.08.2026 einen Base64-Block als „.pptx" ausgab: Der
 * Nutzer verlangte eine Präsentation UND untersagte im selben Zug die Aktion,
 * das Gitter demotierte auf `produktion` — und sagte niemandem, warum.
 */
describe('getModeGuidance on a demoted artefact turn', () => {
  it('names the refused family and forbids a hand-built file', () => {
    const out = getModeGuidance(
      makeState({
        intent: 'produktion',
        searchResults: [],
        forbiddenArtifactAction: 'presentation',
        lastUserTextNoMentions: 'Mach eine Präsentation, aber speichere nichts ab.',
      })
    );
    expect(out).toContain('Präsentation');
    expect(out).toMatch(/KEIN Artefakt erstellt/);
    expect(out).toContain('data:');
    expect(out).toContain('Erstellungsfunktion');
  });

  it('warns about hand-built files whenever the turn talks about them', () => {
    const out = getModeGuidance(
      makeState({
        intent: 'produktion',
        searchResults: [],
        lastUserTextNoMentions: 'Der Block ist keine gültige Datei.',
      })
    );
    expect(out).toContain('data:');
    // No demotion happened, so no refusal sentence.
    expect(out).not.toMatch(/KEIN Artefakt erstellt/);
  });

  it('spends nothing on a turn that never mentions a file', () => {
    const out = getModeGuidance(
      makeState({
        intent: 'direct',
        searchResults: [],
        lastUserTextNoMentions: 'Wie geht es dir heute?',
      })
    );
    expect(out).not.toContain('data:');
  });
});

/**
 * "Mehr dazu bitte" after a sourced answer classifies `direct`, and a `direct`
 * turn used to carry no sources at all — so the model rewrote its own previous
 * answer from that answer's prose. Carrying the thread's research fixes the
 * grounding; these two suites keep the fix from leaking into every other
 * `direct` turn.
 */
describe('citableSourcesAvailable', () => {
  const SRC = [{ source: 'x', content: 'c', url: 'https://e.org' }] as unknown as SearchResult[];

  it('opens for a direct turn whose sources were carried in', () => {
    expect(
      citableSourcesAvailable(
        makeState({ intent: 'direct', searchResults: SRC, sourcesCarriedFromThread: true })
      )
    ).toBe(true);
  });

  it('stays SHUT for an ordinary direct turn that happens to have sources', () => {
    // The regression guard the whole design rests on: without the flag a
    // direct turn must never be told it may cite.
    expect(citableSourcesAvailable(makeState({ intent: 'direct', searchResults: SRC }))).toBe(
      false
    );
  });

  it('needs actual sources, not just the flag', () => {
    expect(
      citableSourcesAvailable(
        makeState({ intent: 'direct', searchResults: [], sourcesCarriedFromThread: true })
      )
    ).toBe(false);
  });

  it('is unchanged for retrieval intents', () => {
    expect(citableSourcesAvailable(makeState({ intent: 'search', searchResults: SRC }))).toBe(true);
  });

  it('treats produktion exactly like direct — shut, unless sources were carried', () => {
    expect(citableSourcesAvailable(makeState({ intent: 'produktion', searchResults: SRC }))).toBe(
      false
    );
    expect(
      citableSourcesAvailable(
        makeState({ intent: 'produktion', searchResults: SRC, sourcesCarriedFromThread: true })
      )
    ).toBe(true);
  });

  it('opens for the residual: an agentic turn did its own retrieval', () => {
    expect(citableSourcesAvailable(makeState({ intent: 'agentic', searchResults: SRC }))).toBe(
      true
    );
  });

  it('stays shut for a greeting even with the carry flag set', () => {
    // `greeting` has no carry exception, unlike `direct`. The carry never runs
    // for it, so the flag can only arrive here through a bug — and a "Hallo"
    // answered with [1]–[6] is the failure this closes.
    expect(
      citableSourcesAvailable(
        makeState({ intent: 'greeting', searchResults: SRC, sourcesCarriedFromThread: true })
      )
    ).toBe(false);
  });
});

describe('getModeGuidance for greeting', () => {
  it('scopes the answer and claims neither research nor artefact', () => {
    const out = getModeGuidance(makeState({ intent: 'greeting', searchResults: [] }));
    expect(out).toMatch(/ein bis zwei S(ä|ae)tzen/);
    expect(out).toMatch(/nichts recherchiert/i);
  });

  it('drops the direct path’s citation-ban paragraph', () => {
    // The one turn in the product where nobody could have claimed a citation
    // does not need a paragraph of citation bans.
    const out = getModeGuidance(makeState({ intent: 'greeting', searchResults: [] }));
    expect(out).not.toMatch(/keine Quellen\/\[N\]-Belege/);
    expect(out.length).toBeLessThan(
      getModeGuidance(makeState({ intent: 'direct', searchResults: [] })).length
    );
  });
});

describe('getModeGuidance on a carried-source direct turn', () => {
  it('permits [N] but forbids claiming fresh research', () => {
    // Without this branch the prompt would carry a source block, "cite [1]-[6]"
    // AND "claim no sources/[N] citations" all at once.
    const out = getModeGuidance(makeState({ intent: 'direct', sourcesCarriedFromThread: true }));
    expect(out).toContain('FRÜHEREN Recherche');
    expect(out).toContain('[N]');
    expect(out).not.toMatch(/keine Quellen\/\[N\]-Belege/);
  });

  it('an ordinary direct turn keeps the citation ban', () => {
    const out = getModeGuidance(makeState({ intent: 'direct', searchResults: [] }));
    expect(out).toMatch(/keine Quellen\/\[N\]-Belege/);
    expect(out).not.toContain('FRÜHEREN Recherche');
  });
});

describe('getModeGuidance for compute intent', () => {
  it('when a result exists: tells the model to answer conversationally and NEVER ask the user for it', () => {
    const out = getModeGuidance(
      makeState({ intent: 'compute', computedResult: makeComputeResult() })
    );
    // The prose is the real answer, not a stub next to the card.
    expect(out).toContain('Beantworte die konkrete Frage');
    expect(out).toContain('Verneine NICHT');
    expect(out).toContain('bitte NIEMALS um das Ergebnis');
    // Regression guard: the fallback "ask for precision" wording must NOT leak
    // into the prompt when a number is already available — that clause is what
    // made the model deny "591 Zeichen" while the card showed it.
    expect(out).not.toContain('bitte um eine Präzisierung');
  });

  it('when no result exists: uses the fallback that asks for precision, without an anti-denial line', () => {
    const out = getModeGuidance(makeState({ intent: 'compute', computedResult: null }));
    expect(out).toContain('bitte um eine Präzisierung');
    expect(out).not.toContain('Verneine NICHT');
  });
});

/**
 * Both chart prompts, byte for byte.
 *
 * The two variants share their format block and most of their rules and were
 * kept as two copy-pasted literals; they are now composed from one template.
 * Pinning the exact strings is what makes that composition provable — a
 * substring assertion would have passed through a dropped rule or a lost
 * newline, and the model only ever sees the whole thing.
 */
const CHART_PROMPT_SOURCED = `\nDer*die Nutzer*in möchte ein Diagramm. Gib die Daten als JSON-Block zurück.
Schreibe zuerst eine kurze Erklärung (1-2 Sätze), dann den JSON-Block in diesem Format:

\`\`\`chart
{"type":"bar","title":"Titel","data":[{"name":"A","wert":10},{"name":"B","wert":20}],"xKey":"name","yKeys":["wert"]}
\`\`\`

Regeln:
- type: "bar", "line", "area", "pie" oder "donut"
- data: Array mit Objekten, jedes hat einen xKey und mindestens einen yKey
- xKey: Name des Feldes für die X-Achse (z.B. "name", "monat", "jahr")
- yKeys: Array der Feldnamen für die Werte (z.B. ["wert", "wert2"])
- Zahlen NUR aus der Nachricht, dem Gesprächsverlauf, angehängten Dokumenten oder den Quellen im Prompt übernehmen — niemals schätzen oder erfinden
- Nur Datenpunkte mit belegtem Wert aufnehmen — keine null-Werte oder Platzhalter für fehlende Jahre
- Fehlen belastbare Zahlen: KEINEN chart-Block ausgeben, sondern kurz sagen, dass dir die Zahlen fehlen, und danach fragen oder eine Recherche anbieten
- Nur wenn ausdrücklich ein Beispieldiagramm gewünscht ist, sind fiktive Werte erlaubt — dann im title als „Beispieldaten" kennzeichnen
- Optional bei bar/area mit mehreren yKeys: "stacked": true stapelt die Reihen, "percent": true normiert jede Kategorie auf 100 % (Anteile, Zusammensetzungen)
- Der JSON-Block MUSS in \`\`\`chart ... \`\`\` eingeschlossen sein`;

const CHART_PROMPT_COMPUTED = `\nDer*die Nutzer*in möchte ein Diagramm. Die Werte wurden bereits deterministisch per Code berechnet (siehe BERECHNUNGSERGEBNIS) — verwende AUSSCHLIESSLICH diese Werte und erfinde KEINE Zahlen.
Schreibe zuerst eine kurze Erklärung (1-2 Sätze), dann den JSON-Block in diesem Format:

\`\`\`chart
{"type":"bar","title":"Titel","data":[{"name":"A","wert":10},{"name":"B","wert":20}],"xKey":"name","yKeys":["wert"]}
\`\`\`

Regeln:
- type: "bar", "line", "area", "pie" oder "donut"
- data: Array mit Objekten, jedes hat einen xKey und mindestens einen yKey — die Werte EXAKT aus dem BERECHNUNGSERGEBNIS übernehmen
- xKey: Name des Feldes für die X-Achse; yKeys: Array der Wert-Feldnamen
- Optional bei bar/area mit mehreren yKeys: "stacked": true stapelt die Reihen, "percent": true normiert jede Kategorie auf 100 % (Anteile, Zusammensetzungen)
- Der JSON-Block MUSS in \`\`\`chart ... \`\`\` eingeschlossen sein`;

describe('getModeGuidance for chart intent', () => {
  it('grounds the chart on the computed values when a fresh result exists', () => {
    const out = getModeGuidance(
      makeState({
        intent: 'chart',
        computedResult: makeComputeResult(),
        computedResultFresh: true,
      })
    );
    expect(out).toBe(CHART_PROMPT_COMPUTED);
    expect(out).toContain('AUSSCHLIESSLICH');
    expect(out).not.toContain('plausible Daten');
  });

  it('forbids invented numbers without a fresh result', () => {
    const out = getModeGuidance(makeState({ intent: 'chart', computedResult: null }));
    expect(out).toBe(CHART_PROMPT_SOURCED);
    expect(out).toContain('niemals schätzen oder erfinden');
    expect(out).toContain('Beispieldaten');
    expect(out).not.toContain('plausible Daten');
    expect(out).not.toContain('AUSSCHLIESSLICH');
  });
});

describe('formatTabularComputeGuidance', () => {
  it('returns nothing without a tabular attachment', () => {
    const out = formatTabularComputeGuidance(makeState({ hasTabularAttachment: false }));
    expect(out).toBe('');
  });

  const mountable = {
    hasTabularAttachment: true,
    computedResult: null,
    clientCanRunPython: true,
    clientCanUseTabularTool: true,
    agentConfig: { userId: 'u1' },
  } as never;

  it('loop turn with the tool mounted steers calculations to tabelle_auswerten', () => {
    const out = formatTabularComputeGuidance(makeState(mountable), { loop: true });
    expect(out).toContain('MIT DEM WERKZEUG RECHNEN');
    expect(out).toContain('tabelle_auswerten');
    expect(out).not.toContain('```python');
    expect(out).not.toContain('automatisch ausgeführt');
    expect(out).not.toMatch(/Fordere NICHT zum Klicken/);
  });

  it('after a denial the tool branch only reports missing data when it is really missing', () => {
    // Live: after „Ablehnen" the model claimed „Liste unvollständig" although the
    // whole table stood in the context.
    const out = formatTabularComputeGuidance(makeState(mountable), { loop: true });
    expect(out).not.toContain('Sind Zeilen oder Spalten dort unvollständig');
    expect(out).toContain('tatsächlich');
    expect(out).toContain('NICHT, die Tabelle sei unvollständig');
  });

  it('tool branch: call directly, never ask for confirmation or only announce the call', () => {
    const out = formatTabularComputeGuidance(makeState(mountable), { loop: true });
    expect(out).toContain('Rufe das Werkzeug direkt auf');
    expect(out).toContain('Bitte NIE im Text um Bestätigung');
    expect(out).not.toContain('bestätigt den Aufruf');
  });

  it('single-pass turn never mentions the tool and answers from the data', () => {
    const out = formatTabularComputeGuidance(makeState(mountable));
    expect(out).not.toContain('tabelle_auswerten');
    expect(out).toContain('AUS DEN DATEN ANTWORTEN');
    // Ohne Werkzeug darf die Antwort nicht wie eine Rechnung aussehen (#5063).
    expect(out).toContain('nicht per Code berechnet');
    expect(out).not.toContain('automatisch ausgeführt');
    // Ein ausdrücklich verlangter Block soll den vorgeladenen DataFrame nutzen.
    expect(out).toContain('DataFrame `df`');
  });

  it('loop turn without a user (tool not mounted) never mentions the tool', () => {
    const out = formatTabularComputeGuidance(
      makeState({ ...(mountable as object), agentConfig: { userId: null } } as never),
      { loop: true }
    );
    expect(out).not.toContain('tabelle_auswerten');
    expect(out).toContain('AUS DEN DATEN ANTWORTEN');
  });

  it('loop turn from an old client (run_python only, no capability) answers from the data', () => {
    const out = formatTabularComputeGuidance(
      makeState({ ...(mountable as object), clientCanUseTabularTool: false } as never),
      { loop: true }
    );
    expect(out).not.toContain('tabelle_auswerten');
    expect(out).toContain('AUS DEN DATEN ANTWORTEN');
  });

  it('loop turn with the tool switched off never mentions the tool', () => {
    const out = formatTabularComputeGuidance(
      makeState({ ...(mountable as object), enabledTools: { tabelle_auswerten: false } } as never),
      { loop: true }
    );
    expect(out).not.toContain('tabelle_auswerten');
  });

  it('suppresses code emission when a FRESH result exists (run-then-answer resume)', () => {
    const out = formatTabularComputeGuidance(
      makeState({
        hasTabularAttachment: true,
        computedResult: makeComputeResult(),
        computedResultFresh: true,
      })
    );
    expect(out).toContain('ERGEBNIS LIEGT BEREITS VOR');
    expect(out).toContain('KEINEN Code-Block');
    expect(out).not.toContain('```python');
  });

  it('keeps the default guidance when the result is only forwarded from the last turn', () => {
    // A stale lastComputeStore result must not block a NEW follow-up computation.
    const out = formatTabularComputeGuidance(
      makeState({ hasTabularAttachment: true, computedResult: makeComputeResult() })
    );
    // single-pass: wording from the document context, no tool
    expect(out).toContain('AUS DEN DATEN ANTWORTEN');
    expect(out).not.toContain('tabelle_auswerten');
    const loopOut = formatTabularComputeGuidance(
      makeState({
        hasTabularAttachment: true,
        computedResult: makeComputeResult(),
        clientCanRunPython: true,
        clientCanUseTabularTool: true,
        agentConfig: { userId: 'u1' },
      } as never),
      { loop: true }
    );
    expect(loopOut).toContain('tabelle_auswerten');
  });

  it('never promises code execution to clients without the run_python capability', () => {
    // Mobile/voice: a python block would render but never run — the model must
    // derive the answer from the document context instead.
    const out = formatTabularComputeGuidance(
      makeState({ hasTabularAttachment: true, computedResult: null, clientCanRunPython: false })
    );
    expect(out).toContain('KEIN Python-Interpreter');
    expect(out).not.toContain('```python');
    // The old pandas guidance promised execution ("wird **automatisch
    // ausgeführt**"); no branch does any more, this one forbids claiming it.
    expect(out).not.toContain('**automatisch ausgeführt**');
    expect(out).toContain('NIEMALS, dass Code automatisch ausgeführt wird');
  });

  it('still suppresses recomputation for a fresh result on capability-less clients', () => {
    // The server-side compute intent also sets computedResultFresh — that
    // branch is correct for every client and must win over the capability fork.
    const out = formatTabularComputeGuidance(
      makeState({
        hasTabularAttachment: true,
        computedResult: makeComputeResult(),
        computedResultFresh: true,
        clientCanRunPython: false,
      })
    );
    expect(out).toContain('ERGEBNIS LIEGT BEREITS VOR');
    expect(out).not.toContain('```python');
  });
});

/**
 * Research used to bypass this function entirely: `intent: 'research'` meant
 * Linkup had already WRITTEN the answer, and formatSearchContext returned a
 * wrapper directive telling the model to add two framing sentences above a
 * card. Research is now the same retrieval at a deeper tier, so it formats
 * chunks like every other search intent — there is no second answer-producer
 * left to defer to.
 */
describe('formatSearchContext routing', () => {
  it('formats a research turn from chunks, like any other retrieval intent', async () => {
    const out = await formatSearchContext(makeState({ intent: 'research' }));
    expect(out).toContain('## SUCHERGEBNISSE');
    expect(out).not.toContain('RECHERCHE ABGESCHLOSSEN');
    expect(out).not.toContain('DU BIST WRAPPER');
  });

  it('formats research and web identically — the tier is the only difference', async () => {
    const research = await formatSearchContext(makeState({ intent: 'research' }));
    const web = await formatSearchContext(makeState({ intent: 'web' }));
    expect(research).toBe(web);
  });

  it('returns empty string when there are no search results', async () => {
    const out = await formatSearchContext(makeState({ searchResults: [] }));
    expect(out).toBe('');
  });
});

describe('formatThreadAttachmentsContext — Tabellen-CSVs eines PDFs (#6599)', () => {
  const row = (name: string, extractedText: string, over: Partial<ThreadAttachment> = {}) =>
    ({
      id: name,
      name,
      mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'text/csv',
      isImage: false,
      extractedText,
      summary: null,
      documentId: null,
      ...over,
    }) as ThreadAttachment;

  it('spielt die CSV nicht neben dem Volltext ihres PDFs ein', () => {
    const out = formatThreadAttachmentsContext([
      row('Ticket.pdf', 'Hinfahrt ab 09:58 | Gleis 4'),
      row('Ticket (Tabelle).csv', 'Halt,Zeit\nKoeln,CSV-NUR-HIER'),
    ]);
    expect(out).toContain('09:58');
    expect(out).not.toContain('CSV-NUR-HIER');
  });

  it('behält die CSV, wenn ihr PDF nicht im Volltext dabei ist', () => {
    const out = formatThreadAttachmentsContext([
      row('Ticket.pdf', 'Hinfahrt ab 09:58', { documentId: 'doc-1' }),
      row('Ticket (Tabelle).csv', 'Halt,Zeit\nKoeln,CSV-NUR-HIER'),
    ]);
    expect(out).toContain('CSV-NUR-HIER');
  });
});

describe('formatThreadAttachmentsContext — kein doppelter Ausgangstext', () => {
  const article = 'Die Grünen drängen auf einen Aktionsplan gegen Hitze. '.repeat(40);

  const doc = (extractedText: string | null, over: Partial<ThreadAttachment> = {}) =>
    ({
      id: 'a1',
      name: 'Eingefügter Text.txt',
      isImage: false,
      extractedText,
      summary: 'Kurzfassung',
      ...over,
    }) as ThreadAttachment;

  // Review #5418: Bildbeschreibungen stehen nicht in den Blöcken der früheren
  // Dokumente.
  it('bettet frühere Bilder unter einer eigenen Art ein, nicht als Dokument', () => {
    const out = formatThreadAttachmentsContext(
      [
        doc(article),
        doc(null, {
          id: 'img',
          name: 'foto.jpg',
          isImage: true,
          summary: 'Ein Foto vom Marktplatz',
        }),
      ],
      undefined,
      'Und weiter?'
    );
    const docBlocks = [...out.matchAll(/<[^>]*type="frueheres_dokument"[^>]*>[\s\S]*?<\/[^>]+>/g)]
      .map((m) => m[0])
      .join('\n');
    expect(docBlocks).toContain('Aktionsplan gegen Hitze');
    expect(docBlocks).not.toContain('Ein Foto vom Marktplatz');
    expect(out).toContain('Ein Foto vom Marktplatz');
  });

  it('lässt den Anhang weg, wenn sein Text schon in der Historie steht', () => {
    const out = formatThreadAttachmentsContext([doc(article)], undefined, `Nutzer: ${article}`);
    expect(out).toBe('');
  });

  it('spielt ihn ein, wenn die Kürzung die Historie-Kopie entfernt hat', () => {
    // Der Rückfall ist der Punkt: ohne Historie-Kopie ist die Wiedereinspielung
    // die einzige Stelle, an der das Dokument den Prompt noch erreicht.
    const out = formatThreadAttachmentsContext([doc(article)], undefined, 'Und weiter?');
    expect(out).toContain('FRÜHERE DOKUMENTE');
    expect(out).toContain('Volltext-Auszug');
  });

  it('greift nicht bei kurzen Texten, wo Gleichheit Zufall wäre', () => {
    const out = formatThreadAttachmentsContext([doc('Hallo Welt')], undefined, 'Hallo Welt');
    expect(out).toContain('FRÜHERE DOKUMENTE');
  });

  it('ist unempfindlich gegen abweichende Umbrüche', () => {
    const inHistory = article.replace(/ /g, '\n');
    const out = formatThreadAttachmentsContext([doc(article)], undefined, inHistory);
    expect(out).toBe('');
  });

  it('lässt einen zweiten, nicht replizierten Anhang stehen', () => {
    const other = 'Ein ganz anderes Dokument über Radwege. '.repeat(40);
    const out = formatThreadAttachmentsContext(
      [doc(article), doc(other, { id: 'a2', name: 'Radwege.txt' })],
      undefined,
      article
    );
    expect(out).toContain('Radwege.txt');
    expect(out).not.toContain('Aktionsplan gegen Hitze');
  });

  it('rührt Bilder nicht an', () => {
    const out = formatThreadAttachmentsContext(
      [doc(null, { isImage: true, summary: 'Ein Foto von Katharina Dröge' })],
      undefined,
      'Ein Foto von Katharina Dröge'
    );
    expect(out).toContain('FRÜHERE BILDER');
  });

  // Live am 20.08.2026: eine Datei mit 5794 Zeichen erreichte das Modell als
  // 11588 Zeichen. Zwei Wege dorthin — der Live-Anhang neben der gespeicherten
  // Zeile, und ab dem dritten Turn zwei gespeicherte Zeilen derselben Datei.
  // Die Historie-Prüfung darüber konnte beides nicht sehen: `sanitizeUIFileParts`
  // entfernt die File-Parts, bevor die Historie gebaut wird.
  describe('derselbe Text nur einmal im Prompt', () => {
    const pasteItem = (text: string): TurnMaterialItem => ({
      kind: 'paste',
      name: 'Eingefügter Text.txt',
      heading: PASTED_TEXT_HEADING,
      text,
    });
    const uploadItem = (name: string, text: string): TurnMaterialItem => ({
      kind: 'upload',
      name,
      heading: `${name} (Volltext-Auszug)`,
      text,
    });

    it('lässt die gespeicherte Zeile weg, wenn der Live-Anhang denselben Text trägt', () => {
      const live = [pasteItem(article)];
      const out = formatThreadAttachmentsContext([doc(article)], undefined, 'Und weiter?', live);
      expect(out).toBe('');
    });

    it('spielt zwei gespeicherte Zeilen derselben Datei nur einmal ein', () => {
      const out = formatThreadAttachmentsContext(
        [doc(article), doc(article, { id: 'a2' })],
        undefined,
        'Und weiter?'
      );
      const treffer = out.match(/Volltext-Auszug/g) ?? [];
      expect(treffer).toHaveLength(1);
    });

    it('lässt einen anderen Anhang neben dem Live-Anhang stehen', () => {
      const other = 'Ein ganz anderes Dokument über Radwege. '.repeat(40);
      const live = [pasteItem(article)];
      const out = formatThreadAttachmentsContext(
        [doc(article), doc(other, { id: 'a2', name: 'Radwege.txt' })],
        undefined,
        'Und weiter?',
        live
      );
      expect(out).toContain('Radwege.txt');
      expect(out).not.toContain('Aktionsplan gegen Hitze');
    });

    it('verhält sich unverändert, wenn kein Live-Anhang übergeben wird', () => {
      const out = formatThreadAttachmentsContext([doc(article)], undefined, 'Und weiter?');
      expect(out).toContain('FRÜHERE DOKUMENTE');
    });

    // Der Teilstring-Vergleich braucht dieselbe Untergrenze wie die Historie-
    // Prüfung: eine kurze gespeicherte Notiz kann zufällig irgendwo in einem
    // völlig anderen Live-Dokument vorkommen. Ohne Schwelle fiele sie lautlos
    // aus dem Prompt — ohne Log, ohne Budget-Warnung.
    it('verschluckt keine kurze gespeicherte Zeile, die zufällig im Live-Text steht', () => {
      const notiz = 'Gesamt: 12,50 €';
      const live = [uploadItem('Quartalsbericht.pdf', `${article} Gesamt: 12,50 € Ende.`)];
      const out = formatThreadAttachmentsContext(
        [doc(notiz, { name: 'Notiz.txt' })],
        undefined,
        'Und weiter?',
        live
      );
      expect(out).toContain('Notiz.txt');
      expect(out).toContain(notiz);
    });

    it('erkennt die Dublette auch, wenn der Live-Block gekürzt ankommt', () => {
      // Der gespeicherte Volltext ist ungekürzt, der Live-Block kann es nicht
      // sein — deshalb zählt die Überdeckung in beide Richtungen, sobald sie
      // lang genug ist, um kein Zufall mehr zu sein.
      const live = [pasteItem(article.slice(0, 1200))];
      const out = formatThreadAttachmentsContext([doc(article)], undefined, 'Und weiter?', live);
      expect(out).toBe('');
    });

    it('erkennt die Dublette, wenn der Live-Block mehrere Dokumente trägt', () => {
      const other = 'Ein ganz anderes Dokument über Radwege. '.repeat(40);
      const live = [uploadItem('Radwege.txt', other), pasteItem(article)];
      const out = formatThreadAttachmentsContext([doc(article)], undefined, 'Und weiter?', live);
      expect(out).toBe('');
    });
  });
});

describe('restoreAttachmentsDroppedWithHistory (#4791)', () => {
  const paste = 'Der Gehweg soll mindestens 2,50 Meter breit werden, Telefon 09642 123456. '.repeat(
    20
  );
  const state = {
    messages: [
      { role: 'user', content: paste },
      { role: 'assistant', content: 'Danke' },
      { role: 'user', content: 'Wie breit soll der Gehweg werden?' },
    ],
    threadAttachments: [
      {
        id: 'a1',
        name: 'Eingefügter Text.txt',
        isImage: false,
        extractedText: paste,
        summary: null,
      },
    ],
  } as unknown as ChatGraphState;

  it('puts the stored paste back when the history copy did not go out', () => {
    const out = restoreAttachmentsDroppedWithHistory(state, 'BASIS', 'BASIS\n\nSUMMARY', [
      { content: 'Wie breit soll der Gehweg werden?' },
    ]);
    expect(out).toContain('FRÜHERE DOKUMENTE');
    expect(out).toContain('Telefon 09642 123456');
    expect(out.indexOf('Telefon')).toBeLessThan(out.indexOf('SUMMARY'));
  });

  it('leaves the prompt alone while the paste is still sent', () => {
    const sent = state.messages.map((m) => ({ content: m.content }));
    expect(restoreAttachmentsDroppedWithHistory(state, 'BASIS', 'BASIS', sent)).toBe('BASIS');
  });

  it('leaves it alone when the compaction carry already holds the text', () => {
    const withCarry = `BASIS\n\n## EINGEFÜGTES MATERIAL (WÖRTLICH)\n\n${paste}`;
    expect(restoreAttachmentsDroppedWithHistory(state, 'BASIS', withCarry, [])).toBe(withCarry);
  });
});

describe('Pipeline-Turn: genau ein Ausgangstext im Prompt', () => {
  const alt = 'Ein Artikel aus einem früheren Turn über Radwege. '.repeat(40);
  const pinned = 'Die Grünen fordern ein Sofortprogramm für Klimaanlagen. '.repeat(20);

  const state = (over: Partial<ChatGraphState> = {}) =>
    makeState({
      intent: 'produktion',
      searchResults: [],
      citations: [],
      agentConfig: {
        identifier: 'gruenerator-einfache-sprache',
        title: 'Einfache Sprache',
        description: '',
        systemRole: 'ROLLE …',
        avatar: '',
        backgroundColor: '',
        tags: [],
        model: 'test-model',
        provider: 'mistral',
        params: { max_tokens: 1024, temperature: 0.7 },
        openingMessage: '',
        openingQuestions: [],
        locale: 'de-DE',
        author: 'test',
      } satisfies AgentConfig,
      threadAttachments: [
        {
          id: 'a1',
          name: 'Eingefügter Text.txt',
          mimeType: 'text/plain',
          isImage: false,
          extractedText: alt,
          documentId: null,
          summary: null,
          createdAt: new Date('2026-08-13T21:38:00Z'),
        } as ThreadAttachment,
      ],
      attachmentContext: alt,
      documentMentionContext: alt,
      ...over,
    });

  it('verdrängt jedes andere Material, sobald ein Text angeheftet ist', async () => {
    // Solange beides im Prompt steht, ist die Anheftung eine Bitte — und am
    // 13.08.2026 entschied sich das Modell für den Thread-Kontext, während die
    // Prüfkette gegen den angehefteten Text mass.
    const out = await buildSystemMessage(state({ pipelineSourceText: pinned }));
    expect(out).toContain('ZU ÜBERTRAGENDER TEXT');
    expect(out).toContain('Sofortprogramm für Klimaanlagen');
    expect(out).not.toContain('Radwege');
    expect(out).not.toContain('FRÜHERE DOKUMENTE');
  });

  it('lässt den gewöhnlichen Turn unberührt', async () => {
    const out = await buildSystemMessage(state({ pipelineSourceText: null }));
    expect(out).not.toContain('ZU ÜBERTRAGENDER TEXT');
    expect(out).toContain('Radwege');
  });

  it('das eigene Rezept steht nicht ein zweites Mal neben der Persona', async () => {
    // Seit 11/2026 steht das Rezept vorn; sein Rumpf IST die Persona
    // (`codeRecipes.ts`). Ohne die Sperre stünde das Regelwerk doppelt im Prompt.
    const { getPipelineAgent } = await import('../../../../routes/chat/agents/pipelines/index.js');
    const role = getPipelineAgent('gruenerator-einfache-sprache')?.systemRole ?? '';
    const base = state({ pipelineSourceText: pinned, activeSkillMention: 'einfache-sprache' });
    const out = await buildSystemMessage({
      ...base,
      agentConfig: { ...base.agentConfig, systemRole: role },
    });
    const marker = role.slice(0, 80);
    expect(out.split(marker).length - 1).toBe(1);
    expect(out).not.toContain('AKTIVE PLATTFORM: Einfache Sprache');
  });
});

/**
 * `vision` ("Bildanalyse") war der dritte Schlüssel ohne Gatter (#3307). Die
 * Bytes hängt `responseSinglePass` an die Nachricht; dieser Prompt-Block sagt
 * dem Modell, dass sie da sind. Beide müssen dieselbe Antwort geben — ein
 * Prompt, der Sichtbarkeit behauptet, während die Injektion ausblieb, ist die
 * Bauanleitung für eine erfundene Bildbeschreibung.
 */
describe('formatImageContext — die Sichtbarkeitszusage folgt dem vision-Schalter', () => {
  const withImages = (enabledTools: Record<string, boolean>) =>
    makeState({
      intent: 'direct',
      searchResults: [],
      citations: [],
      agentConfig: { identifier: 'gruenerator-universal' },
      enabledTools,
      imageAttachments: [{ name: 'plakat.png', type: 'image/png', data: 'AAAA' }],
    } as unknown as Partial<ChatGraphState>);

  it('sagt dem Modell, dass die Bilder sichtbar sind, wenn vision an ist', async () => {
    const out = await buildSystemMessage(withImages({}));
    expect(out).toContain('ANGEHÄNGTE BILDER');
    expect(out).toContain('plakat.png');
    expect(out).toContain('sind in der Nachricht sichtbar');
  });

  it('nennt die Bilder weiter, sagt aber, dass sie NICHT sichtbar sind', async () => {
    // Verschweigen wäre die andere Falle: die Person hat ein Bild angehängt
    // und erwartet eine Reaktion darauf, nicht Schweigen.
    const out = await buildSystemMessage(withImages({ vision: false }));
    expect(out).toContain('plakat.png');
    expect(out).toContain('NICHT in der Nachricht sichtbar');
    expect(out).not.toContain('Die Bilder sind in der Nachricht sichtbar');
  });

  it('zeigt bei image_edit auf den BILDVERGLEICH — wenn es ihn gibt', async () => {
    // Der Einzeldurchlauf lässt die Bytes hier bewusst draußen; das Modell
    // erzählt aus den Beschreibungen. Der Prompt behauptete trotzdem das
    // Gegenteil, auf dem häufigsten Bild-Zug überhaupt (#3313).
    const out = await buildSystemMessage(
      makeState({
        intent: 'image_edit',
        searchResults: [],
        citations: [],
        agentConfig: { identifier: 'gruenerator-universal' },
        enabledTools: {},
        imageAttachments: [{ name: 'plakat.png', type: 'image/png', data: 'AAAA' }],
        imageEditDescriptions: { original: 'ein rotes Plakat', edited: 'ein blaues Plakat' },
      } as unknown as Partial<ChatGraphState>)
    );
    expect(out).toContain('plakat.png');
    expect(out).toContain('NICHT in der Nachricht sichtbar');
    // Nicht bloß das Wort: der Abschnitt muss wirklich dastehen.
    expect(out).toContain('## BILDVERGLEICH');
    expect(out).toContain('ein blaues Plakat');
    expect(out).not.toContain('Die Bilder sind in der Nachricht sichtbar.');
  });

  it('zeigt auf keinen BILDVERGLEICH, wenn beide Vision-Aufrufe fehlschlugen', async () => {
    // `imageEditNode` fängt beide describe()-Fehler zu null ab. Dann rendert der
    // Abschnitt nicht — und ein Prompt, der auf ihn zeigt, ist derselbe Fehler
    // wie eine erfundene Sichtbarkeit, nur eine Zeile tiefer.
    const out = await buildSystemMessage(
      makeState({
        intent: 'image_edit',
        searchResults: [],
        citations: [],
        agentConfig: { identifier: 'gruenerator-universal' },
        enabledTools: {},
        imageAttachments: [{ name: 'plakat.png', type: 'image/png', data: 'AAAA' }],
        imageEditDescriptions: null,
      } as unknown as Partial<ChatGraphState>)
    );
    expect(out).toContain('NICHT in der Nachricht sichtbar');
    expect(out).toContain('keine Beschreibung davon vor');
    expect(out).not.toContain('## BILDVERGLEICH');
    expect(out).not.toContain('Stütze dich auf den BILDVERGLEICH-Block');
  });

  it('verweist auch bei abgeschalteter Bildanalyse auf vorhandene Beschreibungen', async () => {
    // „Bildanalyse“ und „Bildbearbeitung“ sind zwei unabhängige Schalter: die
    // Erdung kann da sein, während die Bytes es nicht sind.
    const out = await buildSystemMessage(
      makeState({
        intent: 'image_edit',
        searchResults: [],
        citations: [],
        agentConfig: { identifier: 'gruenerator-universal' },
        enabledTools: { vision: false },
        imageAttachments: [{ name: 'plakat.png', type: 'image/png', data: 'AAAA' }],
        imageEditDescriptions: { original: 'ein rotes Plakat', edited: 'ein blaues Plakat' },
      } as unknown as Partial<ChatGraphState>)
    );
    expect(out).toContain('Bildanalyse ist für diesen Grünerator ausgeschaltet');
    expect(out).toContain('Stütze dich auf den BILDVERGLEICH-Block');
    expect(out).not.toContain('keine Beschreibung davon vor');
  });

  it('zeigt im Loop auf bild_ansehen statt Sichtbarkeit zu behaupten (#3841)', async () => {
    // Der Loop hängt keine Bytes an. Er liest die Bilder über das Werkzeug, das
    // sie per Nummer adressiert — gleichnamige Bilder aus der Zwischenablage
    // wären sonst nicht auseinanderzuhalten.
    const state = makeState({
      intent: 'produktion',
      searchResults: [],
      citations: [],
      agentConfig: { identifier: 'gruenerator-universal' },
      enabledTools: {},
      imageAttachments: [
        { name: 'image.png', type: 'image/png', data: 'AAAA' },
        { name: 'image.png', type: 'image/png', data: 'BBBB' },
      ],
    } as unknown as Partial<ChatGraphState>);
    const out = await buildSystemMessage(state, { retrievalExpected: true, loop: true });
    expect(out).toContain('Bild 1: image.png, Bild 2: image.png');
    expect(out).toContain('NICHT in der Nachricht sichtbar');
    expect(out).toContain('bild_ansehen');
    expect(out).not.toContain('Die Bilder sind in der Nachricht sichtbar');
  });
});

describe('formatImageContext — Wolke-Fotos im Loop', () => {
  const wolkeState = () =>
    makeState({
      intent: 'agentic',
      searchResults: [],
      citations: [],
      agentConfig: { identifier: 'gruenerator-universal' },
      enabledTools: {},
      imageAttachments: [{ name: 'a.png', type: 'image/png', data: 'AAAA' }],
      wolkeFiles: [{ shareLinkId: 's', path: '/IMG_2601.jpg', name: 'IMG_2601.jpg' }],
    } as unknown as Partial<ChatGraphState>);

  it('nummeriert Anhänge und Wolke-Fotos gemeinsam', async () => {
    const out = await buildSystemMessage(wolkeState(), { retrievalExpected: true, loop: true });
    expect(out).toContain('Bild 1: a.png, Bild 2: IMG_2601.jpg (aus der Wolke)');
    expect(out).toContain('bild_ansehen');
  });

  it('lässt den Einzeldurchlauf unverändert: Wolke-Foto taucht nicht auf', async () => {
    const out = await buildSystemMessage(wolkeState());
    expect(out).not.toContain('IMG_2601.jpg');
    expect(out).toContain('sind in der Nachricht sichtbar');
  });
});

/**
 * Der Sharepic-Studio-Kanal. Die Seitenleiste schickte ihren Text bis #3427 als
 * gefälschtes `currentDocument`, nur um diesen einen Block zu bekommen — der
 * Agenten-Prompt nennt ihn namentlich („Das **AKTUELLE DOKUMENT** ist der
 * strukturierte Text dieses Sharepics"). Mit dem eigenen Kanal muss dieselbe
 * Überschrift stehen bleiben, sonst antwortet der Agent über ein Sharepic, das
 * er nicht sieht.
 */
describe('formatCurrentDocument — das offene Sharepic steht unter derselben Überschrift', () => {
  const canvasState = (over: Partial<ChatGraphState> = {}) =>
    makeState({
      intent: 'direct',
      searchResults: [],
      citations: [],
      agentConfig: { identifier: 'gruenerator-sharepic-editor' },
      currentCanvas: {
        id: 'canvas-1',
        template: 'zitat',
        snapshot: { template: 'zitat', textFields: [], elementsSummary: [] },
        capabilities: { supportedOperations: ['set-text'] },
        text: 'Zitat: „Mehr Tempo beim Ausbau."',
      },
      ...over,
    } as unknown as Partial<ChatGraphState>);

  it('rendert currentCanvas.text als AKTUELLES DOKUMENT', async () => {
    const out = await buildSystemMessage(canvasState());
    expect(out).toContain('AKTUELLES DOKUMENT');
    expect(out).toContain('Mehr Tempo beim Ausbau.');
    // Der Anker-Zusatz hing bisher am gefälschten currentDocument.
    expect(out).toContain('Im Editor ist ein Dokument geöffnet');
  });

  it('lässt den Block weg, wenn weder Dokument noch Sharepic offen ist', async () => {
    const out = await buildSystemMessage(canvasState({ currentCanvas: null }));
    expect(out).not.toContain('AKTUELLES DOKUMENT');
  });
});
