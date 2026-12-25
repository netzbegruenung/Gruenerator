import { describe, it, expect } from 'vitest';

import {
  extractUrls,
  crawlableUrls,
  isTabularComputeQuestion,
  isSheetFillRequest,
  detectSocialPlatform,
  nounNearCreateVerb,
  NOUN_TRIGGER_MAX_LENGTH,
  extractShareTargetGroup,
} from './classifierHeuristics.js';
import {
  extractSearchTopic,
  detectSearchSources,
  detectComplexity,
  heuristicClassify,
  heuristicExtractFilters,
  looksMultiTopic,
  HEURISTIC_CONFIDENCE_THRESHOLD,
} from './classifierNode.js';
import { CHAT_HISTORY_DIRECT, CHAT_HISTORY_KEYWORDS } from './classifierSignals.js';

// ─── extractSearchTopic ───────────────────────────────────────────────────

describe('extractSearchTopic', () => {
  it('strips task verbs and content type nouns', () => {
    expect(
      extractSearchTopic('Schreib eine Pressemitteilung über die Klimapolitik der Grünen')
    ).toBe('die Klimapolitik der Grünen');
  });

  it('strips "Erstelle Argumente zur Energiewende"', () => {
    expect(extractSearchTopic('Erstelle Argumente zur Energiewende')).toBe('Energiewende');
  });

  it('strips task verbs with "zum Thema" preposition', () => {
    expect(extractSearchTopic('Verfasse einen Artikel zum Thema erneuerbare Energien')).toBe(
      'erneuerbare Energien'
    );
  });

  it('preserves short queries unchanged', () => {
    expect(extractSearchTopic('Klimapolitik')).toBe('Klimapolitik');
  });

  it('preserves queries where strip removes < 10%', () => {
    const q = 'Die aktuelle Lage der Energiepolitik in Deutschland';
    expect(extractSearchTopic(q)).toBe(q);
  });

  it('handles "Formuliere eine Rede über Verkehrswende"', () => {
    expect(extractSearchTopic('Formuliere eine Rede über Verkehrswende')).toBe('Verkehrswende');
  });

  it('preserves plain topic queries without task verbs', () => {
    expect(extractSearchTopic('Grüne Position zum Kohleausstieg')).toBe(
      'Grüne Position zum Kohleausstieg'
    );
  });

  it('handles adjective modifiers like "kurze/ausführliche"', () => {
    expect(extractSearchTopic('Erstelle eine kurze Zusammenfassung über den Atomausstieg')).toBe(
      'den Atomausstieg'
    );
  });
});

// ─── extractUrls (scrape_url detection) ───────────────────────────────────

describe('crawlableUrls', () => {
  // Ein Nextcloud-Freigabe-Link ist keine Webseite: ein GET darauf liefert die
  // SPA-Hülle, nicht den Ordner. Er gehört zu `cloud_files`, nicht zu scrape_url.
  it('keeps a pasted Wolke share link out of the crawl list', () => {
    expect(
      crawlableUrls('füge diesen hinzu: https://wolke.netzbegruenung.de/s/AbCdEfGhIj')
    ).toEqual([]);
  });

  it('does the same for any other Nextcloud instance', () => {
    expect(crawlableUrls('https://teamtools.example.org/s/Xy12Ab')).toEqual([]);
  });

  it('still crawls ordinary pages, including ones on the same host', () => {
    expect(crawlableUrls('Lies https://gruene.de/programm')).toEqual([
      'https://gruene.de/programm',
    ]);
    expect(crawlableUrls('https://wolke.netzbegruenung.de/apps/files/')).toEqual([
      'https://wolke.netzbegruenung.de/apps/files/',
    ]);
  });

  it('drops only the share link when both appear in one message', () => {
    expect(
      crawlableUrls('https://gruene.de/x und https://wolke.netzbegruenung.de/s/Tok123')
    ).toEqual(['https://gruene.de/x']);
  });
});

describe('extractUrls', () => {
  it('returns [] when no URL present', () => {
    expect(extractUrls('Schreib einen Tweet über Klimapolitik')).toEqual([]);
  });

  it('detects a single pasted URL', () => {
    expect(extractUrls('Lies das: https://gruene.de/programm')).toEqual([
      'https://gruene.de/programm',
    ]);
  });

  it('strips trailing sentence punctuation', () => {
    expect(extractUrls('Quelle ist https://example.com/artikel.')).toEqual([
      'https://example.com/artikel',
    ]);
  });

  it('detects multiple URLs and dedupes', () => {
    expect(
      extractUrls('Vergleiche https://a.de und https://b.de sowie nochmal https://a.de')
    ).toEqual(['https://a.de', 'https://b.de']);
  });

  it('ignores bare domains without http(s) scheme', () => {
    expect(extractUrls('Schau auf gruene.de nach')).toEqual([]);
  });
});

// ─── extractShareTargetGroup ──────────────────────────────────────────────

describe('extractShareTargetGroup', () => {
  // The share heuristic fires at 0.88 and skips the LLM, so without this the
  // group name was dropped and handleShareDoc asked "mit welcher Gruppe?"
  // while the group sat in the triggering sentence.
  it.each([
    ['Teile das mit der AG Umwelt', 'AG Umwelt'],
    ['Teile das mit der AG Umwelt und gib ihnen Bearbeitungsrechte', 'AG Umwelt'],
    ['teile das mit AG Umwelt', 'AG Umwelt'],
    ['Share mit KV München', 'KV München'],
    ['Sende an Gruppe Grüne Jugend', 'Grüne Jugend'],
    ['Sende an OV Nord', 'OV Nord'],
    ['Teile das mit der Gruppe Klimateam, bitte nur lesen', 'Klimateam'],
    ['Freigeben für unserer AG Verkehr', 'AG Verkehr'],
  ])('%s → %s', (input, expected) => {
    expect(extractShareTargetGroup(input)).toBe(expected);
  });

  it('returns null when no share trigger is present', () => {
    expect(extractShareTargetGroup('Schreib eine Pressemitteilung')).toBeNull();
  });

  it('returns null when nothing follows the trigger', () => {
    expect(extractShareTargetGroup('Teile das mit')).toBeNull();
  });

  it('carries the group name through the heuristic verdict', () => {
    const result = heuristicClassify('Teile das mit der AG Umwelt und gib ihnen Rechte');
    expect(result?.intent).toBe('share_doc');
    expect(result?.targetGroupName).toBe('AG Umwelt');
  });
});

// ─── detectSearchSources ─────────────────────────────────────────────────

