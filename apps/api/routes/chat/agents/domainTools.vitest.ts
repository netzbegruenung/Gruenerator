import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { DraftFailedError } from '../../../services/sharepicCreator/draftFailure.js';
import { CHAT_BUDGET } from '../../../services/bundestag/qa/budget.js';
import { createSourceRegistry } from '../services/agenticLoop/sourceRegistry.js';

import { ANSWER_MARGIN_MS, Deadline } from '../../../utils/deadline.js';
import { TOOL_TIMEOUT_OVERRIDES_MS } from '../services/agenticLoop/types.js';

import {
  bundestagDeadlineMs,
  makeAbgeordnetenwatchTool,
  makeBundestagRedenTool,
  makeBundestagTool,
  makeCreateBoardTool,
  makeCreateDocTool,
  makeCreateSharepicTool,
  makeImageTool,
  makeParlamentLesenTool,
  makeSummaryTool,
  threadImageNotTaken,
} from './domainTools.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

const summarizeNode = vi.fn<(s: unknown) => Promise<unknown>>();
const imageNode = vi.fn<(s: unknown) => Promise<unknown>>();
// Die beiden Parlaments-Werkzeuge rufen den Kern, nicht den Knoten — deshalb
// steht die Attrappe hier am Kern. Dass der Kern seinen Dienst wirklich
// erreicht, prüft `domainToolsDelegation.vitest.ts` am ECHTEN Knoten.
const retrieveBundestag =
  vi.fn<(q: string, l: unknown, f: unknown, d?: unknown) => Promise<unknown>>();
const readBundestagRefs = vi.fn<(o: unknown) => Promise<unknown>>();
const countBundestagDocs = vi.fn<(o: unknown) => Promise<unknown>>();
const suggestBundestagRelaxations = vi.fn<(o: unknown) => Promise<unknown>>(async () => []);
const readLandtagRefs = vi.fn<(o: unknown) => Promise<unknown>>();
vi.mock('../../../services/landtag/index.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readLandtagRefs: (o: unknown): Promise<unknown> => readLandtagRefs(o),
}));
vi.mock('../../../services/bundestag/qa/index.js', () => ({
  readBundestagRefs: (o: unknown): Promise<unknown> => readBundestagRefs(o),
  countBundestagDocs: (o: unknown): Promise<unknown> => countBundestagDocs(o),
  suggestBundestagRelaxations: (o: unknown): Promise<unknown> => suggestBundestagRelaxations(o),
}));
// Nur die Suche ist Attrappe; Filter, Titel und URL laufen echt.
const searchBundestagReden = vi.fn<(s: unknown) => Promise<unknown>>();
vi.mock('../../../services/bundestag/reden.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  searchBundestagReden: (s: unknown): Promise<unknown> => searchBundestagReden(s),
}));
const retrieveAbgeordnetenwatch = vi.fn<(q: string, l: unknown, o?: unknown) => Promise<unknown>>();
const retrieveBundestagFamily = vi.fn<(r: string, l: unknown, s?: unknown) => Promise<unknown>>();
vi.mock('../../../agents/langgraph/ChatGraph/nodes/searchNode.js', () => ({
  retrieveBundestagFamily: (r: string, l: unknown, sig?: unknown): Promise<unknown> =>
    retrieveBundestagFamily(r, l, sig),
  retrieveBundestag: (q: string, l: unknown, f: unknown, d?: unknown): Promise<unknown> =>
    retrieveBundestag(q, l, f, d),
  retrieveAbgeordnetenwatch: (q: string, l: unknown, o?: unknown): Promise<unknown> =>
    retrieveAbgeordnetenwatch(q, l, o),
}));
vi.mock('../../../agents/langgraph/ChatGraph/nodes/summarizeNode.js', () => ({
  summarizeNode: (s: unknown): Promise<unknown> => summarizeNode(s),
}));
vi.mock('../../../agents/langgraph/ChatGraph/nodes/imageNode.js', () => ({
  imageNode: (s: unknown): Promise<unknown> => imageNode(s),
}));
const runSharepicGeneration = vi.fn<(o: unknown) => Promise<unknown>>();
const runDocGeneration = vi.fn<(o: unknown) => Promise<unknown>>();
const createSheetFromFile = vi.fn<(o: unknown) => Promise<unknown>>();
const runBoardGeneration = vi.fn<(o: unknown) => Promise<unknown>>();
vi.mock('../services/intentExecutionService.js', () => ({
  runSharepicGeneration: (o: unknown): Promise<unknown> => runSharepicGeneration(o),
  runDocGeneration: (o: unknown): Promise<unknown> => runDocGeneration(o),
  createSheetFromFile: (o: unknown): Promise<unknown> => createSheetFromFile(o),
  runBoardGeneration: (o: unknown): Promise<unknown> => runBoardGeneration(o),
}));

const threadImageInLibrary = vi.fn<(s: unknown) => Promise<string | null>>(async () => null);
vi.mock('../services/sharepicTurnPhotos.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  threadImageInLibrary: (s: unknown) => threadImageInLibrary(s),
}));

type SseEvent = { type: string; payload: unknown };
function fakeSse(sink: SseEvent[]) {
  return {
    send: (type: string, payload: unknown) => sink.push({ type, payload }),
  } as unknown as Parameters<typeof makeSummaryTool>[0]['sse'];
}

const baseState = {
  intent: 'search',
  searchQuery: null,
  userLocale: 'de-DE',
  documentIds: [],
  documentChatIds: [],
} as unknown as ChatGraphState;

function exec(tool: unknown, input: unknown) {
  return (tool as { execute: (i: unknown, o: { toolCallId: string }) => Promise<unknown> }).execute(
    input,
    { toolCallId: 'c1' }
  );
}

describe('makeSummaryTool', () => {
  beforeEach(() => summarizeNode.mockReset());

  it('emits summary_start/summary_complete and returns the digest', async () => {
    summarizeNode.mockResolvedValue({ summaryContext: 'Kurzfassung.', summaryTimeMs: 1200 });
    const events: SseEvent[] = [];
    const state = {
      ...baseState,
      intent: 'summary',
      documentIds: ['d1', 'd2'],
      documentChatIds: ['dc1'],
    } as unknown as ChatGraphState;
    const out = (await exec(makeSummaryTool({ sse: fakeSse(events), state }), {})) as {
      summary?: string;
    };
    expect(out.summary).toBe('Kurzfassung.');
    expect(events.map((e) => e.type)).toEqual(['summary_start', 'summary_complete']);
    expect((events[0].payload as { documentCount: number }).documentCount).toBe(3);
    expect((events[1].payload as { summaryLength: number }).summaryLength).toBe(
      'Kurzfassung.'.length
    );
  });

  it('returns an error result when nothing could be summarized', async () => {
    summarizeNode.mockResolvedValue({ summaryContext: '', summaryTimeMs: 5 });
    const events: SseEvent[] = [];
    const out = (await exec(
      makeSummaryTool({
        sse: fakeSse(events),
        state: { ...baseState, intent: 'summary' } as ChatGraphState,
      }),
      {}
    )) as { error?: string; summary?: string };
    expect(out.error).toBeTruthy();
    expect(out.summary).toBeUndefined();
    // summary_complete still fires so the progress indicator resolves.
    expect(events.map((e) => e.type)).toEqual(['summary_start', 'summary_complete']);
  });
});

describe('makeBundestagRedenTool', () => {
  // Block statt Ausdruck: ein von beforeEach zurückgegebener Wert gilt als
  // Aufräum-Funktion, und Vitest riefe die Attrappe sonst nach dem Test auf.
  beforeEach(() => {
    searchBundestagReden.mockReset();
  });

  const rede = {
    speaker: 'Katrin Uhlig',
    party: 'GRÜNE',
    date: '2025-05-23',
    excerpt: 'Wärmeplanung ist Planungssicherheit. ENDE',
    protokollNummer: '21/8',
    wahlperiode: 21,
    herausgeber: 'BT',
    topTitle: null,
    score: 0.75,
  };
  const make = (state: Partial<ChatGraphState> = {}, sourceRegistry = createSourceRegistry()) =>
    makeBundestagRedenTool({
      state: { ...baseState, ...state } as ChatGraphState,
      sourceRegistry,
    });

  it('registriert je Rede eine Quelle mit Redetext und Protokoll-PDF, Karte nur in uiCard', async () => {
    searchBundestagReden.mockResolvedValue({ speeches: [rede], wpFallback: false });
    const sourceRegistry = createSourceRegistry();
    const out = (await exec(
      make(
        { lastUserTextNoMentions: 'Wann hat Katrin Uhlig zuletzt über Wärmeplanung gesprochen?' },
        sourceRegistry
      ),
      { thema: 'Wärmeplanung', redner: 'Katrin Uhlig' }
    )) as { resultCount: number; sources: string; uiCard: Record<string, unknown> };
    expect(searchBundestagReden).toHaveBeenCalledWith({
      thema: 'Wärmeplanung',
      redner: 'Katrin Uhlig',
      sortierung: 'neueste',
    });
    expect(out.resultCount).toBe(1);
    expect(out.sources).toContain('Rede Katrin Uhlig (GRÜNE) · Plenarprotokoll 21/8 · 23.05.2025');
    expect(out.sources).toContain('ENDE');
    expect(sourceRegistry.renderAll()).toContain('https://dserver.bundestag.de/btp/21/21008.pdf');
    expect(out.uiCard).toEqual({
      thema: 'Wärmeplanung',
      filter: ['Redner*in: Katrin Uhlig', 'Sortierung: neueste zuerst'],
      reden: [
        {
          redner: 'Katrin Uhlig',
          partei: 'GRÜNE',
          datum: '2025-05-23',
          protokoll: '21/8',
          top: null,
          url: 'https://dserver.bundestag.de/btp/21/21008.pdf',
        },
      ],
    });
  });

  it('gesetzte Argumente schlagen den Wortlaut', async () => {
    searchBundestagReden.mockResolvedValue({ speeches: [], wpFallback: false });
    const out = (await exec(make({ lastUserTextNoMentions: 'Was sagt die SPD seit 2025?' }), {
      thema: 'Rente',
      fraktion: 'Union',
    })) as { error?: string };
    expect(searchBundestagReden).toHaveBeenCalledWith({
      thema: 'Rente',
      datumVon: '2025-01-01',
      fraktion: 'Union',
    });
    expect(out.error).toBe('Keine passenden Reden gefunden.');
  });

  it('meldet einen Ausfall als Ausfall', async () => {
    searchBundestagReden.mockRejectedValue(new Error('down'));
    const out = (await exec(make(), { thema: 'x y' })) as { error?: string };
    expect(out.error).toContain('nicht erreichbar');
  });

  it('kennzeichnet einen gekappten Redetext, einen vollständigen nicht', async () => {
    searchBundestagReden.mockResolvedValue({
      speeches: [{ ...rede, excerpt: `${'a'.repeat(4000)}…` }, rede],
      wpFallback: false,
    });
    const sourceRegistry = createSourceRegistry();
    await exec(make({}, sourceRegistry), { thema: 'Wärmeplanung' });
    const text = sourceRegistry.renderAll();
    expect(text.match(/Redetext gekürzt/g)).toHaveLength(1);
  });

  it('sperrt Österreich, ohne zu suchen', async () => {
    const out = (await exec(make({ userLocale: 'de-AT' }), { thema: 'x y' })) as {
      error?: string;
    };
    expect(out.error).toBeTruthy();
    expect(searchBundestagReden).not.toHaveBeenCalled();
  });
});

