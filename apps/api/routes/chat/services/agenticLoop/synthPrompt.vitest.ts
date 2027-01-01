/**
 * Der Prompt des Schreibers im split-Modus — und die Verbindungs-Notizen, die
 * beide Phasen teilen.
 *
 * Beides ist reine Textmontage aus `SynthPromptContext` bzw. dem Katalog-Stand,
 * und genau das ist der Grund für eigene Tests: `agenticRespondService.vitest.ts`
 * prüft, WELCHER Modus läuft, nie WAS im Prompt landet. Die Fälle hier sind die,
 * in denen ein falscher Zweig den Schreiber zu einer FALSCHEN AUSSAGE über den
 * eigenen Turn bringt — „ich habe nichts recherchiert" neben mitgeführten
 * Quellen, ein Zitiergebot ohne Quellenliste, ein erfundener Dienst-Umfang.
 */
import { describe, it, expect } from 'vitest';

import { createRecipeRegistry } from './recipeRegistry.js';
import { createSourceRegistry } from './sourceRegistry.js';
import {
  INLINE_SOURCE_URL_RULE,
  SOURCE_LINK_RULE,
} from '../../../../agents/langgraph/ChatGraph/nodes/sourceLinkRule.js';

import { buildConnectorNotes, buildRepairSystem, type SynthPromptContext } from './synthPrompt.js';
import { type PersistedStep } from './types.js';

import {
  NO_CAPABILITY_DENIAL_RULE,
  NO_PHANTOM_ACTION_RULE,
} from '../../../../agents/langgraph/ChatGraph/nodes/artifactInventory.js';

import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';
import type { McpCatalog } from '../../agents/mcpCatalog.js';
import type { ToolSet } from 'ai';

function fakeState(overrides: Record<string, unknown> = {}): ChatGraphState {
  return {
    intent: 'agentic',
    userLocale: 'de-DE',
    mcpServerScope: null,
    messages: [],
    agentConfig: {},
    ...overrides,
  } as unknown as ChatGraphState;
}

function mcpCatalog(over: Partial<McpCatalog> = {}): McpCatalog {
  return {
    tools: {},
    labels: new Map(),
    catalogSummary: '',
    scopedServerMissing: false,
    scopedServerUnreachable: false,
    driftedServers: [],
    promptHints: [],
    close: async () => {},
    ...over,
  } as unknown as McpCatalog;
}

const sallyLabels = new Map([
  ['sally_ticket', { serverName: 'Sally', toolName: 'ticket' }],
  ['sally_list', { serverName: 'Sally', toolName: 'list' }],
]);

function ctx(over: Partial<SynthPromptContext> = {}): SynthPromptContext {
  return {
    state: fakeState(),
    systemMessage: 'SYSTEM',
    mcpNote: '',
    steps: [],
    tools: {} as ToolSet,
    sourceRegistry: createSourceRegistry(),
    recipeRegistry: createRecipeRegistry(),
    materialNote: '',
    ...over,
  };
}

/** A carried source makes `carriedSize` > 0 while `freshSize` stays 0 — the
 *  state the "you researched nothing" note must NOT describe. */
function carriedRegistry() {
  const registry = createSourceRegistry();
  registry.seedCarried([
    { title: 'Antrag', url: 'https://example.org/a', content: 'Text' },
  ] as never);
  return registry;
}

describe('buildRepairSystem — Schreiber-Notizen der Werkzeuge', () => {
  it('trägt `fuerSchreiber` des Werkzeugergebnisses als Anweisung in den Prompt', () => {
    const steps: PersistedStep[] = [
      {
        toolCallId: 'c1',
        toolName: 'bundestag',
        args: {},
        result: { resultCount: 2, fuerSchreiber: 'Sag ZUERST: nur Bundestag.' },
      },
    ];
    const prompt = buildRepairSystem('[1] Antrag — https://example.org/a', ctx({ steps }));
    expect(prompt).toContain('Sag ZUERST: nur Bundestag.');
  });

  it('ohne `fuerSchreiber` bleibt der Prompt frei davon', () => {
    const steps: PersistedStep[] = [
      { toolCallId: 'c1', toolName: 'bundestag', args: {}, result: { hinweis: 'Planer-Text' } },
    ];
    const prompt = buildRepairSystem('[1] Antrag', ctx({ steps }));
    expect(prompt).not.toContain('Planer-Text');
    expect(prompt).not.toContain('ANWEISUNG DER WERKZEUGE');
  });
});