describe('detectSearchSources', () => {
  it('returns both sources for party + temporal keywords', () => {
    expect(
      detectSearchSources('Grüne Position zum Klimaschutz und aktuelle Entwicklungen', 'search')
    ).toEqual(['documents', 'web']);
  });

  it('returns empty for party keywords only', () => {
    expect(detectSearchSources('Was sagen die Grünen zum Kohleausstieg?', 'search')).toEqual([]);
  });

  it('returns empty for temporal keywords only (no party)', () => {
    expect(detectSearchSources('Aktuelle Nachrichten über das Wetter', 'web')).toEqual([]);
  });

  it('returns empty for non-search intent', () => {
    expect(detectSearchSources('Erstelle ein Bild von einem Baum', 'image')).toEqual([]);
  });

  it('returns both for party + comparative pattern', () => {
    expect(
      detectSearchSources('Grüne Klimapolitik und was sind die aktuellen Trends', 'research')
    ).toEqual(['documents', 'web']);
  });

  it('returns empty for direct intent even with keywords', () => {
    expect(detectSearchSources('Hallo, wie geht es den Grünen aktuell?', 'direct')).toEqual([]);
  });

  it('pairs collections with DIP when a parliamentary process is named', () => {
    expect(
      detectSearchSources(
        'Was ist unsere grüne Position zur Wärmewende und was wurde dazu im Bundestag debattiert?',
        'search'
      )
    ).toEqual(['documents', 'bundestag']);
    expect(
      detectSearchSources('Grüne Haltung zur Kindergrundsicherung und der Gesetzentwurf', 'search')
    ).toEqual(['documents', 'bundestag']);
  });

  it('matches declined forms, not just the nominative', () => {
    // German inflection: a `\b`-anchored keyword matched "Gesetzentwurf" and
    // silently missed "des Gesetzentwurfs" — found by the live probe, not here,
    // because the test above happened to use the nominative too.
    for (const q of [
      'Grüne Haltung zur Kindergrundsicherung und der Stand des Gesetzentwurfs',
      'Grüne Anträge und die Gesetzentwürfe dazu',
      'Grüne Position und die Drucksachen dazu',
      'Grüne Kritik und die Plenardebatten darüber',
    ]) {
      expect(detectSearchSources(q, 'search')).toEqual(['documents', 'bundestag']);
    }
  });

  it('does NOT pair DIP for the bare word Bundestag', () => {
    // A question about positions, not about the parliamentary record — pairing
    // it would spend a second retrieval round on documents nobody asked for.
    expect(
      detectSearchSources('Was sagen die Grünen im Bundestag zum Klimaschutz?', 'search')
    ).toEqual([]);
  });

  it('does NOT pair DIP for our own bundestagsfraktion collection', () => {
    expect(
      detectSearchSources('Position der Bundestagsfraktion zum Klimaschutz', 'search')
    ).toEqual([]);
  });

  it('pairs DIP for a foreign faction, not just our own', () => {
    // `partyKeywords` kennt nur uns, deshalb blieb „Wie hat die SPD abgestimmt"
    // im Einquellen-Modus und erreichte die DIP nie — obwohl das
    // Abstimmungsverhalten AUSSCHLIESSLICH dort steht.
    for (const q of [
      'Wie hat die SPD zum Heizungsgesetz abgestimmt?',
      'Wie hat die CDU zur Frauenquote abgestimmt?',
      'Was steht in der Drucksache der AfD zur Kindergrundsicherung?',
      'Wie war der Stand des Gesetzentwurfs der FDP?',
      'Wie hat die Linke zum Heizungsgesetz abgestimmt?',
      'Wie hat die Union zum Heizungsgesetz abgestimmt?',
    ]) {
      expect(detectSearchSources(q, 'search')).toEqual(['documents', 'bundestag']);
    }
  });

  it('lets a foreign faction open ONLY the DIP branch', () => {
    // Die Fremdfraktionen stehen bewusst nicht in `partyKeywords`: sonst
    // schaltete jede SPD-Frage auch die drei anderen Zweige frei und suchte
    // unsere eigenen Sammlungen nach der Haltung einer anderen Partei ab.
    //
    // Die Anfragen hier meiden `partyKeywords` bewusst — der Satz führt neben
    // `grüne` auch INHALTSwörter (`position`, `programm`, `beschluss`,
    // `antrag`, `fraktion`), die schon heute unabhängig vom genannten Akteur
    // greifen. „Die aktuelle POSITION der SPD" ist deshalb auch ohne diesen
    // Zweig `documents+web`, und würde die Abgrenzung nicht messen.
    for (const q of [
      'Was ist die aktuelle Haltung der SPD zum Klimaschutz?',
      'Zeig mir ein Beispiel für einen Instagram-Post der CDU.',
      'Was sagt die FDP zum Kohleausstieg?',
    ]) {
      expect(detectSearchSources(q, 'search')).toEqual([]);
    }
  });

  it('does NOT send Austrian parties to the German DIP', () => {
    // Zur DIP gibt es für sie kein Gegenstück — ein Treffer wäre eine
    // AT-Frage, die im deutschen Bundestag nachgeschlagen wird.
    for (const q of [
      'Wie hat die ÖVP zum Heizungsgesetz abgestimmt?',
      'Wie hat die FPÖ abgestimmt und was steht in der Drucksache?',
      'Wie war der Stand des Gesetzentwurfs der NEOS?',
    ]) {
      expect(detectSearchSources(q, 'search')).toEqual([]);
    }
  });

  it('pairs DIP for a NAMED PERSON, like it does for a faction', () => {
    // Die Menge war asymmetrisch: „wie die SPD abgestimmt hat" bekam die DIP,
    // dieselbe Frage nach einer Abgeordneten bekam nichts — obwohl das
    // Abstimmungsverhalten einer PERSON der Fall ist, für den es die Quelle
    // überhaupt gibt.
    for (const q of [
      'Recherchiere, wie Renate Künast beim Heizungsgesetz abgestimmt hat',
      'Recherchiere die Drucksachen von Ricarda Lang zum Klimaschutz',
      'Untersuche das Abstimmungsverhalten von Katrin Göring-Eckardt beim Gesetzentwurf',
      'Recherchiere die Plenardebatte mit Lisa Badum',
      'Recherchiere Anträge der Abgeordneten Lisa Badum im Bundestag debattiert',
    ]) {
      expect(detectSearchSources(q, 'research'), q).toEqual(['documents', 'bundestag']);
    }
  });

  it('does NOT read a capitalised NOUN PAIR as a person', () => {
    // Deutsch schreibt Nomen gross, also trifft „zwei grosse Wörter" allein
    // jedes Nomenpaar. Der Fehlgriff sitzt mal hinten („mit Kleiner ANFRAGE"),
    // mal vorne („im DEUTSCHEN Bundestag") — deshalb prüft der Wächter beide
    // Namensteile, nicht nur einen.
    for (const q of [
      'Recherchiere den Gesetzentwurf mit Kleiner Anfrage dazu',
      'Recherchiere die Drucksache im Deutschen Bundestag zum Klimaschutz',
      'Recherchiere die Plenardebatte von gestern zum Gesetzentwurf',
      // Ein einzelner Namensteil ist kein Mensch — sonst wäre jedes Bundesland
      // hinter einem Vorwort ein*e Abgeordnete*r.
      'Recherchiere die Drucksache von Bayern zum Gesetzentwurf',
    ]) {
      expect(detectSearchSources(q, 'research'), q).toEqual([]);
    }
  });

  it('needs the parliamentary wording too — a name alone is not enough', () => {
    // Die Personen-Tür ist die dritte NEBEN der Parlaments-Bedingung, nicht an
    // ihrer Stelle. Sonst schickte jede Frage nach einer Person die DIP los.
    for (const q of [
      'Recherchiere, was Renate Künast zum Klimaschutz sagt',
      'Recherchiere die Reise von Ricarda Lang nach Brüssel',
    ]) {
      expect(detectSearchSources(q, 'research'), q).toEqual([]);
    }
  });

  it('does NOT pair DIP for a non-party actor', () => {
    for (const q of [
      'Wie hat Siemens zum Heizungsgesetz abgestimmt?',
      'Wie hat der DFB abgestimmt?',
      'Worüber wurde auf der letzten BDK abgestimmt?',
    ]) {
      expect(detectSearchSources(q, 'search')).toEqual([]);
    }
  });

  it('prefers DIP over web when both a process and temporal wording appear', () => {
    // Both branches match; the parliamentary one is checked first because the
    // named Drucksache is the more specific request.
    expect(detectSearchSources('Aktuelle grüne Anträge und die Drucksache dazu', 'search')).toEqual(
      ['documents', 'bundestag']
    );
  });
});

// ─── detectComplexity ────────────────────────────────────────────────────