describe('makeParlamentLesenTool', () => {
  beforeEach(() => readBundestagRefs.mockReset());

  const doc = {
    ref: '21/1928',
    dokumentnummer: '21/1928',
    drucksachetyp: 'Gesetzentwurf',
    titel: 'T',
    datum: '2025-10-01',
    urheber: ['Bundesregierung'],
    pdfUrl: 'https://dserver.bundestag.de/btd/21/019/2101928.pdf',
    textSource: 'pdf',
    relevant: true,
    points: [{ aussage: 'Das Gesetz kommt.', zitat: 'Es tritt in Kraft.', method: 'exact' }],
    droppedPoints: 0,
    windowsRead: 1,
    windowsTotal: 1,
    skipped: null,
  };
  const make = (locale = 'de-DE') =>
    makeParlamentLesenTool({
      state: { ...baseState, userLocale: locale } as ChatGraphState,
      sourceRegistry: createSourceRegistry(),
    });

  it('reicht Refs, Auftrag und CHAT_BUDGET an den Dienst und registriert die Treffer', async () => {
    readBundestagRefs.mockResolvedValue({ documents: [doc], notes: [], nichtGefunden: [] });
    const out = (await exec(make(), {
      quelle: 'bundestag',
      dokumente: ['21/1928'],
      frage: 'Was regelt das Gesetz?',
      auftrag: 'zusammenfassung',
    })) as { resultCount: number; sources: string; nichtGelesen: unknown[] };
    expect(readBundestagRefs).toHaveBeenCalledWith({
      question: 'Was regelt das Gesetz?',
      refs: ['21/1928'],
      auftrag: 'zusammenfassung',
      budget: CHAT_BUDGET,
    });
    expect(out.resultCount).toBe(1);
    expect(out.nichtGelesen).toEqual([]);
    expect(out.sources).toContain('BT-Drs. 21/1928 · Gesetzentwurf · 01.10.2025 · Bundesregierung');
    expect(out.sources).toContain('• Das Gesetz kommt. — „Es tritt in Kraft.“');
  });

  it('listet übersprungene Dokumente mit Grund unter nichtGelesen', async () => {
    readBundestagRefs.mockResolvedValue({
      documents: [
        doc,
        { ...doc, ref: '21/2', points: [], skipped: 'missing' },
        { ...doc, ref: '21/3', points: [], skipped: 'budget' },
        { ...doc, ref: '21/4', points: [], skipped: null },
      ],
      notes: ['Nicht gefunden bei DIP: 21/5.'],
      nichtGefunden: ['21/5'],
    });
    const out = (await exec(make(), {
      quelle: 'bundestag',
      dokumente: ['21/1928', '21/2', '21/3', '21/4'],
      frage: 'Frage?',
    })) as {
      resultCount: number;
      nichtGelesen: { ref: string; grund: string }[];
      hinweise: string[];
    };
    expect(readBundestagRefs.mock.calls[0]![0]).toMatchObject({ auftrag: 'frage' });
    expect(out.resultCount).toBe(1);
    expect(out.nichtGelesen).toEqual([
      { ref: '21/5', grund: 'bei DIP nicht gefunden' },
      { ref: '21/2', grund: 'kein Volltext verfügbar' },
      { ref: '21/3', grund: 'Lesebudget erschöpft' },
      { ref: '21/4', grund: 'keine belegte Aussage zur Frage' },
    ]);
    expect(out.hinweise).toEqual(['Nicht gefunden bei DIP: 21/5.']);
    // Die Karte zählt nur gelesene Dokumente; die DIP-Fehlanzeigen davor dürfen die Gründe nicht verschieben.
    expect(
      (out as unknown as { uiCard: { nichtGelesen: { grund: string }[] } }).uiCard.nichtGelesen.map(
        (n) => n.grund
      )
    ).toEqual([
      'kein Volltext verfügbar',
      'Lesebudget erschöpft',
      'keine belegte Aussage zur Frage',
    ]);
  });

  it('meldet einen Fehler mit Grund, wenn kein einziges Dokument gelesen wurde', async () => {
    // Live 28.10.2026, Antwort 21/8813: die PDF lag noch nicht auf dem Server
    // (404), das Ergebnis war ein nacktes „0 Ergebnisse" mit ok=true.
    readBundestagRefs.mockResolvedValue({
      documents: [{ ...doc, ref: '21/8813', points: [], skipped: 'missing' }],
      notes: [],
      nichtGefunden: [],
    });
    const out = (await exec(make(), {
      quelle: 'bundestag',
      dokumente: ['21/8813'],
      frage: 'Was hat die Bundesregierung geantwortet?',
    })) as {
      resultCount: number;
      error: string;
      naechsterSchritt: string;
      nichtGelesen: { ref: string }[];
    };
    expect(out.resultCount).toBe(0);
    expect(out.error).toContain('Nichts gelesen');
    expect(out.error).toContain('21/8813: kein Volltext verfügbar');
    // Die Anweisung ans Modell steht nicht auf der Karte der Person.
    expect(out.error).not.toContain('noch nicht');
    expect(out.naechsterSchritt).toContain('noch nicht');
    expect(out.nichtGelesen).toHaveLength(1);
  });

  it('nennt bei leerem Debattenschnitt die echten Seiten und verweist für eine Rede auf bundestag_reden', async () => {
    // Live 29.10.2026: „gib die Rede wörtlich wieder“ → selbst gebildete Ref
    // „PlPr 21/96 S. 1-200“, Reden dort ab S. 11785; gemeldet wurde nur „kein Volltext“.
    readBundestagRefs.mockResolvedValue({
      documents: [
        {
          ...doc,
          ref: 'PlPr 21/96 S. 1-200',
          points: [],
          skipped: 'missing',
          fehlgrund: {
            art: 'seitenbereich',
            text: 'In Plenarprotokoll 21/96 beginnt keine Rede auf S. 1–200; die Reden beginnen dort auf S. 11785–12008',
          },
        },
      ],
      notes: [],
      nichtGefunden: [],
    });
    const out = (await exec(make(), {
      quelle: 'bundestag',
      dokumente: ['PlPr 21/96 S. 1-200'],
      frage: 'Gib die Rede von Katrin Uhlig wörtlich wieder.',
    })) as { resultCount: number; error: string; naechsterSchritt: string };
    expect(out.resultCount).toBe(0);
    expect(out.error).toContain('die Reden beginnen dort auf S. 11785–12008');
    expect(out.error).not.toContain('bundestag_reden');
    expect(out.naechsterSchritt).toContain('bundestag_reden');
    expect(out.error).not.toContain('kein Volltext');
    expect(out.naechsterSchritt).not.toContain('frisch veröffentlichten Drucksache');
  });

  it('meldet einen Fehler, wenn keine der Refs bei DIP existiert', async () => {
    readBundestagRefs.mockResolvedValue({
      documents: [],
      notes: ['Nicht gefunden bei DIP: 21/99999.'],
      nichtGefunden: ['21/99999'],
    });
    const out = (await exec(make(), {
      quelle: 'bundestag',
      dokumente: ['21/99999'],
      frage: 'Was steht drin?',
    })) as { resultCount: number; error: string; naechsterSchritt: string };
    expect(out.resultCount).toBe(0);
    expect(out.error).toContain('21/99999: bei DIP nicht gefunden');
    expect(out.error).not.toContain('Refs nie selbst bilden');
    expect(out.naechsterSchritt).toContain('Refs nie selbst bilden');
  });

  describe('Antwort auf eine Anfrage', () => {
    const familie = (documents: unknown[]) =>
      retrieveBundestagFamily.mockResolvedValue({
        results: [],
        totals: null,
        documents,
        notes: [],
      });
    const anfrage = {
      ref: '21/8725',
      drucksachetyp: 'Kleine Anfrage',
      datum: '2026-10-20',
      titel: 'T',
      urheber: [],
      pdfUrl: null,
    };

    beforeEach(() => {
      retrieveBundestagFamily.mockReset();
    });

    it('liegt noch keine Antwort vor, ist das ein Befund und kein Fehlschlag (live 29.10.2026)', async () => {
      familie([anfrage]);
      const out = (await exec(make(), {
        quelle: 'bundestag',
        dokumente: ['21/8725'],
        frage: 'Was antwortet die Bundesregierung?',
      })) as Record<string, any>;
      expect(readBundestagRefs).not.toHaveBeenCalled();
      expect(out['error']).toBeUndefined();
      expect(out['resultCount']).toBe(0);
      expect(out['nichtGelesen'][0].grund).toBe(
        'Die Antwort der Bundesregierung auf BT-Drs. 21/8725 liegt noch nicht vor (Kleine Anfrage vom 20.10.2026; die Frist beträgt in der Regel 14 Tage).'
      );
      expect(out['hinweise']).toEqual([out['nichtGelesen'][0].grund]);
      expect(out['naechsterSchritt']).toContain('nicht als Antwort ausgeben');
    });

    it('liegt die Antwort vor, wird sie statt der Anfrage gelesen', async () => {
      familie([
        anfrage,
        { ...anfrage, ref: '21/8913', drucksachetyp: 'Antwort', datum: '2026-11-03' },
      ]);
      readBundestagRefs.mockResolvedValue({
        documents: [{ ...doc, ref: '21/8913', drucksachetyp: 'Antwort' }],
        notes: [],
        nichtGefunden: [],
      });
      const out = (await exec(make(), {
        quelle: 'bundestag',
        dokumente: ['21/8725'],
        frage: 'Was antwortet die Bundesregierung?',
      })) as Record<string, any>;
      expect(readBundestagRefs.mock.calls[0]![0]).toMatchObject({ refs: ['21/8913'] });
      expect(out['resultCount']).toBe(1);
      expect(out['hinweise'][0]).toContain('BT-Drs. 21/8913');
      expect(out['naechsterSchritt']).toBeUndefined();
    });

    it('fragt die Familie nur, wenn nach einer Antwort gefragt wird', async () => {
      readBundestagRefs.mockResolvedValue({ documents: [doc], notes: [], nichtGefunden: [] });
      await exec(make(), { quelle: 'bundestag', dokumente: ['21/1928'], frage: 'Was regelt das?' });
      expect(retrieveBundestagFamily).not.toHaveBeenCalled();
    });

    it('behauptet nichts, wenn die Ref keine Anfrage ist oder die Familie fehlt', async () => {
      retrieveBundestagFamily.mockRejectedValue(new Error('down'));
      readBundestagRefs.mockResolvedValue({ documents: [doc], notes: [], nichtGefunden: [] });
      const out = (await exec(make(), {
        quelle: 'bundestag',
        dokumente: ['21/1928'],
        frage: 'Wie lautet die Antwort?',
      })) as Record<string, any>;
      expect(readBundestagRefs.mock.calls[0]![0]).toMatchObject({ refs: ['21/1928'] });
      expect(out['naechsterSchritt']).toBeUndefined();
      expect(out['hinweise']).toBeUndefined();
    });
  });

  it('lehnt für de-AT ab, ohne den Dienst zu rufen', async () => {
    const out = (await exec(make('de-AT'), {
      quelle: 'bundestag',
      dokumente: ['21/1'],
      frage: 'Frage?',
    })) as { resultCount: number; error: string };
    expect(readBundestagRefs).not.toHaveBeenCalled();
    expect(out.resultCount).toBe(0);
    expect(out.error).toBeTruthy();
  });

  it('das Schema lehnt ungültige Refs, leere Listen und mehr als 6 Dokumente ab', () => {
    const schema = (
      make() as unknown as { inputSchema: { safeParse: (v: unknown) => { success: boolean } } }
    ).inputSchema;
    const ok = { quelle: 'bundestag', dokumente: ['21/1'], frage: 'Frage?' };
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, dokumente: ['kaputt'] }).success).toBe(false);
    expect(schema.safeParse({ ...ok, dokumente: [] }).success).toBe(false);
    expect(
      schema.safeParse({ ...ok, dokumente: Array.from({ length: 7 }, (_, i) => `21/${i + 1}`) })
        .success
    ).toBe(false);
    expect(schema.safeParse({ ...ok, quelle: 'bundesrat' }).success).toBe(false);
  });
});