describe('buildRepairSystem — Quellenlinks (#5615)', () => {
  it('verlinkt Quellen sonst als quelle:N', () => {
    const prompt = buildRepairSystem('[1] Antrag <https://example.org/a>', ctx());
    expect(prompt).toContain(SOURCE_LINK_RULE);
    expect(prompt).not.toContain(INLINE_SOURCE_URL_RULE);
  });

  it('verlinkt bei inlineSourceLinks die echte URL statt quelle:N', () => {
    const state = fakeState({ agentConfig: { inlineSourceLinks: true } });
    const prompt = buildRepairSystem('[1] Antrag <https://example.org/a>', ctx({ state }));
    expect(prompt).toContain(INLINE_SOURCE_URL_RULE);
    expect(prompt).not.toContain(SOURCE_LINK_RULE);
  });
});

describe('buildRepairSystem — Quellenblock', () => {
  // #5141: „Marskolonie" stand in keiner Quelle, die Antwort band trotzdem
  // eine Mars-Aussage an das Regierungsprogramm.
  it('meldet den Gegenstand der Frage, den keine Quelle kennt', () => {
    const state = fakeState({
      messages: [{ role: 'user', content: 'Was sagen die Grünen zur Marskolonie-Steuer?' }],
    });
    const prompt = buildRepairSystem(
      '[1] Regierungsprogramm — Milliardärssteuer und Vermögenssteuer',
      ctx({ state })
    );
    expect(prompt).toContain('GEGENSTAND OHNE QUELLE: „Marskolonie“');
    expect(prompt).toContain(
      'Ein Marker [N] steht nur hinter einer Aussage, die Quelle N SELBST trägt'
    );
  });

  it('ohne Lücke keine Notiz', () => {
    const state = fakeState({
      messages: [{ role: 'user', content: 'Was sagen die Grünen zur Vermögensteuer?' }],
    });
    const prompt = buildRepairSystem('[1] Regierungsprogramm — Vermögenssteuer', ctx({ state }));
    expect(prompt).not.toContain('GEGENSTAND OHNE QUELLE');
  });

  it('hängt Liste und Zitiergebot an, wenn Quellen da sind', () => {
    const prompt = buildRepairSystem('[1] Antrag — https://example.org/a', ctx());
    expect(prompt).toContain('GESAMMELTE QUELLEN (nummeriert):');
    expect(prompt).toContain('[1] Antrag — https://example.org/a');
    expect(prompt).toContain('ZITIER-REGELN');
    // Ohne Quellen wäre der Ehrlichkeits-Hinweis dran — mit Quellen wäre er
    // eine Falschaussage über denselben Turn.
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
  });

  /**
   * #2954: der AKTUALITÄT-Absatz liess sich ersatzlos löschen, ohne dass ein
   * Test rot wurde — obwohl er die einzige Anweisung im Chat ist, die etwas
   * über das Veröffentlichungsdatum einer Quelle sagt. Hier hängt er am
   * Schreiber des split-Modus, in `toolUsageBlock.vitest.ts` am unified-Modell.
   */
  it('stellt dem Schreiber die Datumsregel zu, sobald Quellen da sind', () => {
    const prompt = buildRepairSystem('[1] Antrag — https://example.org/a', ctx());
    expect(prompt).toContain('AKTUALITÄT:');
    expect(prompt).toContain('dann gilt die NEUESTE');
  });

  // #5286: eine gewählte, aber unlesbare Cloud-Datei ist keine Quelle — und
  // trotzdem kein „nichts recherchiert". Sonst bestritt der Schreiber, dass
  // überhaupt eine Datei angehängt war.
  it('gibt die Notiz über unlesbares Material weiter statt „nichts recherchiert"', () => {
    const materialNote = '\n\nANGEHÄNGTE DATEI NICHT LESBAR: „Protokoll.docx"';
    const prompt = buildRepairSystem('', ctx({ materialNote }));
    expect(prompt).toContain(materialNote);
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
    expect(prompt).not.toContain('GESAMMELTE QUELLEN');
  });

  it('lässt bei leerem Block kein Zitiergebot stehen und sagt es ehrlich', () => {
    const prompt = buildRepairSystem('   ', ctx());
    expect(prompt).not.toContain('GESAMMELTE QUELLEN');
    expect(prompt).not.toContain('ZITIER-REGELN');
    expect(prompt).toContain('hast du NICHTS recherchiert');
    // #3778: der Schreiber hat nie Werkzeuge — „ich verfüge über keine Tools"
    // war wahr für ihn und falsch für das Produkt.
    expect(prompt).toContain(NO_CAPABILITY_DENIAL_RULE);
  });

  // Der #3778-Turn selbst: zwei gescheiterte `notebooks`-Aufrufe. Die
  // Fehlschlag-Notiz sagt „fehlgeschlagen und warum" — „nicht nachgesehen"
  // daneben wäre falsch, und ein echtes „kein Zugriff" muss sagbar bleiben.
  it('überlässt einen gescheiterten Turn der Fehlschlag-Notiz', () => {
    const steps: PersistedStep[] = [
      {
        toolCallId: 'c1',
        toolName: 'notebooks',
        args: { action: 'get', id: 'berlin' },
        result: { error: 'Notebook nicht gefunden oder kein Zugriff.' },
        ok: false,
      },
    ];
    const prompt = buildRepairSystem('', ctx({ steps }));
    expect(prompt).toContain('FEHLGESCHLAGENE WERKZEUGE');
    expect(prompt).not.toContain(NO_CAPABILITY_DENIAL_RULE);
  });

  // #3902, beta 29.09.2026: zwei `find_content` ohne Treffer, und die Antwort
  // lautete „Ich habe in diesem Turn noch nicht in deinen Dokumenten
  // nachgesehen" — die Zeile ohne Material stand hinter der Leer-Notiz.
  it('sagt nach einer leeren Suche „gesucht, nichts gefunden", nicht „nicht nachgesehen"', () => {
    const steps: PersistedStep[] = [
      {
        toolCallId: 'c1',
        toolName: 'find_content',
        args: { action: 'search', query: 'Radverkehrsstrategie' },
        result: { resultCount: 0, results: [] },
      },
    ];
    const prompt = buildRepairSystem('', ctx({ steps }));
    expect(prompt).toContain('LEERE ERGEBNISSE');
    expect(prompt).toContain('Du HAST in diesem Turn nachgesehen');
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
    expect(prompt).not.toContain(NO_CAPABILITY_DENIAL_RULE);
  });

  it('gibt eine Werkzeug-Notiz ohne Quellen weiter, statt „nichts recherchiert" zu sagen', () => {
    const steps: PersistedStep[] = [
      {
        toolCallId: 'c1',
        toolName: 'nationalrat',
        args: { query: 'Klima', typ: ['Anfrage'] },
        result: {
          resultCount: 0,
          sources: '',
          fuerSchreiber: 'Anfragen sind von der Lizenz ausgenommen.',
        },
      },
    ];
    const prompt = buildRepairSystem('', ctx({ steps }));
    expect(prompt).toContain('Anfragen sind von der Lizenz ausgenommen.');
    expect(prompt).toContain('Du HAST in diesem Turn nachgesehen');
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
  });

  it('unterscheidet mitgeführte von gar keinen Quellen', () => {
    const prompt = buildRepairSystem('[1] Antrag', ctx({ sourceRegistry: carriedRegistry() }));
    // Der Turn HAT Material — die „nichts recherchiert"-Zeile daneben war die
    // Aussage, mit der das Modell dem*der Nutzer*in sichtbar angehängte Quellen
    // ins Gesicht abstritt.
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
    expect(prompt).toContain('NICHT neu recherchiert');
    expect(prompt).toContain('du darfst sie mit [N] belegen');
  });

  // #5182, live 30.10.2026: mitgeführte Redeausschnitte, `bundestag_reden`
  // scheitert in diesem Turn. Die Zeile „NICHT neu recherchiert … sag, dass du
  // neu nachschlagen müsstest" überstimmte als letzter Absatz die
  // Fehlschlag-Notiz, und der werkzeuglose Schreiber kündigte die Suche an.
  it.each([
    ['gescheiterten', { result: { error: 'Keine Rede enthält die Phrase.' }, ok: false as const }],
    ['leeren', { result: { results: [] } }],
  ])(
    'sagt nach einem %s Abruf neben mitgeführten Quellen nicht „neu nachschlagen"',
    (_label, outcome) => {
      const steps: PersistedStep[] = [
        {
          toolCallId: 'c1',
          toolName: 'bundestag_reden',
          args: { redner: 'Katrin Uhlig' },
          ...outcome,
        },
      ];
      const prompt = buildRepairSystem(
        '[1] Antrag',
        ctx({ steps, sourceRegistry: carriedRegistry() })
      );
      expect(prompt).not.toContain('NICHT neu recherchiert');
      expect(prompt).not.toContain('neu nachschlagen müsstest');
      expect(prompt).toContain('Du HAST in diesem Turn nachgesehen');
      expect(prompt).toContain('du darfst sie mit [N] belegen');
      expect(prompt).toContain('kündige keine weitere Suche an');
    }
  );

  it('schweigt zur Recherche, wenn ein Verbindungs-Tool gelaufen ist', () => {
    const steps: PersistedStep[] = [
      { toolName: 'sally_ticket', serverName: 'Sally', result: { ok: true } } as never,
    ];
    const prompt = buildRepairSystem('', ctx({ steps }));
    // Ein MCP-Tool registriert keine Quellen. „Nichts recherchiert" wäre hier
    // wahr im Buchstaben und falsch in der Sache.
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
  });

  /**
   * Der vierte Kanal, und der, an dem die Aufzählung riss: `summarize` fuhr
   * Map-Reduce über das hochgeladene PDF, und der Schreiber las trotzdem, er
   * habe nichts erhalten (live 24.08.2026).
   */
  it('schweigt zur Recherche, wenn ein Werkzeug Nutzlast statt Quellen lieferte', () => {
    const steps: PersistedStep[] = [
      { toolName: 'summarize', result: { summary: 'Der Beschluss regelt …' } } as never,
    ];
    const prompt = buildRepairSystem('', ctx({ steps }));
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
    expect(prompt).toContain('Der Beschluss regelt …');
  });

  /**
   * Live 27.10.2026: `website_erkunden` lief, die Karte zeigte zwei
   * Screenshots, und der Schreiber antwortete „Ich kann keine Screenshots von
   * Webseiten erstellen" — er hatte nur „du hast NICHTS recherchiert" gelesen.
   */
  it('meldet dem Schreiber die Website-Erkundung samt Screenshots', () => {
    const steps: PersistedStep[] = [
      {
        toolName: 'website_erkunden',
        result: {
          summary: 'Took screenshots of the homepage and the climate page.',
          screenshots: [
            { name: 'homepage.png', url: '/api/compute-assets/a.png' },
            { name: 'klimaschutz.png', url: '/api/compute-assets/b.png' },
          ],
          fehlend: 0,
          schritte: 5,
          abgebrochen: false,
        },
      } as never,
    ];
    const prompt = buildRepairSystem('', ctx({ steps }));
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
    expect(prompt).toContain('in 5 Schritten bedient');
    expect(prompt).toContain('homepage.png, klimaschutz.png');
    expect(prompt).toContain('behaupte NIE, du könntest keine Screenshots machen');
    expect(prompt).toContain('Took screenshots of the homepage');
    expect(prompt).toContain('Antworte auf Deutsch');
  });

  it('stellt einen website_erkunden mit Zeitlimit nicht als Erfolg dar', () => {
    const steps: PersistedStep[] = [
      {
        toolName: 'website_erkunden',
        result: {
          summary:
            'Teilergebnis (Zeitlimit erreicht, der Browser wurde vorzeitig gestoppt) nach 9 Schritten.',
          screenshots: [{ name: 'homepage.png', url: '/api/compute-assets/a.png' }],
          fehlend: 1,
          schritte: 9,
          abgebrochen: false,
          zeitlimit: true,
        },
      } as never,
    ];
    const prompt = buildRepairSystem('', ctx({ steps }));
    expect(prompt).not.toContain('hast du NICHTS recherchiert');
    expect(prompt).toContain('Teilergebnis – Zeitlimit erreicht');
    expect(prompt).toContain('homepage.png');
    expect(prompt).not.toContain('Schritten bedient — erfolgreich');
  });

  it('lässt den Hinweis stehen, wenn dasselbe Werkzeug NICHTS lieferte', () => {
    const steps: PersistedStep[] = [
      {
        toolName: 'summarize',
        result: { error: 'Kein Text zum Zusammenfassen gefunden' },
      } as never,
    ];
    const prompt = buildRepairSystem('', ctx({ steps }));
    // Ein Fehlschlag ist kein Ergebnis — sonst schaltete ein gescheiterter
    // Aufruf die Ehrlichkeit ab, statt sie zu erübrigen.
    expect(prompt).toContain('hast du NICHTS recherchiert');
  });
});