describe('detectComplexity', () => {
  it('returns simple for short query', () => {
    expect(detectComplexity('Klimaschutz')).toBe('simple');
  });

  it('returns simple for greeting', () => {
    expect(detectComplexity('Hallo, wie geht es dir heute?')).toBe('simple');
  });

  // CHANGED, deliberately: this used to assert `simple`, which capped the answer
  // at 1-2 paragraphs. An open question about a concept or a person is short to
  // ask and long to answer — the two are close to inverted, and treating the
  // question's length as the answer's scope is what produced two-sentence
  // biographies. See detectComplexity's doc comment.
  it('returns moderate for an OPEN lookup, however short', () => {
    expect(detectComplexity('Was ist Klimaschutz?')).toBe('moderate');
    expect(detectComplexity('wer war marilyn monroe')).toBe('moderate');
    expect(detectComplexity('Wer ist Robert Habeck?')).toBe('moderate');
    expect(detectComplexity('Erkläre Föderalismus')).toBe('moderate');
  });

  it('keeps CLOSED lookups simple — a place or a date is one fact', () => {
    expect(detectComplexity('Wo ist der Bundestag?')).toBe('simple');
    expect(detectComplexity('Wann ist die nächste Wahl?')).toBe('simple');
  });

  it('catches umlaut-free detail requests', () => {
    // Users type without umlauts routinely; `ausfuehrlich` used to miss the
    // pattern, so an explicit request for depth was silently downgraded.
    expect(detectComplexity('Wer war Marilyn Monroe? Bitte ausfuehrlich.')).toBe('complex');
    expect(detectComplexity('Erklaere das gruendlich')).toBe('complex');
  });

  it('lets an explicit detail request outrank the open-lookup rule', () => {
    // Ordering guard: the complex checks run before the shape checks, so
    // "Wer ist X? Bitte ausführlich" must not stop at moderate.
    expect(detectComplexity('Wer ist Robert Habeck? Bitte ausführlich.')).toBe('complex');
  });

  it('returns complex for comparison keywords', () => {
    // Uses noun "Vergleich" (exact \b match), not verb "Vergleiche" (inflected)
    expect(
      detectComplexity('Ein Vergleich der Klimapolitik und der Verkehrspolitik der Grünen')
    ).toBe('complex');
  });

  it('returns complex for detail keywords', () => {
    // Uses adverb "ausführlich" (exact \b match), not adjective "ausführliche" (inflected)
    expect(
      detectComplexity('Erkläre ausführlich die Energiepolitik der Grünen in Deutschland')
    ).toBe('complex');
  });

  it('returns moderate for normal query', () => {
    expect(detectComplexity('Was sagen die Grünen zum Thema Kohleausstieg und Energiewende?')).toBe(
      'moderate'
    );
  });
});

// ─── heuristicClassify ──────────────────────────────────────────────────