describe('makeBundestagTool', () => {
  beforeEach(() => retrieveBundestag.mockReset());

  it('registers results with a raised snippet cap and returns the lean sources shape', async () => {
    const longExcerpt = `Rede zur Klimapolitik. ${'x'.repeat(500)} ENDE`;
    retrieveBundestag.mockResolvedValue({
      results: [
        {
          source: 'bundestag',
          url: 'https://dip.bundestag.de/x',
          title: 'Drucksache 21/50 · Antrag',
          content: longExcerpt,
        },
      ],
      totals: { vorgaenge: 4, drucksachen: 9 },
    });
    const sourceRegistry = createSourceRegistry();
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry,
      }),
      { query: 'Klima' }
    )) as {
      resultCount?: number;
      sources?: string;
      gesamt?: unknown;
      hinweis?: string;
    };
    expect(out.resultCount).toBe(1);
    expect(out.gesamt).toEqual({ vorgaenge: 4, drucksachen: 9 });
    expect(out.hinweis).toBe(
      "Die Liste enthält nur Metadaten. Für Inhalte `parlament_lesen` mit quelle 'bundestag' aufrufen: bei einer Themen- oder Listenfrage alle einschlägigen Refs (bis zu 6) in einem Aufruf, nicht nur das erste Dokument."
    );
    // The 700-char registration cap keeps the full ~530-char excerpt intact
    // (the default 320 would cut it before "ENDE").
    expect(out.sources).toContain('ENDE');
    expect(out.sources).toContain('[1] Drucksache 21/50 · Antrag');
    expect(sourceRegistry.renderAll()).toContain('ENDE');
    expect(sourceRegistry.size).toBe(1);
    // Der Kern bekommt die Anfrage des Modells und das Locale des Turns.
    expect(retrieveBundestag).toHaveBeenCalledWith('Klima', 'de-DE', {}, expect.any(Deadline));
  });

  it('reicht die Filter des Modells an den Kern weiter, aber nicht die Anfrage selbst', async () => {
    retrieveBundestag.mockResolvedValue({ results: [], totals: null });
    await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'Heizung', wahlperiode: [21], drucksachetyp: ['Antrag'], datumVon: '2025-01-01' }
    );
    expect(retrieveBundestag).toHaveBeenCalledWith(
      'Heizung',
      'de-DE',
      {
        wahlperiode: [21],
        drucksachetyp: ['Antrag'],
        datumVon: '2025-01-01',
      },
      expect.any(Deadline)
    );
  });

  it('ergänzt Filter aus dem Wortlaut der Nachricht, wenn das Modell nur das Thema übergibt', async () => {
    retrieveBundestag.mockResolvedValue({ results: [], totals: null });
    await exec(
      makeBundestagTool({
        state: {
          ...baseState,
          intent: 'bundestag',
          lastUserTextNoMentions: 'Welche Anträge der Grünen zum Artenschutz wurden abgelehnt?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'Artenschutz', drucksachetyp: ['Gesetzentwurf'] }
    );
    expect(retrieveBundestag).toHaveBeenCalledWith(
      'Artenschutz',
      'de-DE',
      {
        drucksachetyp: ['Gesetzentwurf'],
        urheber: ['Fraktion BÜNDNIS 90/DIE GRÜNEN'],
        beratungsstand: ['Abgelehnt'],
      },
      expect.any(Deadline)
    );
  });

  it('nimmt einen Aufruf nur mit Filtern an und reicht die Frage als Thema weiter', async () => {
    retrieveBundestag.mockResolvedValue({ results: [], totals: null });
    const out = (await exec(
      makeBundestagTool({
        state: {
          ...baseState,
          intent: 'bundestag',
          lastUserTextNoMentions: 'Was wurde zum Artenschutz beschlossen?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { deskriptor: ['Artenschutz'], beratungsstand: ['Angenommen'] }
    )) as { error?: string };
    expect(out.error).toBe('Keine passenden Bundestags-Daten gefunden.');
    expect(retrieveBundestag).toHaveBeenCalledWith(
      'Was wurde zum Artenschutz beschlossen?',
      'de-DE',
      expect.objectContaining({ deskriptor: ['Artenschutz'], beratungsstand: ['Angenommen'] }),
      expect.any(Deadline)
    );
  });

  it('nimmt einen Aufruf ganz ohne Argumente an, wenn die Nachricht das Thema trägt', async () => {
    retrieveBundestag.mockResolvedValue({ results: [], totals: null });
    await exec(
      makeBundestagTool({
        state: {
          ...baseState,
          intent: 'bundestag',
          lastUserTextNoMentions: 'Welche Anträge zum Artenschutz gab es?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      {}
    );
    expect(retrieveBundestag.mock.calls[0]![0]).toBe('Welche Anträge zum Artenschutz gab es?');
  });

  it('lehnt nur ab, wenn weder Suchbegriff noch Ref noch Filter noch Nachricht da sind', async () => {
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag', lastUserTextNoMentions: '' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { deskriptor: [] }
    )) as { error?: string };
    expect(out.error).toMatch(/fehlt/);
    expect(retrieveBundestag).not.toHaveBeenCalled();
  });

  it('registers the de-AT decline note as a citable source', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [
        {
          source: 'bundestag',
          url: '',
          title: 'Nur für Deutschland verfügbar',
          content: 'Nur für Deutschland.',
        },
      ],
      totals: null,
    });
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'x' }
    )) as { resultCount?: number; sources?: string };
    expect(out.resultCount).toBe(1);
    expect(out.sources).toContain('Nur für Deutschland.');
  });

  it('Ausfall beider Stufen: Fehler mit Ursache, nicht „nichts gefunden"', async () => {
    retrieveBundestag.mockResolvedValue({ results: [], totals: null, ausfall: true });
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'x' }
    )) as { error?: string; naechsterSchritt?: string };
    expect(out.error).toContain('nicht erreichbar');
    expect(out.error).not.toContain('bundestag_reden');
    expect(out.naechsterSchritt).toContain('bundestag_reden');
    expect(out.error).not.toContain('Keine passenden');
  });

  it('leer wegen Filtern: Meldung nennt die Filter und was sich lockern lässt', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [],
      totals: null,
      leerDurchFilter: true,
      filters: { datumVon: '2026-10-22', datumBis: '2026-10-29', drucksachetyp: ['Antrag'] },
    });
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'x' }
    )) as { error?: string; naechsterSchritt?: string };
    expect(out.error).toContain('Keine Treffer mit diesen Filtern');
    expect(out.error).toContain('Typ: Antrag');
    expect(out.error).toContain('Zeitraum: 22.10.2026 bis 29.10.2026');
    expect(out.error).not.toContain('lockern');
    expect(out.naechsterSchritt).toContain('lockern');
  });

  it('leer wegen Filtern: nennt gezählte Lockerungen und die beste als nächsten Aufruf (#5445)', async () => {
    const used = {
      wahlperiode: [21],
      drucksachetyp: ['Kleine Anfrage'],
      urheber: ['Fraktion BÜNDNIS 90/DIE GRÜNEN'],
      deskriptor: ['Radverkehr', 'Radschnellweg'],
    };
    retrieveBundestag.mockResolvedValue({
      results: [],
      totals: null,
      leerDurchFilter: true,
      filters: used,
    });
    suggestBundestagRelaxations.mockResolvedValueOnce([
      {
        aenderung: 'nur Deskriptor „Radverkehr"',
        filters: { ...used, deskriptor: ['Radverkehr'] },
        treffer: 6,
        einheit: 'Vorgänge',
      },
      {
        aenderung: 'nur Deskriptor „Radschnellweg"',
        filters: { ...used, deskriptor: ['Radschnellweg'] },
        treffer: 0,
        einheit: 'Vorgänge',
      },
    ]);
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'Radverkehr' }
    )) as { error?: string; lockerungen?: string[]; naechsterSchritt?: string };
    expect(suggestBundestagRelaxations).toHaveBeenLastCalledWith({
      filters: used,
      signal: expect.any(AbortSignal),
    });
    expect(out.lockerungen).toEqual([
      'nur Deskriptor „Radverkehr": 6 Vorgänge',
      'nur Deskriptor „Radschnellweg": 0 Vorgänge',
    ]);
    expect(out.naechsterSchritt).toContain('6 Vorgänge');
    expect(out.naechsterSchritt).toContain('"deskriptor":["Radverkehr"]');
    expect(out.naechsterSchritt).toContain('"drucksachetyp":["Kleine Anfrage"]');
  });

  it('leer wegen Filtern, auch gelockert nichts: anders fassen statt lockern', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [],
      totals: null,
      leerDurchFilter: true,
      filters: { wahlperiode: [21], urheber: ['Fraktion BÜNDNIS 90/DIE GRÜNEN'] },
    });
    suggestBundestagRelaxations.mockResolvedValueOnce([
      {
        aenderung: 'ohne Urheber',
        filters: { wahlperiode: [21] },
        treffer: 0,
        einheit: 'Drucksachen',
      },
    ]);
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'x' }
    )) as { naechsterSchritt?: string };
    expect(out.naechsterSchritt).toContain('anders fassen');
  });

  it('returns an error shape when the search comes back empty', async () => {
    retrieveBundestag.mockResolvedValue({ results: [], totals: null });
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'x' }
    )) as { resultCount?: number; error?: string };
    expect(out.resultCount).toBe(0);
    expect(out.error).toBeTruthy();
  });
});