describe('buildRepairSystem — Rezept', () => {
  it('trägt ein selbst geladenes Rezept in den Prompt', () => {
    const recipeRegistry = createRecipeRegistry();
    recipeRegistry.register({
      mention: 'presse',
      title: 'Pressemitteilung',
      body: 'REZEPTTEXT',
    } as never);
    const prompt = buildRepairSystem('', ctx({ recipeRegistry }));
    // Split-Modus ist der EINZIGE Kanal dafür: dieses Modell hat keine Tools
    // und sieht das `rezept_laden`-Ergebnis nie.
    expect(prompt).toContain('REZEPTTEXT');
  });

  it('hängt an ein Social-Rezept die eine Sharepic-Rückfrage (#4367)', () => {
    const recipeRegistry = createRecipeRegistry();
    recipeRegistry.register({
      mention: 'instagram',
      title: 'Instagram',
      body: 'REZEPTTEXT',
    } as never);
    const prompt = buildRepairSystem('', ctx({ recipeRegistry }));
    expect(prompt).toContain('ABSCHLUSS');
    expect(prompt).toContain('Soll ich daraus ein Sharepic machen?');
  });
});

describe('buildRepairSystem — Tabellen-Werkzeug (#5042)', () => {
  const tabelleTools = { tabelle_auswerten: {} } as unknown as ToolSet;

  it('sagt dem werkzeuglosen Schreiber, dass die Auswertung nicht lief', () => {
    const prompt = buildRepairSystem('', ctx({ tools: tabelleTools }));
    expect(prompt).toContain('TABELLE IN DIESEM TURN NICHT AUSGEWERTET');
    expect(prompt).toContain('auch nicht als JSON');
  });

  it('schweigt, wenn das Werkzeug in diesem Turn lief', () => {
    const steps = [
      { toolCallId: 't1', toolName: 'tabelle_auswerten', args: {}, result: { ergebnis: '42' } },
    ] as PersistedStep[];
    const prompt = buildRepairSystem('', ctx({ tools: tabelleTools, steps }));
    expect(prompt).not.toContain('NICHT AUSGEWERTET');
  });

  it('schweigt ohne montiertes Werkzeug', () => {
    expect(buildRepairSystem('', ctx())).not.toContain('NICHT AUSGEWERTET');
  });
});