describe('heuristicClassify', () => {
  it('detects greetings with high confidence', () => {
    const result = heuristicClassify('Hallo, wie geht es?');
    expect(result.intent).toBe('greeting');
    expect(result.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('fast-paths explicit presentation-deck requests to create_presentation', () => {
    for (const q of [
      'Erstelle eine Präsentation über kommunale Wärmeplanung',
      'Mach mir einen Foliensatz zum Thema Klimaschutz',
      'Generiere ein Pitch-Deck für unseren Antrag',
      'Bau Folien über die Verkehrswende',
    ]) {
      const result = heuristicClassify(q);
      expect(result.intent).toBe('create_presentation');
      expect(result.confidence).toBeGreaterThanOrEqual(0.9);
    }
  });

  it('does NOT route prose mentions of a presentation to create_presentation', () => {
    const result = heuristicClassify('Worum ging es in der Präsentation von gestern?');
    expect(result.intent).not.toBe('create_presentation');
  });

  it('fast-paths explicit PDF/letterhead requests to create_pdf', () => {
    for (const q of [
      'Erstelle mir einen offiziellen Brief an den Stadtrat als PDF mit Briefkopf',
      'Mach ein PDF daraus',
      'Erstelle ein PDF-Dokument über unsere Forderungen',
      'Schreib ein Anschreiben als PDF an den Kreisvorstand',
    ]) {
      const result = heuristicClassify(q);
      expect(result.intent).toBe('create_pdf');
      expect(result.confidence).toBeGreaterThanOrEqual(0.9);
    }
  });

  it('fast-paths fillable-form requests to create_pdf', () => {
    for (const q of [
      'Erstelle ein Anmeldeformular für die Mitgliederversammlung',
      'Bau mir ein ausfüllbares Formular für Mitgliedsanträge',
      'Mach einen Fragebogen für die Mitgliederbefragung',
      'Erstelle ein Antragsformular für Zuschüsse',
    ]) {
      const result = heuristicClassify(q);
      expect(result.intent).toBe('create_pdf');
    }
  });

  it('does NOT treat filling an ATTACHED form as a create_pdf request', () => {
    // The fill path (pdf_form / compute) owns these — there is no creation verb.
    expect(heuristicClassify('Füll das Formular für mich aus').intent).not.toBe('create_pdf');
    expect(heuristicClassify('Kannst du das Antragsformular ausfüllen?').intent).not.toBe(
      'create_pdf'
    );
  });

  // Verb-final phrasing — the word order every artifact fast path used to be
  // blind to. Live failure: "das bitte schön als PDF erstellen" scored `direct`,
  // got demoted to the agentic loop with no PDF tool mounted, and was answered
  // with "ich habe keine technische Funktion, um PDFs zu erstellen".
  it('fast-paths creation orders with the verb at the END of the clause', () => {
    expect(heuristicClassify('gut, danke. das bitte schön als PDF erstellen').intent).toBe(
      'create_pdf'
    );
    expect(heuristicClassify('Kannst du das als PDF erstellen?').intent).toBe('create_pdf');
    expect(heuristicClassify('die Folien bitte neu bauen').intent).toBe('create_presentation');
    expect(heuristicClassify('das als Tabelle machen bitte').intent).toBe('create_sheet');
    expect(heuristicClassify('ein Poster dazu erstellen').intent).toBe('image');
    expect(heuristicClassify('das bitte als Notiz anlegen').intent).toBe('save_as_doc');
  });

  // The mirror: in verb-final position only an infinitive/imperative is an
  // order. A participle there is narration about something that already exists,
  // and reading it as an order would spawn an artifact nobody asked for.
  it('does NOT read a participle after the noun as a creation order', () => {
    expect(
      heuristicClassify('Was steht in der Präsentation, die ich erstellt habe?').intent
    ).not.toBe('create_presentation');
    expect(heuristicClassify('Die Tabelle, die du gestern gebaut hast, war gut').intent).not.toBe(
      'create_sheet'
    );
    expect(heuristicClassify('Das PDF, das ich gestern erstellt habe, war gut').intent).not.toBe(
      'create_pdf'
    );
  });

  // The image fast path's "alternate" word order forgot the inflection suffix
  // (`(erstell|generier|erzeug|mach)\b`), so it only ever matched the
  // non-sentence "Bild mach" — never "Bild erstellen".
  it('fast-paths noun-first image asks', () => {
    expect(heuristicClassify('ein Bild generieren von einer Solaranlage').intent).toBe('image');
    expect(heuristicClassify('eine Illustration dazu erstellen').intent).toBe('image');
  });

  // `mach` is NOT an image creation verb: it is how an edit is phrased, and the
  // edit path sits behind this fast path. Widening the shared verb core to
  // images once turned "Mach das Foto heller" into a fresh generation.
  it('leaves image EDIT phrasings to the edit path', () => {
    expect(heuristicClassify('Mach das Foto heller').intent).not.toBe('image');
  });

  it('does NOT route PDF attachment reads or deck-as-PDF asks to create_pdf', () => {
    // Attachment read: no creation verb targeting a PDF.
    expect(heuristicClassify('Fass das PDF zusammen').intent).not.toBe('create_pdf');
    expect(heuristicClassify('Was steht im PDF auf Seite 3?').intent).not.toBe('create_pdf');
    // Deck noun wins: a Präsentation "als PDF" still builds a deck.
    expect(heuristicClassify('Erstelle eine Präsentation zu Windkraft als PDF').intent).toBe(
      'create_presentation'
    );
  });

  it('routes tabular aggregation questions to compute when a spreadsheet is attached', () => {
    const result = heuristicClassify('produkt mit höchstem gesamtgewinn?', {
      hasTabularAttachment: true,
    });
    expect(result.intent).toBe('compute');
    expect(result.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('lets a creation order over an attached spreadsheet build instead of compute', () => {
    // Live 08.11.2026: „pro 10.000 Einwohner" made the order an aggregation.
    const order = heuristicClassify(
      'Erstelle daraus eine Tabelle zum Bearbeiten, mit Gemeinde, Einwohner und Unfällen pro 10.000 Einwohner',
      { hasTabularAttachment: true }
    );
    expect(order.intent).toBe('create_sheet');
    const question = heuristicClassify('Wie viele Radunfälle pro 10.000 Einwohner hat Seefeld?', {
      hasTabularAttachment: true,
    });
    expect(question.intent).toBe('compute');
  });

  it('does NOT fire the tabular compute rule without an attached spreadsheet', () => {
    const result = heuristicClassify('produkt mit höchstem gesamtgewinn?');
    expect(result.intent === 'compute' && result.reasoning.includes('Tabular aggregation')).toBe(
      false
    );
  });

  it('leaves non-aggregation questions alone even with a spreadsheet attached', () => {
    const result = heuristicClassify('worum geht es in dieser datei?', {
      hasTabularAttachment: true,
    });
    expect(result.intent).not.toBe('compute');
  });

  it('isTabularComputeQuestion matches vague follow-ups the confidence penalty would drop', () => {
    // The contract router re-checks the raw text with this matcher so short
    // multi-turn follow-ups still take the run_python interrupt path.
    expect(isTabularComputeQuestion('durchschnittlicher umsatz pro region?')).toBe(true);
    expect(isTabularComputeQuestion('und der gesamtgewinn?')).toBe(true);
    expect(isTabularComputeQuestion('wie hoch ist der gewinn')).toBe(true);
    expect(isTabularComputeQuestion('was ist das produkt mit dem höchsten wert?')).toBe(true);
    expect(isTabularComputeQuestion('worum geht es in dieser datei?')).toBe(false);
  });

  it('isSheetFillRequest matches fill asks in their common German phrasings', () => {
    expect(isSheetFillRequest('füll mir bitte die vorlage aus')).toBe(true);
    expect(isSheetFillRequest('kannst du das formular ausfüllen?')).toBe(true);
    expect(isSheetFillRequest('trag die daten in die tabelle ein')).toBe(true);
    expect(isSheetFillRequest('bitte die werte eintragen')).toBe(true);
    expect(isSheetFillRequest('setz die zahlen ein')).toBe(true);
    expect(isSheetFillRequest('ergänze die fehlenden angaben')).toBe(true);
    expect(isSheetFillRequest('übertrage die werte aus dem angebot')).toBe(true);
    expect(isSheetFillRequest('bitte die tabelle vervollständigen')).toBe(true);
    expect(isSheetFillRequest('schreib die werte in die tabelle')).toBe(true);
    expect(isSheetFillRequest('trag bitte meinen namen und meine adresse ein')).toBe(true);
    expect(isSheetFillRequest('das muss noch ausgefüllt werden')).toBe(true);
  });

  it('isSheetFillRequest stays conservative — a miss is cheaper than a false fire', () => {
    // Writing prose ABOUT a table is not filling it in.
    expect(isSheetFillRequest('schreib einen text über die tabelle')).toBe(false);
    expect(isSheetFillRequest('schreib mir eine zusammenfassung')).toBe(false);
    // Accepted misses: too generic to claim without risking real false fires.
    // They fall back to the normal answer path, which is harmless.
    expect(isSheetFillRequest('mach die vorlage fertig')).toBe(false);
  });

  it('isSheetFillRequest ignores look-alikes that are not fill asks', () => {
    // 'füll' inside a compound noun that means the opposite of filling a form.
    expect(isSheetFillRequest('entferne die füllwörter aus dem text')).toBe(false);
    // Word-start binding: erfüllen/auffüllen and the -trag nouns must not match.
    expect(isSheetFillRequest('erfüllt die tabelle die anforderungen?')).toBe(false);
    expect(isSheetFillRequest('wie hoch ist der betrag im vertrag?')).toBe(false);
    expect(isSheetFillRequest('was steht im antrag?')).toBe(false);
    expect(isSheetFillRequest('worum geht es in dieser datei?')).toBe(false);
    // Visualization keeps its own intent even when phrased as "eintragen".
    expect(isSheetFillRequest('trag die werte in ein diagramm ein')).toBe(false);
  });

  it('routes a fill ask with a spreadsheet to compute, ahead of the aggregation rule', () => {
    // "trag die summe ein" matches BOTH heuristics — filling must win, so the
    // router picks openpyxl codegen instead of a read-only aggregation.
    expect(isSheetFillRequest('trag die summe unten ein')).toBe(true);
    const result = heuristicClassify('trag die summe unten ein', {
      hasTabularAttachment: true,
      hasSheetFile: true,
    });
    expect(result.intent).toBe('compute');
    expect(result.reasoning).toBe('Fill request with attached spreadsheet');
  });

  it('does not fill a table drawn from a PDF (live 14.12.2026, train tickets)', () => {
    // The tickets' tables arrive as CSVs, so the thread is tabular; „trag … ein"
    // is about the person's own form, not a file to write back into.
    const result = heuristicClassify(
      'iban trag ich selbst ein. mach bitte die abrechnung fertig.',
      {
        hasTabularAttachment: true,
        hasSheetFile: false,
      }
    );
    expect(result.intent).not.toBe('compute');
  });

  it('does not route a fill ask to compute without a spreadsheet attached', () => {
    const result = heuristicClassify('füll mir bitte die vorlage aus', {
      hasTabularAttachment: false,
    });
    expect(result.intent).not.toBe('compute');
  });

  it('isTabularComputeQuestion binds verbs to word starts (erzähl must not match zähl)', () => {
    expect(isTabularComputeQuestion('erzähl mir, worum es im angehängten pdf geht')).toBe(false);
    expect(isTabularComputeQuestion('zähle die einträge pro region')).toBe(true);
  });

  it('isTabularComputeQuestion covers superlative/analysis phrasings from the beta run', () => {
    // "am meisten" took the legacy path in beta and crashed with a NameError.
    expect(isTabularComputeQuestion('welcher verkäufer verkauft am meisten?')).toBe(true);
    expect(isTabularComputeQuestion('was ist das beste produkt?')).toBe(true);
    expect(isTabularComputeQuestion('finde ausreißer beim einzelpreis')).toBe(true);
    expect(isTabularComputeQuestion('prognostiziere den umsatz q1 2025')).toBe(true);
    // 'best…' must not fire inside 'Bestellung'.
    expect(isTabularComputeQuestion('zeige die bestellung von gestern')).toBe(false);
  });

  it('isTabularComputeQuestion leaves text-metric questions to the plain computeNode', () => {
    // Beta regression: character/word counting of pasted text was hijacked by
    // the run_python gate and produced a pointless df snippet.
    expect(isTabularComputeQuestion('wie viele zeichen sind das hier und wie viele wörter')).toBe(
      false
    );
    expect(isTabularComputeQuestion('zähl die wörter in diesem text')).toBe(false);
  });

  it('isTabularComputeQuestion leaves chart/visualization requests alone', () => {
    expect(isTabularComputeQuestion('erstelle ein balkendiagramm der umsätze pro monat')).toBe(
      false
    );
    expect(isTabularComputeQuestion('visualisiere die gewinne')).toBe(false);
  });

  it('detects image generation with high confidence', () => {
    const result = heuristicClassify('Erstelle ein Bild von einem grünen Baum');
    expect(result.intent).toBe('image');
    expect(result.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('detects explicit web search', () => {
    const result = heuristicClassify('Suche im Internet nach aktuellen Klimadaten');
    expect(result.intent).toBe('web');
    expect(result.confidence).toBeGreaterThanOrEqual(0.88);
  });

  it('detects explicit research request', () => {
    const result = heuristicClassify('Recherchiere zum Thema Energiewende');
    expect(result.intent).toBe('research');
    expect(result.confidence).toBeGreaterThanOrEqual(0.85);
  });

  it('detects party document queries', () => {
    const result = heuristicClassify('Was steht im Wahlprogramm der Grünen zum Klimaschutz?');
    expect(result.intent).toBe('search');
    // Medium-high confidence (0.82) — see classifierHeuristics.ts party-position branch
    expect(result.confidence).toBeGreaterThanOrEqual(0.8);
  });

  // #5136: `grüne\b` traf „Grünen" nie — die häufigste Form der Frage blieb `direct`.
  it.each(['Was sagen die Grünen zur Vermögensteuer?', 'Wie stehen die Grünen zur Wehrpflicht?'])(
    'detects a party-position question on the inflected party name: %s',
    (text) => {
      expect(heuristicClassify(text).intent).toBe('search');
    }
  );

  it('detects the lowercased party name before a preposition', () => {
    expect(heuristicClassify('was sagen die grünen zur vermögensteuer?').intent).toBe('search');
  });

  // Review an #5142: `grünen?` auf `m.lower` traf auch das Adjektiv.
  it.each([
    'Welche Pflege brauchen die grünen Blätter meiner Zimmerpflanze im Winter?',
    'Wo stelle ich die grünen Tonnen am besten auf?',
  ])('does not read the adjective „grünen" as the party: %s', (text) => {
    expect(heuristicClassify(text).reasoning).not.toBe('Question about party positions detected');
  });

  it('detects current events queries', () => {
    // "aktuell" is the exact lemma form; "Aktuelle" would fuzzy-match at lower confidence
    const result = heuristicClassify('Was ist aktuell in der Energiepolitik?');
    expect(result.intent).toBe('web');
    expect(result.confidence).toBeGreaterThanOrEqual(0.75);
  });

  it('scores a fact-based content type as produktion — below the accept threshold', () => {
    // 0.68: deliberately a HINT, not a verdict. "Pressemitteilung über X" names
    // a topic, not substance, so Tier 3.5 demotes it to `agentic` unless the
    // turn carries material of its own. The name changed with the split; the
    // score, and therefore the behaviour, did not.
    const result = heuristicClassify('Schreibe eine Pressemitteilung über den Kohleausstieg');
    expect(result.intent).toBe('produktion');
    expect(result.confidence).toBeGreaterThanOrEqual(0.7);
    expect(result.confidence).toBeLessThan(HEURISTIC_CONFIDENCE_THRESHOLD);
  });

  it('detects creative tasks without research need', () => {
    const result = heuristicClassify('Schreibe mir einen lustigen Slogan');
    expect(result.intent).toBe('produktion');
    expect(result.confidence).toBeGreaterThanOrEqual(0.7);
  });

  it('returns low confidence for unclear queries', () => {
    const result = heuristicClassify('Erzähl mir was über das Wetter morgen in Bonn');
    expect(result.confidence).toBeLessThan(0.85);
  });

  it('detects "Wer ist" queries as web', () => {
    const result = heuristicClassify('Wer ist Robert Habeck?');
    expect(result.intent).toBe('web');
    expect(result.confidence).toBeGreaterThanOrEqual(0.75);
  });
});

// ─── heuristicExtractFilters ────────────────────────────────────────────
//
// Der `extractFilters`-Block darüber ist mit seiner Funktion weg: er las das
// `filters`-Objekt der LLM-Stufe ein, die seit der Löschung niemand mehr fragt.
// Die Datums-Prüfung, die er nebenbei mitgetestet hat, sitzt jetzt in
// `relativeDates.ts` und wird dort geprüft — sie war hier ohnehin nur eine
// Validierung fremd gelieferter ISO-Strings, keine Erkennung.

describe('heuristicExtractFilters', () => {
  it('detects Pressemitteilung content type', () => {
    const result = heuristicExtractFilters('Pressemitteilungen zum Klimaschutz');
    expect(result?.content_type).toBe('presse');
  });

  it('detects Beschluss content type', () => {
    const result = heuristicExtractFilters('Beschlüsse der Grünen zur Energiewende');
    expect(result?.content_type).toBe('beschluss');
  });

  // #3712: `region` trägt kein Punkt in keiner Sammlung — der Filter leerte
  // jede Suche, auch `@thüringen`, deren Sammlung den LV schon selbst filtert.
  it('keeps a Landesverband name out of the filters', () => {
    expect(heuristicExtractFilters('Wie viele Beschlüsse gibt es in Thüringen?')).toEqual({
      content_type: 'beschluss',
    });
    expect(heuristicExtractFilters('Grüne in hamburg und ihre Position')).toBeNull();
  });

  it('detects Wahlprogramm content type', () => {
    const result = heuristicExtractFilters('Was steht im Wahlprogramm?');
    expect(result?.content_type).toBe('wahlprogramm');
  });

  it('detects Antrag content type', () => {
    const result = heuristicExtractFilters('Anträge zur Bildungspolitik');
    expect(result?.content_type).toBe('antrag');
  });

  it('returns null when no filters detected', () => {
    expect(heuristicExtractFilters('Was ist Klimaschutz?')).toBeNull();
  });
});

// ─── looksMultiTopic ──────────────────────────────────────────────────────

describe('looksMultiTopic', () => {
  it('detects multi-topic research query with "und"', () => {
    expect(looksMultiTopic('recherchiere nach alfter und nach wärmeförderung')).toBe(true);
  });

  it('detects multi-topic with different tasks implying different topics', () => {
    expect(
      looksMultiTopic('recherchiere klimaschutz und schreibe einen antrag zur verkehrswende')
    ).toBe(true);
  });

  it('returns false for single topic query', () => {
    expect(looksMultiTopic('recherchiere klimaschutz')).toBe(false);
  });

  it('returns false for short queries even with "und"', () => {
    expect(looksMultiTopic('Klima und Umwelt')).toBe(false);
  });

  it('detects multi-topic with longer natural language query', () => {
    expect(
      looksMultiTopic('Was sagen die Grünen zum Klimaschutz und zur Verkehrswende in Deutschland?')
    ).toBe(true);
  });

  it('returns false for greeting with "und"', () => {
    expect(looksMultiTopic('Hallo und danke')).toBe(false);
  });

  it('detects "sowie" conjunction', () => {
    expect(
      looksMultiTopic('recherchiere die Energiepolitik sowie die aktuelle Lage der Windkraft')
    ).toBe(true);
  });

  it('returns false when one side has only one word', () => {
    expect(looksMultiTopic('recherchiere und Umweltpolitik der Grünen in Bayern')).toBe(false);
  });
});

// ─── heuristicClassify: chart intent ─────────────────────────────────────

describe('heuristicClassify: chart intent', () => {
  it('detects "Erstelle ein Diagramm" as chart', () => {
    const result = heuristicClassify('Erstelle ein Diagramm über die Wahlergebnisse');
    expect(result.intent).toBe('chart');
  });

  it('detects "Balkendiagramm" as chart', () => {
    const result = heuristicClassify('Zeige mir ein Balkendiagramm der Umfragewerte');
    expect(result.intent).toBe('chart');
  });

  it('detects "Kreisdiagramm" as chart', () => {
    const result = heuristicClassify('Erstelle ein Kreisdiagramm mit den Sitzverteilungen');
    expect(result.intent).toBe('chart');
  });

  it('detects "Statistik" via fuzzy match', () => {
    const result = heuristicClassify('Visualisiere die Statistik als Chart');
    expect(result.intent).toBe('chart');
  });

  it('does not commit chart at high confidence on bare "Diagramm" mention', () => {
    // Fuzzy match still returns chart at 0.65, but pipeline only commits ≥0.85.
    // Below threshold the LLM gets consulted, which is the safe behavior.
    const result = heuristicClassify('Im Diagramm der Auswertung sehen wir steigende Zahlen');
    expect(result.confidence).toBeLessThan(HEURISTIC_CONFIDENCE_THRESHOLD);
  });

  it('does not commit chart at high confidence on questions about a chart', () => {
    const result = heuristicClassify('Erkläre mir bitte das Chart auf Seite drei');
    expect(result.confidence).toBeLessThan(HEURISTIC_CONFIDENCE_THRESHOLD);
  });
});

// ─── save_as_doc: heuristic detects explicit phrasing ──────────────
// save_as_doc has a clear explicit pattern ("als Dokument", "Dokument speichern"),
// so the heuristic handles the common phrasing. modify_doc/modify_board still
// require LLM context because they depend on @doc/@board mentions.

describe('heuristicClassify: doc/board action intents', () => {
  it('detects explicit save_as_doc phrasing', () => {
    const result = heuristicClassify('Speichere das als Dokument');
    expect(result.intent).toBe('save_as_doc');
  });

  it('does not trigger save_as_doc on bare "Dokument" mention without save action', () => {
    const result = heuristicClassify(
      'Schreib eine Pressemitteilung über das Dokument der Arbeitsgruppe'
    );
    expect(result.intent).not.toBe('save_as_doc');
  });

  it('does not trigger save_as_doc on "als Protokoll" without save action', () => {
    const result = heuristicClassify('Das Treffen gilt als Protokoll der Sitzung');
    expect(result.intent).not.toBe('save_as_doc');
  });

  it('does not trigger save_as_doc on questions about a document', () => {
    const result = heuristicClassify('Was steht im Dokument zur Klimapolitik?');
    expect(result.intent).not.toBe('save_as_doc');
  });

  it('does not heuristic-detect modify_doc (requires LLM + @doc)', () => {
    const result = heuristicClassify('Ändere den zweiten Absatz');
    expect(result.intent).not.toBe('modify_doc');
  });

  it('does not heuristic-detect modify_board (requires LLM + @board)', () => {
    const result = heuristicClassify('Füge eine neue Aufgabe hinzu');
    expect(result.intent).not.toBe('modify_board');
  });
});

describe('heuristicClassify: Social-Post-Auftrag ist ein Schreibauftrag', () => {
  // Das Verdikt hiess bis 08/2026 `social_post` und war ein Artefakt-Verdikt
  // mit eigener Karte. Es ist stillgelegt: ein Social-Post ist eine Textsorte,
  // die das Rezept schreibt, und `produktion` ist der Pfad dorthin. Was die
  // Regel WEITERHIN leistet, prüfen die Fälle darunter — sie hält den
  // Schreibauftrag von der Beispiel-Stöberei und von der Sharepic-Route fern.
  it('routes creation requests to produktion', () => {
    // 0.8 sits below HEURISTIC_CONFIDENCE_THRESHOLD by design: the primary
    // route is the classifier's dedicated Tier-2.5 branch; this heuristic is
    // the same-confidence successor of the old examples creation rule.
    const result = heuristicClassify('Erstelle einen Instagram-Post zu Tempo 30');
    expect(result.intent).toBe('produktion');
    expect(result.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('keeps example browsing on the examples intent', () => {
    const result = heuristicClassify('Zeig mir Beispiele für Instagram-Posts');
    expect(result.intent).toBe('examples');
  });

  it('creation with explicit "beispiel" wording stays examples', () => {
    const result = heuristicClassify('Erstelle einen Post nach dieser Vorlage als Beispiel');
    expect(result.intent).toBe('examples');
  });

  // Die alten Notausgänge „nur Text" / „ohne Text" sind gegenstandslos: ein
  // Post-Auftrag IST jetzt ein Textauftrag, und ein Sharepic gibt es nur auf
  // das Wort.
  it('"nur den Text" braucht keinen Notausgang — der Post IST der Text', () => {
    const result = heuristicClassify('Schreib mir nur den Text für einen Insta-Post zu Tempo 30');
    expect(result.intent).toBe('produktion');
  });

  it('"ohne Text" no longer conjures a sharepic', () => {
    const result = heuristicClassify('Erstelle einen Instagram-Post ohne Text zu Tempo 30');
    expect(result.intent).toBe('produktion');
  });

  it('explicit sharepic wording keeps the shipped sharepic flow (0.93 rule wins)', () => {
    const result = heuristicClassify('Erstelle ein Sharepic für Instagram zu Tempo 30');
    expect(result.intent).toBe('sharepic');
  });

  // ── The explicit-word rule (product decision, not a heuristic detail) ──
  // A sharepic is only produced when the user said so. These four cases are the
  // rule itself; if one of them flips, the rule is broken.
  it('a plain post ask does NOT become a sharepic', () => {
    expect(heuristicClassify('Schreib einen Instagram-Post zu Tempo 30').intent).toBe('produktion');
  });

  it('ein Post-Nomen behält den Schreibauftrag, auch wenn ein Sharepic mitgenannt ist', () => {
    // Die Grafik ist damit NICHT bestellt — sie ist ein eigener Auftrag
    // ("Sharepic zu …"). Der Text hat Vorfahrt, weil er benannt ist.
    expect(heuristicClassify('Schreib einen Instagram-Post mit Sharepic zu Tempo 30').intent).toBe(
      'produktion'
    );
  });

  it('"Grafik" and "Kachel" are not sharepic words', () => {
    // They mean a chart or a tile at least as often. Routing them to the
    // sharepic generator was the biggest source of unrequested sharepics.
    expect(heuristicClassify('Erstelle eine Grafik zur Windkraft').intent).not.toBe('sharepic');
    expect(heuristicClassify('Mach mir eine Kachel zur Kindergrundsicherung').intent).not.toBe(
      'sharepic'
    );
  });

  it('"Dreizeiler" is a sharepic word', () => {
    expect(heuristicClassify('Mach mir einen Dreizeiler zum Radverkehr').intent).toBe('sharepic');
  });

  it('"Post MIT Sharepic" bleibt der Textauftrag, nicht die Sharepic-Route', () => {
    const result = heuristicClassify('Erstelle einen Insta-Post mit Sharepic zu Tempo 30');
    expect(result.intent).toBe('produktion');
    expect(heuristicClassify('Schreib einen Post inkl. Sharepic zur Verkehrswende').intent).toBe(
      'produktion'
    );
  });
});

// ─── pasted reference material must not hijack noun-triggered intents ──────

describe('heuristicClassify: pasted material with social/sharepic nouns', () => {
  // Docs-page style paste: describes the product, mentions Sharepics/Instagram
  // with creation verbs nearby — exactly the text that hijacked classification.
  const pastedDocs =
    'Der Grünerator ist ein speziell für Bündnis 90/Die Grünen entwickeltes KI-Tool. ' +
    'Er erstellt Texte wie Pressemitteilungen, Social-Media-Beiträge und Anträge für kommunale Parlamente. ' +
    'Außerdem kann er Sharepics grünerieren und beim Erstellen von Untertiteln helfen. ' +
    'Wenn er einen Beitrag für Instagram oder eine Pressemitteilung erstellt, klingt dieser grün. ' +
    'Er hilft beim Erstellen von Untertiteln für Instagram Reels und kreiert Alt-Texte für Sharepics. ' +
    'Der Grünerator verwendet eine stark vereinfachte Benutzeroberfläche für alle Ehrenamtlichen.';

  it('"Sharepics" inside a long paste does not fast-path to sharepic', () => {
    const result = heuristicClassify(
      `Nun schreibe eine Produktvorstellung des Grünerators, die zu diesem Antrag passt, ohne ihn zu zitieren: ${pastedDocs}`
    );
    expect(result.intent).not.toBe('sharepic');
    expect(result.intent).not.toBe('social_post');
    expect(result.confidence).toBeLessThan(HEURISTIC_CONFIDENCE_THRESHOLD);
  });

  it('a genuine sharepic ask over a long paste defers to the LLM instead of misrouting', () => {
    const result = heuristicClassify(
      `Erstelle ein Sharepic zu folgendem Text: ${'Wort '.repeat(120)}`
    );
    expect(result.confidence).toBeLessThan(HEURISTIC_CONFIDENCE_THRESHOLD);
  });

  it('short sharepic asks keep the 0.93 fast path', () => {
    const result = heuristicClassify('Erstelle ein Sharepic zur Verkehrswende');
    expect(result.intent).toBe('sharepic');
    expect(result.confidence).toBeGreaterThanOrEqual(HEURISTIC_CONFIDENCE_THRESHOLD);
  });

  it('a creation verb far from a social noun is not a social_post ask (short message)', () => {
    const msg =
      'Schreibe eine Produktvorstellung dieses Werkzeugs. ' +
      'Es unterstützt Ehrenamtliche bei vielen Aufgaben im Alltag der Partei. '.repeat(3) +
      'Auch Instagram wird darin erwähnt.';
    expect(msg.length).toBeLessThanOrEqual(NOUN_TRIGGER_MAX_LENGTH);
    const result = heuristicClassify(msg);
    expect(result.intent).not.toBe('social_post');
  });
});

describe('heuristicClassify: pasted material must not hijack other fast paths', () => {
  const filler =
    'Der Ortsverband trifft sich jeden zweiten Donnerstag im Monat. Alle Mitglieder sind herzlich eingeladen, eigene Themen mitzubringen. '.repeat(
      4
    );

  const hijacks: Array<{ hijacked: string; msg: string }> = [
    {
      hijacked: 'image',
      msg: `Schreibe eine Produktvorstellung auf Basis dieses Textes: Das Tool erstellt jede Grafik automatisch im Corporate Design. ${filler}`,
    },
    {
      hijacked: 'chart',
      msg: `Schreibe einen Artikel auf Basis dieses Berichts: Das Diagramm zeigt einen deutlichen Anstieg der Mitgliederzahlen seit 2024. ${filler}`,
    },
    {
      hijacked: 'artifact',
      msg: `Schreibe eine Produktvorstellung zu diesem Verein: Die Website des Vereins bietet viele Informationen über die Arbeit vor Ort. ${filler}`,
    },
    {
      hijacked: 'save_as_doc',
      msg: `Was haltet ihr von diesen Aufgaben: Anna wird das Protokoll erstellen und an alle verschicken. ${filler}`,
    },
    {
      hijacked: 'create_presentation',
      msg: `Gib mir Feedback zu diesen Sitzungsnotizen: Max erstellt die Präsentation für den Parteitag am Samstag. ${filler}`,
    },
    {
      hijacked: 'summary',
      msg: `Schreibe einen Tweet dazu: Eine Zusammenfassung des Beschlusses findet ihr auf unserer Seite. ${filler}`,
    },
    {
      hijacked: 'web',
      msg: `Schreibe eine Anleitung auf Basis dieses Entwurfs: Suche im Internet nach dem Begriff und vergleiche die Ergebnisse. ${filler}`,
    },
    {
      hijacked: 'research',
      msg: `Schreibe eine Anleitung auf Basis dieser Tipps: Recherchiere vor jedem Beitrag die Faktenlage und nenne Quellen. ${filler}`,
    },
  ];

  it.each(hijacks)('paste keywords do not fast-path to $hijacked', ({ hijacked, msg }) => {
    const result = heuristicClassify(msg);
    expect(result.intent).not.toBe(hijacked);
    expect(result.confidence).toBeLessThan(HEURISTIC_CONFIDENCE_THRESHOLD);
  });

  it('short creation asks keep their fast paths', () => {
    expect(heuristicClassify('Erstelle ein Balkendiagramm der Wahlergebnisse 2025').intent).toBe(
      'chart'
    );
    expect(heuristicClassify('Generiere ein Bild von einem Windpark im Sonnenaufgang').intent).toBe(
      'image'
    );
    expect(heuristicClassify('Speichere das als Dokument').intent).toBe('save_as_doc');
    expect(heuristicClassify('Erstelle eine Präsentation über die Verkehrswende').intent).toBe(
      'create_presentation'
    );
  });

  it('compute keeps its fast path over long pastes (word counting IS the use case)', () => {
    const result = heuristicClassify(`Wie viele Wörter hat dieser Text: ${filler}`);
    expect(result.intent).toBe('compute');
    expect(result.confidence).toBeGreaterThanOrEqual(HEURISTIC_CONFIDENCE_THRESHOLD);
  });

  // Both directions of the same live miss on 03.08.2026: the turn that WAS
  // arithmetic missed compute and went to the loop, the turn that only talked
  // about calculating hit it and produced `operation=unsupported`.
  it('reads a percentage change as arithmetic', () => {
    expect(
      heuristicClassify('Erhöhe das Schulungsbudget pro Standort um 10 % und nenne die Differenz')
        .intent
    ).toBe('compute');
  });

  it('does not read "bevor du rechnest" as an order to calculate', () => {
    expect(
      heuristicClassify('Stelle genau eine notwendige Rückfrage, bevor du rechnest.').intent
    ).not.toBe('compute');
    expect(heuristicClassify('Berechne die Summe der drei Posten').intent).toBe('compute');
  });

  it('"teile das mit …" inside a long paste does not fast-path to share_doc', () => {
    const result = heuristicClassify(
      `Fasse das zusammen: Bitte teile das mit euren Ortsverbänden und meldet euch bei Fragen. ${filler}`
    );
    expect(result.intent).not.toBe('share_doc');
    expect(result.confidence).toBeLessThan(HEURISTIC_CONFIDENCE_THRESHOLD);
  });

  it('short share asks keep the share_doc fast path', () => {
    expect(heuristicClassify('Teile das mit der AG Umwelt').intent).toBe('share_doc');
  });
});

describe('heuristicClassify: greeting rule needs a word boundary', () => {
  it('"Hier …" / "Hilfe …" are not greetings (^hi matched without \\b)', () => {
    const hier = heuristicClassify(
      'Hier der Text für morgen, mach daraus bitte einen Instagram-Post'
    );
    expect(hier.reasoning).not.toBe('Greeting detected');
    expect(hier.intent).toBe('produktion');
    const hilfe = heuristicClassify(
      'Hilfe, wie erstelle ich ein Sharepic für unseren Ortsverband?'
    );
    expect(hilfe.reasoning).not.toBe('Greeting detected');
  });

  it('real greetings keep the fast path', () => {
    expect(heuristicClassify('Hallo, wie geht es dir?').intent).toBe('greeting');
    expect(heuristicClassify('Hi! Kannst du mir helfen?').intent).toBe('greeting');
    expect(heuristicClassify('Danke dir, das passt so!').intent).toBe('greeting');
  });
});

describe('heuristicClassify: unit conversion needs a target unit', () => {
  it('genuine conversions still route to compute', () => {
    expect(heuristicClassify('5 km in Meilen').intent).toBe('compute');
    expect(heuristicClassify('2 std in minuten bitte').intent).toBe('compute');
  });

  it('umlaut units work despite ASCII-only \\b ("5 Fuß in Meter")', () => {
    expect(heuristicClassify('5 Fuß in Meter').intent).toBe('compute');
    expect(heuristicClassify('5 fuss in meter').intent).toBe('compute');
  });

  it('plural/English target units convert ("10 kg in lbs", "5 km in miles")', () => {
    expect(heuristicClassify('10 kg in lbs').intent).toBe('compute');
    expect(heuristicClassify('5 km in miles').intent).toBe('compute');
  });

  it('the same unit on both sides is prose, not a conversion', () => {
    const result = heuristicClassify(
      'Schreibe einen Beitrag zur Klimakrise: 2 Grad Erwärmung, gemessen in Grad Celsius, sind zu viel'
    );
    expect(result.intent).not.toBe('compute');
  });

  it('"Tempo 30 in der Innenstadt … als …" is a post, not a conversion', () => {
    const result = heuristicClassify(
      'Erstelle einen Post zu Tempo 30 in der Innenstadt als Beitrag für unsere Kampagne'
    );
    expect(result.intent).toBe('produktion');
  });

  it('"35 °C in Berlin" is not a conversion', () => {
    const result = heuristicClassify(
      'Schreib einen Post zur Hitzewelle: gestern 35 °C in Berlin, wir fordern mehr Stadtgrün'
    );
    expect(result.intent).not.toBe('compute');
  });

  it('"500 m in wenigen Minuten" is not a conversion', () => {
    const result = heuristicClassify(
      'Schreib einen Beitrag über den neuen Radweg: 500 m in wenigen Minuten, sicher für alle'
    );
    expect(result.intent).not.toBe('compute');
  });
});

describe('nounNearCreateVerb', () => {
  const noun = /\b(instagram)\b/i;

  it('true when verb and noun sit close together', () => {
    expect(nounNearCreateVerb('erstelle einen instagram-post zu tempo 30', noun)).toBe(true);
  });

  it('false when the noun sits far from the verb', () => {
    const text = `schreibe eine produktvorstellung. ${'wort '.repeat(40)}instagram ist eine plattform`;
    expect(nounNearCreateVerb(text, noun)).toBe(false);
  });

  it('false without a creation verb', () => {
    expect(nounNearCreateVerb('instagram ist eine plattform', noun)).toBe(false);
  });
});

describe('detectSocialPlatform', () => {
  it('detects the four platforms', () => {
    expect(detectSocialPlatform('ein insta-post bitte')).toBe('instagram');
    expect(detectSocialPlatform('was für facebook')).toBe('facebook');
    expect(detectSocialPlatform('einen tweet dazu')).toBe('twitter');
    expect(detectSocialPlatform('für linkedin formulieren')).toBe('linkedin');
  });

  it('maps mastodon/bluesky to the twitter budget', () => {
    expect(detectSocialPlatform('post für mastodon')).toBe('twitter');
    expect(detectSocialPlatform('bluesky post')).toBe('twitter');
  });

  it('returns null when no platform is named', () => {
    expect(detectSocialPlatform('social media post zur verkehrswende')).toBe(null);
  });
});

// ─── fast-path hardening (negation / meta-question / quote / greeting) ─────
describe('heuristicClassify – fast-path hardening', () => {
  const below = (r: { confidence: number }) => r.confidence < HEURISTIC_CONFIDENCE_THRESHOLD;

  it('does not route a negated Sharepic ask to sharepic', () => {
    const r = heuristicClassify('Ich will KEIN Sharepic, nur den reinen Text zur Wahlkampagne');
    expect(r.intent).not.toBe('sharepic');
  });
  it('does not route a Sharepic meta-question to sharepic', () => {
    const r = heuristicClassify('Was macht ein gutes Sharepic aus?');
    expect(r.intent).not.toBe('sharepic');
    expect(below(r)).toBe(true);
  });
  it('does not route a quoted Sharepic mention to sharepic', () => {
    const r = heuristicClassify(
      'Mein Kollege meinte: „Erstell doch einfach ein Sharepic dazu" — was hältst du davon?'
    );
    expect(r.intent).not.toBe('sharepic');
  });
  it('does not route a negated Grafik ask to image (window-swallowed negation)', () => {
    const r = heuristicClassify('Mach daraus bitte KEINE Grafik, beschreib es nur in Worten');
    expect(r.intent).not.toBe('image');
  });
  it('greeting prefix does not swallow a substantive question', () => {
    const r = heuristicClassify('Hallo! Wie hat die CDU zur Frauenquote abgestimmt?');
    expect(r.reasoning).not.toBe('Greeting detected');
    expect(below(r)).toBe(true);
  });
  it('routes an explicit table-creation ask to create_sheet', () => {
    const r = heuristicClassify('Erstell mir eine Tabelle mit den Infostand-Terminen');
    expect(r.intent).toBe('create_sheet');
    expect(r.confidence).toBeGreaterThanOrEqual(0.9);
  });
  it('routes a separable-verb summary ask deterministically to summary', () => {
    const r = heuristicClassify('Fass die wichtigsten Argumente aus der Debatte zusammen');
    expect(r.intent).toBe('summary');
    expect(r.confidence).toBeGreaterThanOrEqual(0.85);
  });

  // must-not-regress: legitimate generation asks still fast-path
  it('keeps plain generation asks on their fast paths', () => {
    expect(heuristicClassify('Erstelle ein Sharepic zur Verkehrswende').intent).toBe('sharepic');
    expect(heuristicClassify('Erstelle ein Bild von einem grünen Baum').intent).toBe('image');
    expect(heuristicClassify('Erstelle ein Diagramm über die Wahlergebnisse').intent).toBe('chart');
    expect(heuristicClassify('Zeige mir ein Balkendiagramm der Umfragewerte').intent).toBe('chart');
    expect(heuristicClassify('Erstelle eine Präsentation über kommunale Wärmeplanung').intent).toBe(
      'create_presentation'
    );
    expect(
      heuristicClassify('Hallo, erstell mir bitte ein Sharepic zur Verkehrswende').intent
    ).toBe('sharepic');
  });
  it('keeps pure greetings and small-talk as greeting@0.95', () => {
    for (const q of [
      'Hallo, wie geht es dir?',
      'Hi! Kannst du mir helfen?',
      'Danke dir, das passt so!',
    ]) {
      const r = heuristicClassify(q);
      expect(r.intent).toBe('greeting');
      expect(r.reasoning).toBe('Greeting detected');
    }
  });
  it('keeps chart over "aus der Tabelle" and compute over "berechne die Tabelle"', () => {
    expect(heuristicClassify('erstell ein Diagramm aus der Tabelle').intent).toBe('chart');
    expect(
      heuristicClassify('berechne die Summe in der Tabelle', { hasTabularAttachment: true }).intent
    ).toBe('compute');
  });
  it('does not create a sheet when negated', () => {
    expect(heuristicClassify('Mach daraus bitte keine Tabelle').intent).not.toBe('create_sheet');
  });
  it('keeps a table whose columns are written out with pipes in the answer', () => {
    // Live 03.08.2026: this produced a spreadsheet card, so the nine rows the
    // person asked to READ never appeared in the chat.
    expect(
      heuristicClassify(
        'Erstelle eine Tabelle mit genau neun Zeilen: Nr. | PASS/FAIL | kürzester konkreter Grund'
      ).intent
    ).not.toBe('create_sheet');
    expect(
      heuristicClassify(
        'Gib zuerst eine Tabelle mit den Spalten Thema | Aussage A | Aussage B | Status'
      ).intent
    ).not.toBe('create_sheet');
    // Unchanged without pipes: still a spreadsheet ask.
    expect(heuristicClassify('Erstell mir eine Tabelle mit den Infostand-Terminen').intent).toBe(
      'create_sheet'
    );
  });
});

// ─── chat_history: reel recall ────────────────────────────────────────────

describe('CHAT_HISTORY_KEYWORDS: reels', () => {
  it.each([
    'Such mein Reel zum Thema Windkraft',
    'In welchem Video habe ich über Mieten gesprochen?',
    'Welches Reel passt zu Klimageld?',
    'Zeig mir meine Reels',
    'Das Video über Radwege — schreib mir eine Caption dazu',
  ])('matches reel recall phrasing: %s', (text) => {
    expect(CHAT_HISTORY_KEYWORDS.test(text)).toBe(true);
  });

  it.each([
    'Erstelle ein Reel aus diesem Video',
    'Mach die Untertitel größer',
    'Wie funktioniert der Reel-Grünerator?',
    'Was fordern die Grünen zur Videoüberwachung?',
  ])('does not hijack non-recall phrasing: %s', (text) => {
    expect(CHAT_HISTORY_KEYWORDS.test(text)).toBe(false);
  });

  // Die beiden Fälle darunter prüften eine VERTEIDIGENDE Nachbesserung: der
  // Parser der LLM-Stufe hob ein `direct` auf `chat_history`, wenn der Text
  // erkennbar auf eigene Inhalte zeigte. Parser und Stufe sind weg, und die
  // Aufgabe liegt jetzt eine Ebene früher — bei `CHAT_HISTORY_DIRECT`, dem
  // Präzisionsmuster hinter der Direktroute (Tier 3.4). Dieselbe Aussage, an
  // der Stelle geprüft, an der sie heute entschieden wird.
  // Seit #3913 gehört die Reel-Suche dem Loop (`find_content`/`media`), nicht
  // der Chat-Erinnerung: die durchsucht nur vergangene Threads.
  it('leaves a reel search to the loop', () => {
    expect(
      CHAT_HISTORY_DIRECT.test('Such mein Reel zum Thema Windkraft und schreib eine Caption')
    ).toBe(false);
  });

  it('leaves reel creation alone', () => {
    expect(CHAT_HISTORY_DIRECT.test('Erstelle ein Reel aus diesem Video')).toBe(false);
  });
});