describe('Karten-Daten (uiCard)', () => {
  it('bundestag liefert Filter in Worten und die Dokumentliste', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [{ source: 'bundestag', title: 'T', content: 'c' }],
      totals: { vorgaenge: 62, drucksachen: 10 },
      filters: { wahlperiode: [21], drucksachetyp: ['Antrag'], datumVon: '2025-01-01' },
      documents: [
        {
          ref: '21/1928',
          drucksachetyp: 'Antrag',
          datum: '2025-10-01',
          titel: 'Titel',
          urheber: [],
          pdfUrl: null,
        },
      ],
    });
    const out = (await exec(
      makeBundestagTool({
        state: { ...baseState, intent: 'bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'Heizung' }
    )) as { uiCard: { filter: string[]; dokumente: { ref: string }[] } };
    expect(out.uiCard.filter).toEqual([
      'Wahlperiode: 21',
      'Typ: Antrag',
      'Zeitraum: ab 01.01.2025',
    ]);
    expect(out.uiCard.dokumente[0]?.ref).toBe('BT-Drs. 21/1928');
  });

  it('parlament_lesen liefert gelesen und nichtGelesen', async () => {
    readBundestagRefs.mockResolvedValue({
      documents: [
        {
          ref: '21/1928',
          titel: 'T',
          drucksachetyp: 'Antrag',
          datum: '2025-10-01',
          urheber: [],
          dokumentnummer: '21/1928',
          pdfUrl: null,
          points: [{ aussage: 'a', zitat: 'z', method: 'exact' }],
          skipped: null,
        },
        {
          ref: '21/2',
          titel: 'U',
          drucksachetyp: 'Antrag',
          datum: '2025-10-01',
          urheber: [],
          dokumentnummer: '21/2',
          pdfUrl: null,
          points: [],
          skipped: 'missing',
        },
      ],
      notes: [],
      nichtGefunden: [],
    });
    const out = (await exec(
      makeParlamentLesenTool({
        state: { ...baseState, userLocale: 'de-DE' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { quelle: 'bundestag', dokumente: ['21/1928', '21/2'], frage: 'Frage?' }
    )) as { uiCard: { gelesen: { aussagen: number }[]; nichtGelesen: { grund: string }[] } };
    expect(out.uiCard.gelesen[0]?.aussagen).toBe(1);
    expect(out.uiCard.nichtGelesen[0]?.grund).toBe('kein Volltext verfügbar');
  });
});

describe('bundestag: eine Frist für den ganzen Aufruf (#5570)', () => {
  const state = { ...baseState, intent: 'bundestag' } as ChatGraphState;
  const aufAbbruch = (o: unknown) =>
    new Promise<never>((_resolve, reject) => {
      (o as { signal: AbortSignal }).signal.addEventListener('abort', () =>
        reject(new Error('aborted'))
      );
    });
  beforeEach(() => {
    retrieveBundestag.mockReset();
    countBundestagDocs.mockReset();
    suggestBundestagRelaxations.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('die Frist liegt um den Antwortrand unter der Werkzeugfrist', () => {
    expect(bundestagDeadlineMs()).toBe(TOOL_TIMEOUT_OVERRIDES_MS['bundestag']! - ANSWER_MARGIN_MS);
  });

  it('zaehlen mit hängendem DIP: die bekannte „nicht erreichbar“-Antwort vor der Werkzeugfrist', async () => {
    countBundestagDocs.mockImplementation(aufAbbruch);
    const pending = exec(makeBundestagTool({ state, sourceRegistry: createSourceRegistry() }), {
      modus: 'zaehlen',
      wahlperiode: [21],
    });
    await vi.advanceTimersByTimeAsync(bundestagDeadlineMs() + 1);
    const out = (await pending) as { error?: string };
    expect(out.error).toMatch(/Zählung beim Bundestag .* nicht erreichbar/);
  });

  it('leerDurchFilter mit hängenden Lockerungszählungen: die bekannte Form ohne Lockerungen', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [],
      totals: null,
      leerDurchFilter: true,
      filters: { wahlperiode: [21] },
    });
    suggestBundestagRelaxations.mockImplementation(aufAbbruch);
    const pending = exec(makeBundestagTool({ state, sourceRegistry: createSourceRegistry() }), {
      query: 'Klima',
    });
    await vi.advanceTimersByTimeAsync(bundestagDeadlineMs() + 1);
    const out = (await pending) as { error?: string; lockerungen?: unknown };
    expect(out.error).toMatch(/Keine Treffer mit diesen Filtern/);
    expect(out.lockerungen).toBeUndefined();
    // Dieselbe Frist hing an der Suche und an der Zählung.
    const deadline = retrieveBundestag.mock.calls[0]![3] as { signal: AbortSignal };
    expect(deadline.signal.aborted).toBe(true);
  });
});

describe('bundestag: modus zaehlen, ref', () => {
  const state = { ...baseState, intent: 'bundestag' } as ChatGraphState;
  beforeEach(() => {
    retrieveBundestag.mockReset();
    retrieveBundestagFamily.mockReset();
    countBundestagDocs.mockReset();
  });
  const schemaOf = (t: unknown) =>
    (t as { inputSchema: { safeParse: (v: unknown) => { success: boolean } } }).inputSchema;

  it('das Schema nimmt die neuen Felder an, die alten Aufrufe bleiben gültig', () => {
    const schema = schemaOf(makeBundestagTool({ state, sourceRegistry: createSourceRegistry() }));
    expect(schema.safeParse({ query: 'Klima' }).success).toBe(true);
    expect(schema.safeParse({ query: 'x', modus: 'zaehlen', gruppieren: 'monat' }).success).toBe(
      true
    );
    expect(schema.safeParse({ ref: '21/3546' }).success).toBe(true);
    expect(schema.safeParse({ query: 'x', modus: 'summe' }).success).toBe(false);
    expect(schema.safeParse({ query: 'x', gruppieren: 'land' }).success).toBe(false);
  });

  it('zaehlen: Filter aus Argumenten und Wortlaut, Zahlen als Quelle und Karte, keine Suche', async () => {
    countBundestagDocs.mockResolvedValue({
      einheit: 'Drucksachen',
      gesamt: 40,
      gruppen: [{ label: 'Fraktion der SPD', n: 10 }],
      gruppiertNach: 'fraktion',
      filters: { wahlperiode: [21], drucksachetyp: ['Kleine Anfrage'] },
      notes: ['Hinweis A'],
      aufrufe: 8,
    });
    const sourceRegistry = createSourceRegistry();
    const out = (await exec(
      makeBundestagTool({
        state: {
          ...state,
          lastUserTextNoMentions: 'Wie viele Kleine Anfragen gab es je Fraktion?',
        } as ChatGraphState,
        sourceRegistry,
      }),
      { modus: 'zaehlen', gruppieren: 'fraktion', wahlperiode: [21] }
    )) as Record<string, any>;
    expect(retrieveBundestag).not.toHaveBeenCalled();
    expect(countBundestagDocs).toHaveBeenCalledWith({
      filters: { drucksachetyp: ['Kleine Anfrage'], wahlperiode: [21] },
      gruppieren: 'fraktion',
      signal: expect.any(AbortSignal),
    });
    expect(out['gesamt']).toBe(40);
    expect(out['einheit']).toBe('Drucksachen');
    expect(out['sources']).toContain('| Fraktion der SPD | 10 |');
    expect(out['uiCard'].modus).toBe('zaehlen');
    expect(out['uiCard'].zaehlung.gruppen).toEqual([{ label: 'Fraktion der SPD', n: 10 }]);
  });

  it('zaehlen: ein Titel, der ein Drucksachetyp ist, zählt als Typ; leere Listen überstimmen nichts', async () => {
    countBundestagDocs.mockResolvedValue({
      einheit: 'Drucksachen',
      gesamt: 524,
      gruppen: [],
      gruppiertNach: 'monat',
      filters: {},
      notes: [],
      aufrufe: 1,
    });
    await exec(
      makeBundestagTool({
        state: {
          ...state,
          lastUserTextNoMentions: 'Wie viele Kleine Anfragen hat die grüne Fraktion gestellt?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      {
        modus: 'zaehlen',
        gruppieren: 'monat',
        urheber: ['Fraktion BÜNDNIS 90/DIE GRÜNEN'],
        deskriptor: [],
        titel: 'Kleine Anfrage',
      }
    );
    const filters = (
      countBundestagDocs.mock.calls.at(-1)?.[0] as { filters: Record<string, unknown> }
    ).filters;
    expect(filters['titel']).toBeUndefined();
    expect(filters['deskriptor']).toBeUndefined();
    expect(filters['drucksachetyp']).toEqual(['Kleine Anfrage']);
  });

  it('Landtag-Frage: der Geltungsbereich geht als `fuerSchreiber` mit, nicht als Planer-`hinweis`', async () => {
    countBundestagDocs.mockResolvedValue({
      einheit: 'Drucksachen',
      gesamt: 1,
      filters: {},
      notes: [],
      aufrufe: 1,
    });
    const run = (text: string) =>
      exec(
        makeBundestagTool({
          state: { ...state, lastUserTextNoMentions: text } as ChatGraphState,
          sourceRegistry: createSourceRegistry(),
        }),
        { modus: 'zaehlen' }
      ) as Promise<Record<string, unknown>>;
    const landtag = await run('Was hat der Landtag in Bayern zu Windkraft beschlossen?');
    expect(landtag['fuerSchreiber']).toMatch(/nur den Bundestag/);
    expect(String(landtag['hinweis'] ?? '')).not.toMatch(/Landesparlament/);
    const bund = await run('Wie viele Anträge zu Windkraft gab es?');
    expect(bund['fuerSchreiber']).toBeUndefined();
  });

  it('zaehlen meldet einen DIP-Ausfall als Fehler', async () => {
    countBundestagDocs.mockRejectedValue(new Error('down'));
    const out = (await exec(makeBundestagTool({ state, sourceRegistry: createSourceRegistry() }), {
      modus: 'zaehlen',
    })) as { error: string; resultCount: number };
    expect(out.resultCount).toBe(0);
    expect(out.error).toMatch(/nicht erreichbar/);
  });

  it('ref: Familie statt Suche, Wortlautfilter gelten nicht, Karte zeigt die Ref', async () => {
    retrieveBundestagFamily.mockResolvedValue({
      results: [
        { source: 'bundestag', title: 'Drucksache 21/3546 · Kleine Anfrage', content: 'a' },
        { source: 'bundestag', title: 'Drucksache 21/4000 · Antwort', content: 'b' },
      ],
      totals: { vorgaenge: 1, drucksachen: 2 },
      documents: [
        {
          ref: '21/4000',
          drucksachetyp: 'Antwort',
          datum: '2026-01-01',
          titel: 'T',
          urheber: [],
          pdfUrl: null,
        },
      ],
      verfahren: [{ titel: 'V', zeilen: ['z'] }],
      notes: [],
    });
    const out = (await exec(
      makeBundestagTool({
        state: {
          ...state,
          lastUserTextNoMentions: 'Gibt es eine Antwort der Grünen?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { ref: '21/3546' }
    )) as Record<string, any>;
    expect(retrieveBundestagFamily).toHaveBeenCalledWith(
      '21/3546',
      'de-DE',
      expect.any(AbortSignal)
    );
    expect(retrieveBundestag).not.toHaveBeenCalled();
    expect(out['resultCount']).toBe(2);
    expect(out['sources']).toContain('Antwort');
    expect(out['uiCard'].ref).toBe('BT-Drs. 21/3546');
    expect(out['uiCard'].dokumente[0].ref).toBe('BT-Drs. 21/4000');
  });

  it('Berliner Abgeordnetenhaus: der Hinweis schickt zu `landtag` statt „nicht durchsucht"', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [{ source: 'bundestag', title: 'Drucksache 21/50', content: 'x' }],
    });
    const out = (await exec(
      makeBundestagTool({
        state: {
          ...state,
          lastUserTextNoMentions: 'Was hat das Abgeordnetenhaus Berlin zu Radwegen beschlossen?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'Radwege' }
    )) as { hinweis: string; landtagHinweis?: string; fuerSchreiber?: string };
    expect(out.landtagHinweis).toMatch(/`landtag` mit parlament 'berlin'/);
    // Der Planer behält seinen Bundestag-Hinweis; der Schreiber bekommt kein „nicht durchsucht".
    expect(out.hinweis).toBeTruthy();
    expect(out.fuerSchreiber).toBeUndefined();
  });

  it('Landtag NRW: derselbe Verweis, mit parlament nrw (live 04.11.2026 sagte er „nicht durchsucht")', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [{ source: 'bundestag', title: 'Drucksache 21/50', content: 'x' }],
    });
    const out = (await exec(
      makeBundestagTool({
        state: {
          ...state,
          lastUserTextNoMentions:
            'Welche Anträge haben die Grünen im Landtag NRW zur Windkraft gestellt?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'Windkraft' }
    )) as { landtagHinweis?: string; fuerSchreiber?: string };
    expect(out.landtagHinweis).toMatch(/`landtag` mit parlament 'nrw'/);
    expect(out.fuerSchreiber).toBeUndefined();
  });

  it('ref einer Anfrage ohne Antwort-Drucksache: hinweise sagt „liegt noch nicht vor“', async () => {
    retrieveBundestagFamily.mockResolvedValue({
      results: [
        { source: 'bundestag', title: 'Drucksache 21/8725 · Kleine Anfrage', content: 'a' },
      ],
      totals: { vorgaenge: 1, drucksachen: 1 },
      documents: [
        {
          ref: '21/8725',
          drucksachetyp: 'Kleine Anfrage',
          datum: '2026-10-20',
          titel: 'T',
          urheber: [],
          pdfUrl: null,
        },
      ],
      notes: [],
    });
    const out = (await exec(makeBundestagTool({ state, sourceRegistry: createSourceRegistry() }), {
      ref: '21/8725',
    })) as Record<string, any>;
    expect(out['hinweise']).toEqual([
      'Die Antwort der Bundesregierung auf BT-Drs. 21/8725 liegt noch nicht vor (Kleine Anfrage vom 20.10.2026; die Frist beträgt in der Regel 14 Tage).',
    ]);
  });

  it('Landtag in der Frage: der Hinweis verlangt zuerst den Geltungsbereich, der Aufruf läuft weiter', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [{ source: 'bundestag', title: 'Drucksache 21/50', content: 'x' }],
    });
    const out = (await exec(
      makeBundestagTool({
        state: {
          ...state,
          lastUserTextNoMentions: 'Was hat der Landtag in Bayern zu Windkraft beschlossen?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'Windkraft' }
    )) as { hinweis: string; fuerSchreiber?: string; resultCount: number };
    expect(retrieveBundestag).toHaveBeenCalled();
    expect(out.resultCount).toBe(1);
    expect(out.fuerSchreiber).toMatch(/nur den Bundestag/);
    expect(out.fuerSchreiber).toMatch(/Landesparlament|Landtag/);
    const ohne = (await exec(
      makeBundestagTool({
        state: { ...state, lastUserTextNoMentions: 'Windkraft im Bundestag' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'Windkraft' }
    )) as { hinweis: string; fuerSchreiber?: string };
    expect(ohne.fuerSchreiber).toBeUndefined();
  });

  it('ab dem 5. Aufruf im Zug fragt das Werkzeug DIP nicht mehr, ein neuer Zug zählt neu', async () => {
    retrieveBundestag.mockResolvedValue({
      results: [{ source: 'bundestag', title: 'Drucksache 21/50', content: 'x' }],
    });
    countBundestagDocs.mockResolvedValue({
      einheit: 'Drucksachen',
      gesamt: 1,
      gruppen: null,
      gruppiertNach: null,
      filters: {},
      notes: [],
      aufrufe: 1,
    });
    const make = () => makeBundestagTool({ state, sourceRegistry: createSourceRegistry() });
    const tool = make();
    for (let i = 0; i < 4; i++) {
      const ok = (await exec(tool, { query: `Klima ${i}` })) as { resultCount: number };
      expect(ok.resultCount).toBe(1);
    }
    const capped = (await exec(tool, { modus: 'zaehlen', query: 'Klima' })) as {
      resultCount: number;
      sources: string;
      hinweis: string;
    };
    expect(capped.resultCount).toBe(0);
    expect(capped.sources).toBe('');
    expect(capped.hinweis).toMatch(/4 Bundestag-Suchen/);
    expect(retrieveBundestag).toHaveBeenCalledTimes(4);
    expect(countBundestagDocs).not.toHaveBeenCalled();
    const refCall = (await exec(tool, { ref: '21/3546' })) as { resultCount: number };
    expect(refCall.resultCount).toBe(0);
    expect(retrieveBundestagFamily).not.toHaveBeenCalled();
    // Neuer Zug = neues Werkzeug = frischer Zähler.
    const fresh = (await exec(make(), { query: 'Klima' })) as { resultCount: number };
    expect(fresh.resultCount).toBe(1);
  });

  const zaehlResult = {
    einheit: 'Vorgänge',
    gesamt: 2,
    gruppen: null,
    gruppiertNach: null,
    filters: {},
    notes: ['Hinweis A'],
    aufrufe: 1,
  };

  it('zaehlen nur mit query: das Thema wird Titel-Filter, mit Hinweis auf Lücken (#5557)', async () => {
    countBundestagDocs.mockResolvedValue(zaehlResult);
    const out = (await exec(makeBundestagTool({ state, sourceRegistry: createSourceRegistry() }), {
      modus: 'zaehlen',
      query: 'Klimaschutz',
      wahlperiode: [21],
    })) as { hinweise: string[] };
    const arg = countBundestagDocs.mock.calls.at(-1)?.[0] as { filters: Record<string, unknown> };
    expect(arg.filters['titel']).toBe('Klimaschutz');
    expect(out.hinweise).toContain('Hinweis A');
    expect(out.hinweise.join(' ')).toMatch(/ganze Wörter/);
    expect(out.hinweise.join(' ')).toMatch(/Untergrenze/);
    expect(out.hinweise.join(' ')).toMatch(/deskriptor/);
  });

  it('zaehlen: mit deskriptor oder titel bleibt die query außen vor', async () => {
    countBundestagDocs.mockResolvedValue(zaehlResult);
    const tool = makeBundestagTool({ state, sourceRegistry: createSourceRegistry() });
    await exec(tool, { modus: 'zaehlen', query: 'Klima', deskriptor: ['Klimaschutz'] });
    let f = (countBundestagDocs.mock.calls.at(-1)?.[0] as { filters: Record<string, unknown> })
      .filters;
    expect(f['titel']).toBeUndefined();
    await exec(tool, { modus: 'zaehlen', query: 'Klima', titel: 'Klimaschutzgesetz' });
    f = (countBundestagDocs.mock.calls.at(-1)?.[0] as { filters: Record<string, unknown> }).filters;
    expect(f['titel']).toBe('Klimaschutzgesetz');
  });

  describe('Antwort mit Fraktion und Wortlautfilter (#5558)', () => {
    const wordingState = {
      ...state,
      lastUserTextNoMentions:
        'was hat die bundesregierung auf die anfrage von der AfD zu den Grünen-nahen NGOs geantwortet?',
    } as ChatGraphState;
    const hit = { results: [{ source: 'bundestag', title: 'Drucksache 21/1', content: 'x' }] };

    it('Fraktion neben Typ Antwort fällt weg, mit Hinweis', async () => {
      retrieveBundestag.mockResolvedValue(hit);
      const out = (await exec(
        makeBundestagTool({ state: wordingState, sourceRegistry: createSourceRegistry() }),
        { query: 'AfD Grüne NGOs', drucksachetyp: ['Antwort'] }
      )) as { hinweise: string[] };
      const filters = retrieveBundestag.mock.calls.at(-1)?.[2] as Record<string, unknown>;
      expect(filters['drucksachetyp']).toEqual(['Antwort']);
      expect(filters['urheber']).toBeUndefined();
      expect(out.hinweise.join(' ')).toMatch(/Antwort/);
      expect(out.hinweise.join(' ')).toMatch(/Fraktion/);
    });

    it('auch eine vom Modell gesetzte Fraktion neben Antwort fällt weg; Bundesregierung bleibt', async () => {
      retrieveBundestag.mockResolvedValue(hit);
      await exec(makeBundestagTool({ state, sourceRegistry: createSourceRegistry() }), {
        query: 'NGO',
        drucksachetyp: ['Antwort'],
        urheber: ['Fraktion der AfD', 'Bundesregierung'],
      });
      const filters = retrieveBundestag.mock.calls.at(-1)?.[2] as Record<string, unknown>;
      expect(filters['urheber']).toEqual(['Bundesregierung']);
    });

    it('Wortlautfilter gelten nur im ersten Aufruf des Zuges, danach lässt sich alles abwählen', async () => {
      retrieveBundestag.mockResolvedValue(hit);
      const tool = makeBundestagTool({
        state: {
          ...state,
          lastUserTextNoMentions: 'Welche Anträge der Grünen zum Artenschutz wurden abgelehnt?',
        } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      });
      await exec(tool, { query: 'Artenschutz' });
      expect(retrieveBundestag.mock.calls.at(-1)?.[2]).toMatchObject({
        urheber: ['Fraktion BÜNDNIS 90/DIE GRÜNEN'],
      });
      await exec(tool, { query: 'Artenschutz' });
      expect(retrieveBundestag.mock.calls.at(-1)?.[2]).toEqual({});
    });
  });

  it('ohne query und ref sowie bei PlPr-Ref gibt es einen Fehler', async () => {
    const tool = makeBundestagTool({ state, sourceRegistry: createSourceRegistry() });
    expect(((await exec(tool, {})) as { error: string }).error).toMatch(/fehlt/);
    const plpr = (await exec(tool, { ref: 'PlPr 21/80 S. 1-2' })) as { error: string };
    expect(plpr.error).toMatch(/nur für Drucksachen/);
    expect(retrieveBundestagFamily).not.toHaveBeenCalled();
  });
});

describe('parlament_lesen: quelle Landtag', () => {
  beforeEach(() => {
    readLandtagRefs.mockReset();
    readBundestagRefs.mockReset();
  });
  const make = () =>
    makeParlamentLesenTool({
      state: baseState,
      sourceRegistry: createSourceRegistry(),
    });
  const doc = {
    ref: 'BE 19/S27288',
    dokumentnummer: '19/S27288',
    drucksachetyp: 'Schriftliche Anfrage',
    titel: 'DiVerso',
    datum: '2026-10-12',
    urheber: ['Freier-Winterwerb, Alexander (SPD)'],
    pdfUrl: 'https://pardok.parlament-berlin.de/starweb/adis/citat/VT/19/SchrAnfr/S19-27288.pdf',
    textSource: 'pdf',
    relevant: true,
    points: [{ aussage: 'Keine Zusage.', zitat: 'keine verlässlichen Aussagen', method: 'exact' }],
    droppedPoints: 0,
    windowsRead: 1,
    windowsTotal: 1,
    skipped: null,
    fokusGefunden: null,
  };

  it('liest mit dem Landtags-Dienst, titelt mit Landtags-Nummer und nennt die Lizenz-Quelle', async () => {
    readLandtagRefs.mockResolvedValue({ documents: [doc], notes: [], nichtGefunden: [] });
    const out = (await exec(make(), {
      quelle: 'berlin',
      dokumente: ['BE 19/S27288'],
      frage: 'Wird DiVerso weiterfinanziert?',
    })) as {
      sources: string;
      quelle: string;
      uiCard: { quelle: string; gelesen: { ref: string }[] };
    };
    expect(readBundestagRefs).not.toHaveBeenCalled();
    expect(readLandtagRefs).toHaveBeenCalledWith({
      parlament: 'berlin',
      question: 'Wird DiVerso weiterfinanziert?',
      refs: ['BE 19/S27288'],
      auftrag: 'frage',
      budget: CHAT_BUDGET,
    });
    expect(out.sources).toContain('BE Schriftliche Anfrage 19/27288 · 12.10.2026');
    expect(out.quelle).toBe('Quelle: Abgeordnetenhaus Berlin, PARDOK, DL-DE BY 2.0');
    expect(out.uiCard.quelle).toBe(out.quelle);
    expect(out.uiCard.gelesen[0]!.ref).toBe('BE 19/S27288');
  });

  it('weist Refs ab, die nicht zur Quelle passen (in beide Richtungen)', async () => {
    const a = (await exec(make(), {
      quelle: 'berlin',
      dokumente: ['21/1928'],
      frage: 'Was regelt das?',
    })) as { error: string };
    expect(a.error).toMatch(/gehören nicht zur quelle 'berlin'.*"BE "/);
    const b = (await exec(make(), {
      quelle: 'bundestag',
      dokumente: ['BE 19/3519'],
      frage: 'Was regelt das?',
    })) as { error: string };
    expect(b.error).toMatch(/gehören nicht zur quelle 'bundestag'/);
    expect(readLandtagRefs).not.toHaveBeenCalled();
    expect(readBundestagRefs).not.toHaveBeenCalled();
  });
});

describe('parlament_lesen: quelle Nationalrat', () => {
  beforeEach(() => {
    readLandtagRefs.mockReset();
    readBundestagRefs.mockReset();
  });
  const make = (userLocale: string) =>
    makeParlamentLesenTool({
      state: { ...baseState, userLocale } as unknown as ChatGraphState,
      sourceRegistry: createSourceRegistry(),
    });

  it('liest für Österreich den Nationalrat und kennt den Bundestag dort nicht', async () => {
    readLandtagRefs.mockResolvedValue({ documents: [], notes: [], nichtGefunden: [] });
    await exec(make('de-AT'), {
      quelle: 'nationalrat',
      dokumente: ['NR 28/I26'],
      frage: 'Was regelt das?',
    });
    expect(readLandtagRefs).toHaveBeenCalledWith(
      expect.objectContaining({ parlament: 'nationalrat', refs: ['NR 28/I26'] })
    );
    const bt = (await exec(make('de-AT'), {
      quelle: 'bundestag',
      dokumente: ['21/1928'],
      frage: 'Was regelt das?',
    })) as { error: string };
    expect(bt.error).toMatch(/nicht zur Verfügung/);
    expect(readBundestagRefs).not.toHaveBeenCalled();
  });

  it('lässt Deutschland den Nationalrat nicht lesen', async () => {
    const out = (await exec(make('de-DE'), {
      quelle: 'nationalrat',
      dokumente: ['NR 28/I26'],
      frage: 'Was regelt das?',
    })) as { error: string };
    expect(out.error).toMatch(/nicht zur Verfügung/);
    expect(readLandtagRefs).not.toHaveBeenCalled();
  });
});

describe('parlament_lesen: fokus', () => {
  beforeEach(() => readBundestagRefs.mockReset());
  const doc = {
    ref: '21/1928',
    dokumentnummer: '21/1928',
    drucksachetyp: 'Gesetzentwurf',
    titel: 'T',
    datum: '2025-10-01',
    urheber: [],
    pdfUrl: null,
    textSource: 'dip',
    relevant: true,
    points: [{ aussage: 'a', zitat: 'z z z z', method: 'exact' }],
    droppedPoints: 0,
    windowsRead: 1,
    windowsTotal: 1,
    skipped: null,
    fokusGefunden: true,
  };
  const make = () =>
    makeParlamentLesenTool({
      state: { ...baseState, userLocale: 'de-DE' } as ChatGraphState,
      sourceRegistry: createSourceRegistry(),
    });

  it('reicht den Fokus durch, zeigt ihn auf der Karte und meldet einen fehlenden Anker', async () => {
    readBundestagRefs.mockResolvedValue({
      documents: [doc, { ...doc, ref: '21/2', fokusGefunden: false }],
      notes: [],
      nichtGefunden: [],
    });
    const out = (await exec(make(), {
      quelle: 'bundestag',
      dokumente: ['21/1928', '21/2'],
      frage: 'Was regelt Artikel 3?',
      fokus: 'Artikel 3',
    })) as { hinweise: string[]; uiCard: { fokus: string } };
    expect(readBundestagRefs.mock.calls[0]![0]).toMatchObject({ fokus: 'Artikel 3' });
    expect(out.uiCard.fokus).toBe('Artikel 3');
    expect(out.hinweise).toEqual([
      expect.stringContaining('„Artikel 3“ wurde in BT-Drs. 21/2 nicht gefunden'),
    ]);
  });

  it('ohne Fokus: kein fokus-Argument an den Dienst, kein Kartenfeld', async () => {
    readBundestagRefs.mockResolvedValue({
      documents: [{ ...doc, fokusGefunden: null }],
      notes: [],
      nichtGefunden: [],
    });
    const out = (await exec(make(), {
      quelle: 'bundestag',
      dokumente: ['21/1928'],
      frage: 'Frage?',
    })) as { uiCard: Record<string, unknown>; hinweise?: unknown };
    expect(readBundestagRefs.mock.calls[0]![0]).not.toHaveProperty('fokus');
    expect(out.uiCard).not.toHaveProperty('fokus');
    expect(out.hinweise).toBeUndefined();
  });
});

describe('bundestag_reden: wortlaut', () => {
  // Block statt Ausdruck, siehe makeBundestagRedenTool oben.
  beforeEach(() => {
    searchBundestagReden.mockReset();
  });
  const rede = {
    speaker: 'A',
    party: 'GRÜNE',
    date: '2025-05-23',
    excerpt: 'Zeitenwende!',
    protokollNummer: '21/8',
    wahlperiode: 21,
    herausgeber: 'BT',
    topTitle: null,
    score: 1,
  };
  const make = () =>
    makeBundestagRedenTool({ state: baseState, sourceRegistry: createSourceRegistry() });

  it('reicht wortlaut durch, kennzeichnet Ergebnis und Karte', async () => {
    searchBundestagReden.mockResolvedValue({ speeches: [rede], wpFallback: false });
    const out = (await exec(make(), { thema: 'Zeitenwende', wortlaut: true })) as Record<
      string,
      any
    >;
    expect(searchBundestagReden).toHaveBeenCalledWith({ thema: 'Zeitenwende', wortlaut: true });
    expect(out['wortlaut']).toMatch(/wörtlichen Formulierung/);
    expect(out['uiCard'].wortlaut).toBe(true);
  });

  it('ohne wortlaut bleibt der Aufruf wie bisher', async () => {
    searchBundestagReden.mockResolvedValue({ speeches: [rede], wpFallback: false });
    const out = (await exec(make(), { thema: 'Zeitenwende' })) as Record<string, any>;
    expect(searchBundestagReden).toHaveBeenCalledWith({ thema: 'Zeitenwende' });
    expect(out['wortlaut']).toBeUndefined();
    expect(out['uiCard']).not.toHaveProperty('wortlaut');
  });

  it('keine Phrase gefunden: der Fehler sagt, dass die Suche nicht erschöpfend ist', async () => {
    searchBundestagReden.mockResolvedValue({ speeches: [], wpFallback: false });
    const out = (await exec(make(), { thema: 'xyz abc', wortlaut: true })) as { error: string };
    expect(out.error).toContain('nicht erschöpfend');
  });

  // Vorfall 30.10.2026: „ich will die rede wörtlich 1:1" → wortlaut: true mit
  // thema „Katrin Uhlig". Der eigene Name steht in keinem Redetext, also 0 Treffer.
  it('der Name der Rednerin als Phrase schaltet die Wortlautsuche ab', async () => {
    searchBundestagReden.mockResolvedValue({ speeches: [rede], wpFallback: false });
    const out = (await exec(make(), {
      thema: 'Katrin Uhlig',
      redner: 'Katrin Uhlig',
      wortlaut: true,
    })) as Record<string, any>;
    expect(searchBundestagReden.mock.calls[0]![0]).not.toHaveProperty('wortlaut');
    expect(out['wortlaut']).toBeUndefined();
    expect(out['uiCard']).not.toHaveProperty('wortlaut');
  });

  it('keine Phrase gefunden: der nächste Schritt führt zum Wortlaut einer bestimmten Rede', async () => {
    searchBundestagReden.mockResolvedValue({ speeches: [], wpFallback: false });
    const out = (await exec(make(), { thema: 'Energiewende ausbremsen', wortlaut: true })) as {
      error: string;
      naechsterSchritt: string;
    };
    expect(out.naechsterSchritt).toMatch(/ohne wortlaut/);
    expect(out.naechsterSchritt).toMatch(/limit 1/);
  });

  it('keine Reden: Grund und nächster Schritt statt nacktem Fehler', async () => {
    searchBundestagReden.mockResolvedValue({ speeches: [], wpFallback: false });
    const out = (await exec(make(), { thema: 'Wärmeplanung', redner: 'A' })) as {
      naechsterSchritt: string;
    };
    expect(out.naechsterSchritt).toMatch(/Filter/);
  });

  it('Ausfall der Redensuche ist kein „keine Reden"', async () => {
    searchBundestagReden.mockImplementation(async () => {
      throw new Error('down');
    });
    const out = (await exec(make(), { thema: 'Wärmeplanung' })) as {
      naechsterSchritt: string;
    };
    expect(out.naechsterSchritt).toMatch(/kein „keine/);
  });
});

describe('makeAbgeordnetenwatchTool', () => {
  beforeEach(() => retrieveAbgeordnetenwatch.mockReset());

  it('registers results and returns the lean sources shape', async () => {
    retrieveAbgeordnetenwatch.mockResolvedValue([
      {
        source: 'abgeordnetenwatch',
        url: 'https://aw.de/p',
        title: 'Profil',
        content: 'Stimmte dafür.',
      },
    ]);
    const sourceRegistry = createSourceRegistry();
    const out = (await exec(
      makeAbgeordnetenwatchTool({
        state: { ...baseState, intent: 'abgeordnetenwatch' } as ChatGraphState,
        sourceRegistry,
      }),
      { query: 'Habeck' }
    )) as { resultCount: number; sources: string };
    expect(out.resultCount).toBe(1);
    expect(out.sources).toContain('[1]');
    expect(sourceRegistry.size).toBe(1);
    expect(retrieveAbgeordnetenwatch).toHaveBeenCalledWith('Habeck', 'de-DE', {});
  });

  it('reicht Person und Thema getrennt an den Dienst', async () => {
    retrieveAbgeordnetenwatch.mockResolvedValue([
      { source: 'abgeordnetenwatch', title: 'x', content: 'y' },
    ]);
    await exec(
      makeAbgeordnetenwatchTool({
        state: { ...baseState, intent: 'abgeordnetenwatch' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      {
        query: 'Katrin Uhlig Gebäudeenergiegesetz',
        person: 'Katrin Uhlig',
        thema: 'Gebäudeenergiegesetz',
      }
    );
    expect(retrieveAbgeordnetenwatch).toHaveBeenCalledWith(
      'Katrin Uhlig Gebäudeenergiegesetz',
      'de-DE',
      {
        person: 'Katrin Uhlig',
        thema: 'Gebäudeenergiegesetz',
      }
    );
  });

  it('returns an error result when there are no results', async () => {
    retrieveAbgeordnetenwatch.mockResolvedValue([]);
    const out = (await exec(
      makeAbgeordnetenwatchTool({
        state: { ...baseState, intent: 'abgeordnetenwatch' } as ChatGraphState,
        sourceRegistry: createSourceRegistry(),
      }),
      { query: 'niemand' }
    )) as { error?: string; resultCount: number };
    expect(out.error).toBeTruthy();
    expect(out.resultCount).toBe(0);
  });
});

describe('makeImageTool', () => {
  beforeEach(() => imageNode.mockReset());

  it('injects the prompt, emits image events, returns lean confirmation, and merges the image onto state', async () => {
    const image = {
      base64: 'data:image/jpeg;base64,AAA',
      url: '/uploads/flux/results/x.jpg',
      filename: 'x.jpg',
      prompt: 'Windrad im Sonnenlicht',
      style: 'illustration',
      generationTimeMs: 900,
    };
    imageNode.mockResolvedValue({ generatedImage: image });
    const events: SseEvent[] = [];
    const state = {
      ...baseState,
      intent: 'image',
      messages: [{ role: 'user', content: 'egal' }],
    } as unknown as ChatGraphState;
    const out = (await exec(makeImageTool({ sse: fakeSse(events), state }), {
      prompt: 'Windrad im Sonnenlicht',
    })) as { ok?: boolean; prompt?: string };
    expect(out.ok).toBe(true);
    expect(out.prompt).toBe('Windrad im Sonnenlicht');
    expect(events.map((e) => e.type)).toEqual(['image_start', 'image_complete']);
    // Full image (incl. base64) rides the image_complete event for the live card.
    expect((events[1].payload as { image: { base64: string } }).image.base64).toBe(image.base64);
    // Merged onto shared state so the router can persist it.
    expect((state as unknown as { generatedImage: unknown }).generatedImage).toBe(image);
    // The model's prompt was injected as the trailing user message imageNode reads.
    const passedState = imageNode.mock.calls[0][0] as { messages: { content: string }[] };
    expect(passedState.messages.at(-1)?.content).toBe('Windrad im Sonnenlicht');
  });

  it('is idempotent per turn: a second call does not regenerate (protects the image quota)', async () => {
    const image = {
      base64: 'x',
      url: '/u.jpg',
      filename: 'u.jpg',
      prompt: 'p',
      style: 'realistic',
      generationTimeMs: 1,
    };
    imageNode.mockResolvedValue({ generatedImage: image });
    const events: SseEvent[] = [];
    const state = {
      ...baseState,
      intent: 'image',
      messages: [{ role: 'user', content: 'x' }],
    } as unknown as ChatGraphState;
    const tool = makeImageTool({ sse: fakeSse(events), state });
    await exec(tool, { prompt: 'Windrad' });
    const second = (await exec(tool, { prompt: 'Windrad nochmal' })) as { ok?: boolean };
    expect(second.ok).toBe(true);
    expect(imageNode).toHaveBeenCalledTimes(1); // ← not 2: no second FLUX call / quota burn
    // Only the first call emits image events.
    expect(events.filter((e) => e.type === 'image_start')).toHaveLength(1);
  });

  it('returns an error result (and clears state image) when generation fails', async () => {
    imageNode.mockResolvedValue({ generatedImage: null, error: 'Tageslimit erreicht.' });
    const events: SseEvent[] = [];
    const state = {
      ...baseState,
      intent: 'image',
      messages: [{ role: 'user', content: 'x' }],
    } as unknown as ChatGraphState;
    const out = (await exec(makeImageTool({ sse: fakeSse(events), state }), {
      prompt: 'irgendwas',
    })) as { error?: string; ok?: boolean };
    expect(out.error).toBe('Tageslimit erreicht.');
    expect(out.ok).toBeUndefined();
    expect((state as unknown as { generatedImage: unknown }).generatedImage).toBeNull();
    // image_complete still fires so the progress indicator resolves.
    expect(events.map((e) => e.type)).toEqual(['image_start', 'image_complete']);
  });
});

describe('makeCreateSharepicTool — Recherche nur, wenn sie fehlt (#6256)', () => {
  const descriptionFor = (researchBanned: boolean) =>
    makeCreateSharepicTool({ researchBanned } as unknown as Parameters<
      typeof makeCreateSharepicTool
    >[0]).description;

  it('schickt eine genannte Botschaft ohne Suche ins Bild', () => {
    expect(descriptionFor(false)).toContain('SOFORT auf, ohne vorher zu suchen');
  });

  it('nennt die Suche nicht, wenn Recherche verboten ist', () => {
    expect(descriptionFor(true)).not.toContain('gruenerator_search');
  });
});

describe('makeCreateSharepicTool (Phase 3n fat tool)', () => {
  beforeEach(() => runSharepicGeneration.mockReset());

  const VARIANTS = [{ type: 'dreizeiler', imageBase64: 'x', pages: undefined }];

  function makeTool(state: ChatGraphState, events: SseEvent[] = []) {
    return makeCreateSharepicTool({
      sse: fakeSse(events) as Parameters<typeof makeCreateSharepicTool>[0]['sse'],
      state,
      threadId: 't1',
    });
  }

  it('adds the creation report next to the variants', async () => {
    const creatorVariant = {
      id: 'c',
      canvasType: 'freeform',
      initialProps: {
        creatorSpec: {
          locale: 'de-DE',
          slides: [
            {
              background: { kind: 'farbe', color: 'tanne' },
              position: 'mitte',
              align: 'links',
              items: [{ type: 'headline', lines: ['Busse'] }],
              logo: false,
            },
          ],
        },
        attributions: [null],
        bericht: [{ art: 'fehlt', fakt: 'termin' }],
      },
    };
    runSharepicGeneration.mockResolvedValue({ variants: [creatorVariant], failure: null });
    const state = {
      ...baseState,
      intent: 'sharepic',
      messages: [{ role: 'user', content: 'Sharepic' }],
      sharepicVariants: null,
    } as unknown as ChatGraphState;
    const out = (await exec(makeTool(state), { text: 'Busse' })) as {
      variants: unknown[];
      bericht: string;
    };
    expect(out.variants).toEqual([creatorVariant]);
    expect(out.bericht).toContain('Beim Erstellen: Termin fehlte');
  });

  it('injects the researched text as the trailing user message and returns variants verbatim', async () => {
    runSharepicGeneration.mockResolvedValue({ variants: VARIANTS, failure: null });
    const events: SseEvent[] = [];
    const state = {
      ...baseState,
      intent: 'sharepic',
      messages: [{ role: 'user', content: 'Recherchiere X und mach ein Sharepic' }],
      sharepicVariants: null,
    } as unknown as ChatGraphState;

    const out = (await exec(makeTool(state, events), {
      text: 'Tempolimit 130: spart 6,7 Mio. Tonnen CO2 pro Jahr',
    })) as { variants: unknown[]; note: string };

    // The generator reads the LAST message — the model's grounded text must be
    // there, with the original conversation preserved before it.
    const passed = runSharepicGeneration.mock.calls[0][0] as {
      state: { messages: { role: string; content: string }[] };
      threadId: string | null;
    };
    expect(passed.state.messages).toHaveLength(2);
    expect(passed.state.messages[1].content).toContain('Tempolimit 130');
    expect(passed.threadId).toBe('t1');
    // Verbatim variants → persisted step rehydrates the card (toolName 'sharepic').
    expect(out.variants).toEqual(VARIANTS);
    // Shared-ref merge → forceFinish + router lift see the variants.
    expect(state.sharepicVariants).toEqual(VARIANTS);
    expect(events.map((e) => e.type)).toContain('image_start');
  });

  it('is idempotent per turn: a second call never regenerates', async () => {
    runSharepicGeneration.mockResolvedValue({ variants: VARIANTS, failure: null });
    const state = {
      ...baseState,
      messages: [{ role: 'user', content: 'x' }],
      sharepicVariants: null,
    } as unknown as ChatGraphState;
    const tool = makeTool(state);

    await exec(tool, { text: 'a' });
    const second = (await exec(tool, { text: 'völlig anderer text' })) as {
      ok: boolean;
      note: string;
    };
    expect(second.ok).toBe(true);
    expect(second.note).toMatch(/NICHT erneut/);
    expect(runSharepicGeneration).toHaveBeenCalledTimes(1);
  });

  it('failure returns {error} WITHOUT merging state — a retry stays possible', async () => {
    runSharepicGeneration.mockResolvedValueOnce({ variants: [], failure: null });
    runSharepicGeneration.mockResolvedValueOnce({ variants: VARIANTS, failure: null });
    const state = {
      ...baseState,
      messages: [{ role: 'user', content: 'x' }],
      sharepicVariants: null,
    } as unknown as ChatGraphState;
    const tool = makeTool(state);

    const failed = (await exec(tool, { text: 'a' })) as { error: string };
    expect(failed.error).toMatch(/fehlgeschlagen/);
    // Failure must NOT trip the idempotency guard (that would dead-end the turn).
    expect(state.sharepicVariants ?? null).toBeNull();
    const retried = (await exec(tool, { text: 'b' })) as { variants: unknown[] };
    expect(retried.variants).toEqual(VARIANTS);
    expect(runSharepicGeneration).toHaveBeenCalledTimes(2);
  });

  it('failure with a cause hands the cause text to the model', async () => {
    runSharepicGeneration.mockResolvedValueOnce({
      variants: [],
      failure: new DraftFailedError('x', { kind: 'form', form: 'veranstaltung' }),
    });
    const state = {
      ...baseState,
      messages: [{ role: 'user', content: 'x' }],
      sharepicVariants: null,
    } as unknown as ChatGraphState;
    const failed = await exec(makeTool(state), { text: 'a' });
    expect(JSON.stringify(failed)).toContain('Veranstaltung');
  });

  it('pre-existing variants on state (defensive) short-circuit immediately', async () => {
    const state = {
      ...baseState,
      messages: [{ role: 'user', content: 'x' }],
      sharepicVariants: VARIANTS,
    } as unknown as ChatGraphState;
    const out = (await exec(makeTool(state), { text: 'a' })) as { ok: boolean };
    expect(out.ok).toBe(true);
    expect(runSharepicGeneration).not.toHaveBeenCalled();
  });
});

describe('makeCreateDocTool (compound presentation/sheet fat tool)', () => {
  beforeEach(() => {
    runDocGeneration.mockReset();
    createSheetFromFile.mockReset();
  });

  const DOC = {
    documentId: 'doc-1',
    title: 'Artenschutz – Grüne Positionen',
    subtype: 'presentations' as const,
    url: '/office/doc-1',
  };

  function makeTool(
    kind: 'presentation' | 'sheet' | 'document',
    state: ChatGraphState,
    events: SseEvent[] = []
  ) {
    return makeCreateDocTool({
      kind,
      sse: fakeSse(events) as Parameters<typeof makeCreateDocTool>[0]['sse'],
      state,
      req: {} as Parameters<typeof makeCreateDocTool>[0]['req'],
    });
  }

  const withUser = (over: Partial<ChatGraphState> = {}): ChatGraphState =>
    ({
      ...baseState,
      intent: 'create_presentation',
      agentConfig: { userId: 'u1' },
      createdDocument: null,
      ...over,
    }) as unknown as ChatGraphState;

  // Support 12/2026: „Mach aus der Excel-Datei ein Sheet" ließ das Modell die
  // Werte abtippen — gekappt auf 60 Zeilen, Zahlen umgeschrieben.
  it('builds a sheet from an attached file cell by cell, without a model', async () => {
    const SHEET = { documentId: 's1', title: 'orte', subtype: 'sheets', url: '/office/s1' };
    createSheetFromFile.mockResolvedValue(SHEET);
    const events: SseEvent[] = [];
    const state = withUser({
      turnTabularTexts: [
        {
          name: 'orte.csv',
          text: '',
          mimeType: 'text/csv',
          data: Buffer.from('Ort;PLZ\nDresden;01067\n').toString('base64'),
        },
      ],
    } as Partial<ChatGraphState>);
    const out = (await exec(makeTool('sheet', state, events), {
      prompt: 'Tabelle aus der Datei',
      datei: 'orte.csv',
    })) as { note: string };
    expect(runDocGeneration).not.toHaveBeenCalled();
    const passed = createSheetFromFile.mock.calls[0][0] as {
      structure: { title: string; sheets: Array<{ columns: string[]; rows: unknown[][] }> };
    };
    expect(passed.structure.title).toBe('orte');
    expect(passed.structure.sheets[0].columns).toEqual(['Ort', 'PLZ']);
    expect(passed.structure.sheets[0].rows).toEqual([['Dresden', '01067']]);
    expect(out.note).toContain('2 Zeilen × 2 Spalten');
    expect(state.createdDocument).toEqual(SHEET);
    expect(events.some((e) => e.type === 'document_created')).toBe(true);
  });

  it('builds nothing from a file that is not there, and says so', async () => {
    const out = (await exec(makeTool('sheet', withUser()), {
      prompt: 'x',
      datei: 'fehlt.xlsx',
    })) as { error: string };
    expect(out.error).toContain('keine Tabellendatei');
    expect(createSheetFromFile).not.toHaveBeenCalled();
    expect(runDocGeneration).not.toHaveBeenCalled();
  });

  it('builds nothing on a turn that ordered an edit to an existing artifact (live 11.10.2026)', async () => {
    const out = (await exec(makeTool('presentation', withUser({ artifactEditOrder: true })), {
      prompt: 'Verkehrswende in Kassel',
    })) as { error?: string };
    expect(out.error).toMatch(/vorhandenes Artefakt/);
    expect(runDocGeneration).not.toHaveBeenCalled();
  });

  it('passes the researched prompt through, emits document_created, merges state, returns the card', async () => {
    runDocGeneration.mockResolvedValue(DOC);
    const events: SseEvent[] = [];
    const state = withUser();

    const out = (await exec(makeTool('presentation', state, events), {
      prompt: 'Artenschutz: Wiedervernässung von Mooren, Flächenstilllegung, [1][2]',
    })) as { document: typeof DOC; note: string };

    const passed = runDocGeneration.mock.calls[0][0] as { kind: string; userContent: string };
    expect(passed.kind).toBe('presentation');
    expect(passed.userContent).toContain('Artenschutz');
    expect(out.document).toEqual(DOC);
    expect(state.createdDocument).toEqual(DOC);
    const created = events.find((e) => e.type === 'document_created');
    expect(created?.payload).toEqual(DOC);
  });

  it('gibt die Thread-Id nur im Projekt-Chat weiter — dort landet das Ergebnis im Projekt', async () => {
    runDocGeneration.mockResolvedValue(DOC);
    await exec(
      makeTool(
        'document',
        withUser({
          threadId: 't1',
          project: { id: 'g1', documentIds: [] },
        } as Partial<ChatGraphState>)
      ),
      { prompt: 'a' }
    );
    expect((runDocGeneration.mock.calls[0]![0] as { threadId: unknown }).threadId).toBe('t1');
    await exec(makeTool('document', withUser({ threadId: 't2', project: null })), { prompt: 'a' });
    expect((runDocGeneration.mock.calls[1]![0] as { threadId: unknown }).threadId).toBeNull();
  });

  // Live-Test 06.11.2026: „schreib ein Dokument und füge das Bild ein" — die
  // Antwort behauptete ein eingefügtes Bild, das es nicht gab.
  it('says the thread image is not in the artifact when the turn meant it', async () => {
    runDocGeneration.mockResolvedValue(DOC);
    const meant = (await exec(makeTool('document', withUser({ takesThreadImage: true })), {
      prompt: 'Blühwiesen',
    })) as { note: string };
    expect(meant.note).toContain('Das Bild aus dem Gespräch ist NICHT im Dokument');
    const unmeant = (await exec(makeTool('document', withUser()), { prompt: 'Blühwiesen' })) as {
      note: string;
    };
    expect(unmeant.note).not.toContain('Bild');
  });

  it('hands the thread image to a document and a deck, never to a sheet', async () => {
    runDocGeneration.mockResolvedValue(DOC);
    threadImageInLibrary.mockResolvedValue('/api/share/tok/download');
    const state = () => withUser({ takesThreadImage: true });
    const doc = (await exec(makeTool('document', state()), { prompt: 'a' })) as { note: string };
    expect((runDocGeneration.mock.calls[0]![0] as { image: string }).image).toBe(
      '/api/share/tok/download'
    );
    expect(doc.note).toContain('steht im Dokument unter der Überschrift');
    const deck = (await exec(makeTool('presentation', state()), { prompt: 'a' })) as {
      note: string;
    };
    expect(deck.note).toContain('auf einer eigenen Bildfolie');
    const sheet = (await exec(makeTool('sheet', state()), { prompt: 'a' })) as { note: string };
    expect((runDocGeneration.mock.calls[2]![0] as { image: unknown }).image).toBeNull();
    expect(sheet.note).toContain('NICHT in der Tabelle');
    threadImageInLibrary.mockResolvedValue(null);
  });

  it('is idempotent per turn: a second call never regenerates', async () => {
    runDocGeneration.mockResolvedValue(DOC);
    const state = withUser();
    const tool = makeTool('presentation', state);

    await exec(tool, { prompt: 'a' });
    const second = (await exec(tool, { prompt: 'völlig anderer auftrag' })) as {
      ok: boolean;
      note: string;
    };
    expect(second.ok).toBe(true);
    expect(second.note).toMatch(/NICHT erneut/);
    expect(runDocGeneration).toHaveBeenCalledTimes(1);
  });

  it('failure returns {error} WITHOUT merging state — a retry stays possible', async () => {
    runDocGeneration.mockResolvedValueOnce(null);
    runDocGeneration.mockResolvedValueOnce(DOC);
    const state = withUser();
    const tool = makeTool('sheet', state);

    const failed = (await exec(tool, { prompt: 'a' })) as { error: string };
    expect(failed.error).toMatch(/fehlgeschlagen/);
    expect(state.createdDocument ?? null).toBeNull();
    const retried = (await exec(tool, { prompt: 'b' })) as { document: typeof DOC };
    expect(retried.document).toEqual(DOC);
    expect(runDocGeneration).toHaveBeenCalledTimes(2);
  });

  it('no user session → {error}, never calls the generator', async () => {
    const state = withUser({ agentConfig: {} as ChatGraphState['agentConfig'] });
    const out = (await exec(makeTool('presentation', state), { prompt: 'a' })) as { error: string };
    expect(out.error).toMatch(/nicht möglich/);
    expect(runDocGeneration).not.toHaveBeenCalled();
  });

  it('kind=document generates a text doc (dynamic subtype) and emits the card', async () => {
    const TEXTDOC = {
      documentId: 'd9',
      title: 'Positionspapier Artenschutz',
      subtype: 'docs',
      url: '/office/d9',
    };
    runDocGeneration.mockResolvedValue(TEXTDOC);
    const events: SseEvent[] = [];
    const state = withUser({ intent: 'agentic' });
    const out = (await exec(makeTool('document', state, events), {
      prompt: 'Positionspapier zum Artenschutz mit den recherchierten Fakten',
    })) as { document: typeof TEXTDOC };
    expect((runDocGeneration.mock.calls[0][0] as { kind: string }).kind).toBe('document');
    expect(out.document).toEqual(TEXTDOC);
    expect(state.createdDocument).toEqual(TEXTDOC);
    expect(events.find((e) => e.type === 'document_created')?.payload).toEqual(TEXTDOC);
  });
});

describe('makeCreateBoardTool (compound board fat tool)', () => {
  beforeEach(() => runBoardGeneration.mockReset());

  const BOARD = {
    boardId: 'b1',
    title: 'Artenschutz-Maßnahmen',
    boardGeneratedStructure: { rows: [] },
  };

  const withUser = (over: Partial<ChatGraphState> = {}): ChatGraphState =>
    ({
      ...baseState,
      intent: 'agentic',
      agentConfig: { userId: 'u1' },
      createdBoard: null,
      ...over,
    }) as unknown as ChatGraphState;

  function makeTool(state: ChatGraphState) {
    return makeCreateBoardTool({
      state,
      req: {} as Parameters<typeof makeCreateBoardTool>[0]['req'],
    });
  }

  it('creates the board, stashes state.createdBoard, returns id + link note (NO document_created)', async () => {
    runBoardGeneration.mockResolvedValue(BOARD);
    const state = withUser();
    const out = (await exec(makeTool(state), { prompt: 'Aufgaben zum Artenschutz' })) as {
      board: { boardId: string };
      note: string;
    };
    expect(out.board.boardId).toBe('b1');
    expect(out.note).toMatch(/boards\/b1/);
    // Shared-ref merge for the router's done-event lift.
    expect(state.createdBoard).toEqual(BOARD);
  });

  it('is idempotent per turn: a second call never regenerates', async () => {
    runBoardGeneration.mockResolvedValue(BOARD);
    const state = withUser();
    const tool = makeTool(state);
    await exec(tool, { prompt: 'a' });
    const second = (await exec(tool, { prompt: 'anders' })) as { ok: boolean; note: string };
    expect(second.ok).toBe(true);
    expect(second.note).toMatch(/NICHT erneut/);
    expect(runBoardGeneration).toHaveBeenCalledTimes(1);
  });

  it('failure returns {error} WITHOUT merging state — retry stays possible', async () => {
    runBoardGeneration.mockResolvedValueOnce(null);
    runBoardGeneration.mockResolvedValueOnce(BOARD);
    const state = withUser();
    const tool = makeTool(state);
    const failed = (await exec(tool, { prompt: 'a' })) as { error: string };
    expect(failed.error).toMatch(/fehlgeschlagen/);
    expect(state.createdBoard ?? null).toBeNull();
    const retried = (await exec(tool, { prompt: 'b' })) as { board: { boardId: string } };
    expect(retried.board.boardId).toBe('b1');
  });

  it('no user session → {error}, never calls the generator', async () => {
    const state = withUser({ agentConfig: {} as ChatGraphState['agentConfig'] });
    const out = (await exec(makeTool(state), { prompt: 'a' })) as { error: string };
    expect(out.error).toMatch(/nicht möglich/);
    expect(runBoardGeneration).not.toHaveBeenCalled();
  });
});

/**
 * The artifact generator is a separate model call: it sees the brief the
 * planner typed, and nothing else. Whatever the thread agreed on is invisible
 * to it unless we thread it through.
 *
 * QA, 28.07.2026: three heat-protection measures were fixed in the chat, then
 * "mach ein PDF draus" produced a dossier that kept one and replaced the other
 * two with generic measures the generator knew on its own. It was not a
 * hallucination — nobody had shown it the list. The single-pass create turns
 * got this transcript in #2136; these tests pin the loop's half.
 */
describe('artifact briefs carry the conversation', () => {
  beforeEach(() => {
    runDocGeneration.mockReset();
    runBoardGeneration.mockReset();
  });

  const THREE_MEASURES =
    'Maßnahme 1: Cooling Zones. Maßnahme 2: Öffnung kühler Orte. Maßnahme 3: klimatisierter ÖPNV.';

  const stateWith = (messages: unknown[], over: Partial<ChatGraphState> = {}): ChatGraphState =>
    ({
      ...baseState,
      agentConfig: { userId: 'u1' },
      createdDocument: null,
      createdBoard: null,
      messages,
      ...over,
    }) as unknown as ChatGraphState;

  it('hands the generator what the thread agreed on, not just the planner’s retyped order', async () => {
    runDocGeneration.mockResolvedValue({
      documentId: 'd1',
      title: 'Dossier',
      subtype: 'documents' as const,
      url: '/office/d1',
    });
    const state = stateWith([
      { role: 'user', content: 'Recherchiere drei Hitzeschutzmaßnahmen.' },
      { role: 'assistant', content: THREE_MEASURES },
      { role: 'user', content: 'Mach ein PDF draus' },
    ]);

    await exec(
      makeCreateDocTool({
        kind: 'document',
        sse: fakeSse([]) as Parameters<typeof makeCreateDocTool>[0]['sse'],
        state,
        req: {} as Parameters<typeof makeCreateDocTool>[0]['req'],
      }),
      { prompt: 'Dossier zum Hitzeschutz' }
    );

    const brief = (runDocGeneration.mock.calls[0]?.[0] as { userContent: string }).userContent;
    expect(brief).toContain('Cooling Zones');
    expect(brief).toContain('klimatisierter ÖPNV');
    // The planner's order must still be the instruction, so it comes LAST.
    expect(brief.indexOf('AUFTRAG:')).toBeGreaterThan(brief.indexOf('Cooling Zones'));
  });

  it('hands a deck the numbers tabelle_auswerten computed this turn (#6169)', async () => {
    runDocGeneration.mockResolvedValue({
      documentId: 'd4',
      title: 'Umfrage',
      subtype: 'presentations' as const,
      url: '/office/d4',
    });
    const computed = {
      operation: 'Berechnung',
      entries: [],
      summary: 'Zufrieden: 62 von 140 (44,3 %)',
    };
    const deck = (over: Partial<ChatGraphState>) =>
      makeCreateDocTool({
        kind: 'presentation',
        sse: fakeSse([]) as Parameters<typeof makeCreateDocTool>[0]['sse'],
        state: stateWith([{ role: 'user', content: 'Werte die Umfrage aus' }], {
          attachmentContext: 'Antwort;Note\nja;2\nnein;4',
          ...over,
        }),
        req: {} as Parameters<typeof makeCreateDocTool>[0]['req'],
      });

    await exec(deck({ computedResult: computed, computedResultFresh: true }), {
      prompt: 'Präsentation zur Umfrage',
    });
    const brief = (runDocGeneration.mock.calls[0]?.[0] as { userContent: string }).userContent;
    expect(brief).toContain('BERECHNETES ERGEBNIS');
    expect(brief).toContain('62 von 140 (44,3 %)');
    // The raw table stays (quotes, labels), and the order is still last.
    expect(brief).toContain('ja;2');
    expect(brief.indexOf('AUFTRAG:')).toBeGreaterThan(brief.indexOf('62 von 140'));

    // A result forwarded from an earlier turn is no basis for this deck.
    runDocGeneration.mockClear();
    await exec(deck({ computedResult: computed, computedResultFresh: false }), {
      prompt: 'Präsentation zur Umfrage',
    });
    const stale = (runDocGeneration.mock.calls[0]?.[0] as { userContent: string }).userContent;
    expect(stale).not.toContain('BERECHNETES ERGEBNIS');
  });

  it('keeps the sources block alongside the transcript', async () => {
    runDocGeneration.mockResolvedValue({
      documentId: 'd2',
      title: 'T',
      subtype: 'sheets' as const,
      url: '/office/d2',
    });
    const registry = createSourceRegistry();
    registry.register([
      {
        source: 'documents',
        title: 'Hitzeaktionsplan',
        url: 'https://example.at/hap',
        content: 'Cooling Zones …',
      },
    ]);
    const state = stateWith([
      { role: 'user', content: 'Was steht im Hitzeaktionsplan?' },
      { role: 'assistant', content: THREE_MEASURES },
      { role: 'user', content: 'Als Tabelle bitte' },
    ]);

    await exec(
      makeCreateDocTool({
        kind: 'sheet',
        sse: fakeSse([]) as Parameters<typeof makeCreateDocTool>[0]['sse'],
        state,
        req: {} as Parameters<typeof makeCreateDocTool>[0]['req'],
        sourceRegistry: registry,
      }),
      { prompt: 'Vergleichstabelle' }
    );

    const brief = (runDocGeneration.mock.calls[0]?.[0] as { userContent: string }).userContent;
    expect(brief).toContain('Cooling Zones');
    expect(brief).toContain('https://example.at/hap');
  });

  it('leaves a first-turn brief untouched', async () => {
    // Nothing was agreed yet, so there is no background to prepend — the brief
    // must stay exactly what the planner asked for.
    runDocGeneration.mockResolvedValue({
      documentId: 'd3',
      title: 'T',
      subtype: 'documents' as const,
      url: '/office/d3',
    });
    const state = stateWith([{ role: 'user', content: 'Schreib ein Konzept zu Tempo 30' }]);

    await exec(
      makeCreateDocTool({
        kind: 'document',
        sse: fakeSse([]) as Parameters<typeof makeCreateDocTool>[0]['sse'],
        state,
        req: {} as Parameters<typeof makeCreateDocTool>[0]['req'],
      }),
      { prompt: 'Konzept Tempo 30' }
    );

    const brief = (runDocGeneration.mock.calls[0]?.[0] as { userContent: string }).userContent;
    expect(brief).toBe('Konzept Tempo 30');
  });

  it('briefs the board generator the same way', async () => {
    runBoardGeneration.mockResolvedValue({ boardId: 'b1', structure: {} });
    const state = stateWith([
      { role: 'user', content: 'Welche Schritte braucht die Kampagne?' },
      { role: 'assistant', content: THREE_MEASURES },
      { role: 'user', content: 'Mach ein Board draus' },
    ]);

    await exec(
      makeCreateBoardTool({
        state,
        req: {} as Parameters<typeof makeCreateBoardTool>[0]['req'],
      }),
      { prompt: 'Board zur Kampagne' }
    );

    const brief = (runBoardGeneration.mock.calls[0]?.[0] as { userContent: string }).userContent;
    expect(brief).toContain('Cooling Zones');
  });
});

// Claude-Review #5398: PDF und Explainable brauchten denselben Satz wie das Dokument.
describe('threadImageNotTaken', () => {
  it('names where the meant thread image is missing, and is silent otherwise', () => {
    const meant = { takesThreadImage: true } as ChatGraphState;
    expect(threadImageNotTaken(meant, 'im PDF')).toContain(
      'Das Bild aus dem Gespräch ist NICHT im PDF'
    );
    expect(threadImageNotTaken({} as ChatGraphState, 'im PDF')).toBe('');
  });
});