describe('buildRepairSystem — Reihenfolge und Rahmen', () => {
  it('setzt Systemnachricht, Connector-Notiz und Quellen in dieser Folge', () => {
    const prompt = buildRepairSystem('[1] Antrag', ctx({ mcpNote: '\n\nMCPNOTE' }));
    expect(prompt.indexOf('SYSTEM')).toBeLessThan(prompt.indexOf('MCPNOTE'));
    expect(prompt.indexOf('MCPNOTE')).toBeLessThan(prompt.indexOf('GESAMMELTE QUELLEN'));
  });

  it('schliesst mit Sprachregel und Anweisungs-Hierarchie ab', () => {
    const prompt = buildRepairSystem('', ctx());
    expect(prompt).toContain('Antworte auf Deutsch (Du-Form, Genderstern).');
    // Der einzige Injektionsschutz auf diesem Pfad — vor der Vereinheitlichung
    // lief der unified-Modus ganz ohne ihn.
    expect(prompt).toContain('-Markierungen');
  });
});

describe('buildConnectorNotes — Dienst-Lage', () => {
  const notes = (
    state: ChatGraphState,
    over: {
      mcpCatalog?: McpCatalog | null;
      mcpCapabilityQuestion?: boolean;
      staleConnectorName?: string | null;
    } = {}
  ) =>
    buildConnectorNotes({
      state,
      mcpCatalog: over.mcpCatalog ?? null,
      mcpCapabilityQuestion: over.mcpCapabilityQuestion ?? false,
      staleConnectorName: over.staleConnectorName ?? null,
    });

  // #5602: der Klebe-Scope des vorigen Zuges ist weg, der Verlauf zeigt aber
  // noch dessen Werkzeugantworten — ohne Notiz setzt das Modell das Muster
  // ohne Werkzeug fort und erfindet Daten samt Quellenzeile.
  it('verbietet Daten eines Dienstes, der seit dem vorigen Zug fehlt', () => {
    const out = notes(fakeState(), { staleConnectorName: 'Rateo' });
    expect(out.mcpNote).toContain('Rateo');
    expect(out.mcpNote).toContain('nicht mehr verfügbar');
    expect(out.mcpNote).toContain('Werkzeugergebnis dieses Zugs');
  });

  it('schweigt ohne verworfenen Dienst', () => {
    expect(notes(fakeState()).mcpNote).toBe('');
  });

  it('sagt einen fehlenden Dienst an, statt tool-los weiterzulaufen', () => {
    const out = notes(fakeState({ mcpServerScope: 'sally' }), {
      mcpCatalog: mcpCatalog({ scopedServerMissing: true }),
    });
    expect(out.mcpNote).toContain('nicht (mehr) verbunden');
    expect(out.mcpNote).toContain('erfinde keine Ergebnisse');
  });

  it('trennt „nicht erreichbar" von „nicht verbunden"', () => {
    const out = notes(fakeState({ mcpServerScope: 'sally' }), {
      mcpCatalog: mcpCatalog({ scopedServerUnreachable: true }),
    });
    // Zwei verschiedene Auskünfte an den*die Nutzer*in: gelöscht heisst
    // Einstellungen prüfen, unerreichbar heisst später nochmal versuchen.
    expect(out.mcpNote).toContain('gerade nicht erreichbar');
    expect(out.mcpNote).not.toContain('nicht (mehr) verbunden');
  });

  it('bindet einen ausdrücklich erwähnten Dienst verbindlich ein', () => {
    const out = notes(fakeState({ mcpServerScope: 'sally' }), {
      mcpCatalog: mcpCatalog({ labels: sallyLabels }),
    });
    expect(out.mcpServerNames).toEqual(['Sally']);
    expect(out.mcpNote).toContain('explizit angesprochen');
  });

  it('formuliert die Klebe-Scope eines agentic-Turns als Rückblick', () => {
    const out = notes(fakeState({ intent: 'agentic', mcpServerScope: null }), {
      mcpCatalog: mcpCatalog({ labels: sallyLabels }),
    });
    expect(out.mcpNote).toContain('zuletzt mit dem Dienst Sally gearbeitet');
    expect(out.mcpNote).not.toContain('explizit angesprochen');
  });

  it('bietet den festen Konnektor eines Friends an, ohne andere Tools zu verbieten', () => {
    const out = notes(
      fakeState({
        mcpServerScope: null,
        friendContext: { cards: [], folders: [], connectorId: 'fest' },
      }),
      { mcpCatalog: mcpCatalog({ labels: sallyLabels }) }
    );
    expect(out.mcpNote).toContain('zusätzlich die Tools des Dienstes Sally');
    expect(out.mcpNote).not.toContain('zuletzt');
    expect(out.mcpNote).not.toContain('nicht mit einem anderen');
  });

  it('zählt bei einer Fähigkeitsfrage genau die montierten Tools auf', () => {
    const out = notes(fakeState({ mcpServerScope: 'sally' }), {
      mcpCatalog: mcpCatalog({ labels: sallyLabels }),
      mcpCapabilityQuestion: true,
    });
    expect(out.mcpNote).toContain('GENAU diese Tools bereit: ticket, list');
    expect(out.mcpNote).toContain('erfinde keine weiteren');
  });

  it('lässt die Aufzählung weg, wenn kein Dienst angesprochen wurde', () => {
    const out = notes(fakeState({ mcpServerScope: null }), {
      mcpCatalog: mcpCatalog({ labels: sallyLabels }),
      mcpCapabilityQuestion: true,
    });
    // Ohne Scope gäbe es keinen Dienst, über dessen Umfang man Auskunft geben
    // könnte — die Liste wäre eine Behauptung über irgendwen.
    expect(out.mcpNote).not.toContain('GENAU diese Tools');
  });

  it('löst Datum und Land in den Hinweisen eines verwalteten Konnektors auf', () => {
    const out = notes(fakeState({ userLocale: 'de-AT', mcpServerScope: 'system-bahn' }), {
      mcpCatalog: mcpCatalog({
        labels: sallyLabels,
        promptHints: ['Heute ist {{TODAY_ISO}} in {{COUNTRY}}.'],
      }),
    });
    expect(out.systemNote).toContain(`Heute ist ${new Date().toISOString().slice(0, 10)} in AT.`);
    expect(out.systemNote).not.toContain('{{');
  });

  it('schweigt, wenn kein verwalteter Konnektor montiert ist', () => {
    const out = notes(fakeState(), { mcpCatalog: mcpCatalog({ labels: sallyLabels }) });
    expect(out.systemNote).toBe('');
  });

  // Die Rückfrage „welchen Dienst?" hing am stillgelegten Intent `mcp`
  // (#4043). Ein Turn ohne Konnektor bekommt keine Konnektor-Notiz mehr; ein
  // genannter, aber fehlender Dienst bleibt `scopedServerMissing`.
  it('schweigt ohne montierten Konnektor', () => {
    const out = notes(fakeState({ intent: 'agentic', mcpServerScope: null }), { mcpCatalog: null });
    expect(out.mcpNote).toBe('');
  });

  it('reicht den Werkzeug-Katalog unabhängig von einer Fähigkeitsfrage durch', () => {
    const out = notes(fakeState(), {
      mcpCatalog: mcpCatalog({ catalogSummary: 'Sally: ticket(id), list()' }),
      mcpCapabilityQuestion: false,
    });
    // Der Planer muss die Geschwister-Tools SEHEN, bevor er wegen eines
    // fehlenden Parameters zurückfragt.
    expect(out.connectorCatalogNote).toContain('Sally: ticket(id), list()');
  });
});

describe('buildRepairSystem — Erinnerungs-Behauptung ohne Werkzeug (#3914)', () => {
  it('trägt auf einem Turn ohne Schritte die Regel samt notiert/gemerkt-Formen', () => {
    // Beta 30.09.2026: steps=0, „Ich habe mir das notiert." — kein memory-Aufruf.
    const prompt = buildRepairSystem('', ctx({ steps: [] }));
    expect(prompt).toContain(NO_PHANTOM_ACTION_RULE);
    expect(prompt).toContain('Ich habe mir das notiert/gemerkt/gespeichert');
    expect(prompt).toContain('nur, wenn das Werkzeug `memory` in diesem Turn gelaufen ist');
  });
});
