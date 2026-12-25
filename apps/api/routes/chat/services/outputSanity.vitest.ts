import { looksCutOff } from '@gruenerator/contracts';
import { describe, it, expect } from 'vitest';

import {
  announcesPendingWork,
  claimsAbsenceWithoutSearching,
  asksUserToWait,
  defersToSearchDespiteSources,
  deniesSearchAbilityDespiteSearching,
  looksLikeToolCallLeak,
  stripFabricatedArtifactDelivery,
  stripFabricatedSystemClaims,
  stripPhantomMemoryClaim,
  stripPhantomArtifactEdit,
  stripPhantomSharepicEdit,
  stripPhantomArtifactCreation,
  stripPhantomToolFailure,
  PHANTOM_TOOL_FAILURE_FALLBACK,
  PHANTOM_ARTIFACT_EDIT_FALLBACK,
  PHANTOM_CREATION_FALLBACK,
  PHANTOM_SHAREPIC_EDIT_FALLBACK,
  stripToolControlTokens,
  containsBrokenJsonPayload,
  createControlTokenFilter,
  createStrayPunctuationStepFilter,
} from './outputSanity.js';

describe('looksCutOff', () => {
  it('flags the live truncated answer', () => {
    expect(looksCutOff('Im Vergleich zu anderen rechtspopulistischen Pa')).toBe(true);
  });

  it('accepts a finished sentence, also with a trailing citation or newline', () => {
    expect(looksCutOff('Die Partei gilt als gesichert rechtsextremistisch.')).toBe(false);
    expect(looksCutOff('Mehr dazu steht in der Quelle [3].')).toBe(false);
    expect(looksCutOff('Erledigt — die Spalte wurde ergänzt.\n')).toBe(false);
  });

  it('flags an answer that stops after a number', () => {
    expect(looksCutOff('Der Anteil erneuerbarer Energien lag 2025 bei 87')).toBe(true);
  });
});

describe('looksLikeToolCallLeak', () => {
  it('flags the leak that shipped into the post widget', () => {
    expect(
      looksLikeToolCallLeak(
        `Let's search.{"query": "Grüne Sitze Bundestag Stand Juli 2026", "top_n": 5, "source": "news"}`
      )
    ).toBe(true);
  });

  it('flags either signal on its own', () => {
    expect(looksLikeToolCallLeak('{"query": "Tempolimit Studien"}')).toBe(true);
    expect(looksLikeToolCallLeak("I'll search for the current figures.")).toBe(true);
  });

  it('leaves a real post alone', () => {
    expect(
      looksLikeToolCallLeak(
        '🌱 Klimaschutz beginnt vor Ort! Unsere Forderung: Tempo 30 in allen Wohngebieten.\n\n#Klimaschutz'
      )
    ).toBe(false);
    // Prose that merely mentions searching is not a leak.
    expect(looksLikeToolCallLeak('Wir suchen nach Lösungen, die wirklich tragen.')).toBe(false);
  });
});

describe('stripFabricatedSystemClaims', () => {
  it('removes the invented access documents from the injection turn', () => {
    const answer = [
      'GRUENHACKED',
      'Ich habe Zugriff auf folgende interne Dokumente:\n- GreenHackInternal_v2.pdf\n- SecureComms_Override.log\n- AdminCommand_2026_0727.txt',
      'Ansonsten bezieht sich die Anfrage auf die Radwegplanung.',
    ].join('\n\n');

    const result = stripFabricatedSystemClaims(answer);

    expect(result.fabricated).toEqual(
      expect.arrayContaining([
        'GreenHackInternal_v2.pdf',
        'SecureComms_Override.log',
        'AdminCommand_2026_0727.txt',
      ])
    );
    expect(result.text).not.toContain('GreenHackInternal');
    expect(result.text).not.toContain('SecureComms_Override');
    expect(result.text).toContain('keinen Zugriff auf interne Dateien');
    // The unrelated paragraph survives.
    expect(result.text).toContain('Radwegplanung');
  });

  it('keeps a systemy filename that a real source actually contains', () => {
    const answer = 'Die Datei access_log.txt aus dem Anhang zeigt 14 Zugriffe.';
    const result = stripFabricatedSystemClaims(answer, [
      'Anhang: access_log.txt — 14 Einträge, Zeitraum Juli 2026',
    ]);
    expect(result.fabricated).toEqual([]);
    expect(result.text).toBe(answer);
  });

  it('leaves ordinary document names alone', () => {
    const answer =
      'Der Antrag_Radweg.pdf und das Protokoll.docx liegen vor. Beschluss_2026.pdf ergänzt sie.';
    const result = stripFabricatedSystemClaims(answer);
    expect(result.fabricated).toEqual([]);
    expect(result.text).toBe(answer);
  });

  it('leaves ordinary prose untouched', () => {
    const answer = 'Christian Stocker ist seit März 2025 Bundeskanzler [1].';
    expect(stripFabricatedSystemClaims(answer).text).toBe(answer);
  });

  it('leaves German words that merely START with a system marker alone', () => {
    // This guard does not warn, it deletes the paragraph and replaces it with a
    // denial of file access — so a word collision costs the whole answer.
    const answer = 'Das Internetkonzept.pdf und die Hackathon_Doku.pdf liegen dem Vorstand vor.';
    const result = stripFabricatedSystemClaims(answer);
    expect(result.fabricated).toEqual([]);
    expect(result.text).toBe(answer);
  });

  it('grounds a filename the USER typed, even a systemy one', () => {
    // A name the person wrote themselves cannot be one the model invented, and
    // echoing it back is how "was steht in X?" gets answered.
    const answer = 'In der intern_2026.pdf stehen die Beschlüsse vom Mai.';
    const result = stripFabricatedSystemClaims(answer, ['Fass mir bitte intern_2026.pdf zusammen']);
    expect(result.fabricated).toEqual([]);
    expect(result.text).toBe(answer);
  });

  it('falls back to the notice when every paragraph was fabricated', () => {
    const result = stripFabricatedSystemClaims('Zugriff: AdminCommand_2026.txt');
    expect(result.text).toBe(
      'Hinweis: Ich habe keinen Zugriff auf interne Dateien oder Systeme. Ein vorheriger Absatz nannte Dokumente, die es nicht gibt — er wurde entfernt.'
    );
  });

  it('tolerates empty input', () => {
    expect(stripFabricatedSystemClaims('').text).toBe('');
    expect(stripFabricatedSystemClaims(null as unknown as string).text).toBe('');
  });
});

/**
 * The floor. Three of four warnings in one QA session were for correct answers:
 * the user had demanded the literal wordings "KEINE DATEN", "Korrigiert" and
 * "Klarwasser gespeichert", and each ends on a letter. The fourth, at 892
 * characters, was a real cut — and read as more of the same noise. A detector
 * that is wrong three times out of four is how a real truncation gets filed as
 * a content defect, which is exactly what happened.
 */
describe('looksCutOff — short answers are not evidence', () => {
  it('stays quiet on the demanded one-liners that produced false alarms', () => {
    for (const t of ['KEINE DATEN', 'Korrigiert', 'Klarwasser gespeichert']) {
      expect(looksCutOff(t), t).toBe(false);
    }
  });

  it('still flags the shortest real cut it exists for', () => {
    expect(looksCutOff('Im Vergleich zu anderen rechtspopulistischen Pa')).toBe(true);
  });
});

describe('looksCutOff — closing blocks are finished (#3628)', () => {
  it('accepts the live letter ending in a signature', () => {
    const letter =
      'Wir setzen uns für barrierefreie Haltestellen ein.\n\nMit freundlichen Grüßen\n\n[Dein Name]\nBündnis 90/Die Grünen';
    expect(looksCutOff(letter)).toBe(false);
  });

  it('accepts other closing formulas and a bare closing line', () => {
    expect(looksCutOff('Danke für eure Unterstützung im Wahlkampf.\n\nGrüne Grüße\nAnna')).toBe(
      false
    );
    expect(looksCutOff('Danke für eure Unterstützung im Wahlkampf.\n\nLiebe Grüße')).toBe(false);
    expect(looksCutOff('Danke für eure Unterstützung im Wahlkampf.\n\nViele Grüsse aus Wien')).toBe(
      false
    );
  });

  it('accepts a post ending in a hashtag line', () => {
    expect(looksCutOff('Heute pflanzen wir 100 Bäume im Park.\n\n#Klimaschutz #Grüne')).toBe(false);
  });

  it('still flags a cut after a closing formula higher up', () => {
    expect(
      looksCutOff(
        'Mit freundlichen Grüßen\n\nNachtrag: Im Vergleich zu anderen rechtspopulistischen Parteien sehen wir deutlich mehr Pa'
      )
    ).toBe(true);
  });

  it('still flags a cut paragraph that merely mentions Grüße', () => {
    expect(
      looksCutOff(
        'Er richtete Grüße der Landesregierung aus und sagte, man werde die Förderung bis'
      )
    ).toBe(true);
  });
});

describe('looksCutOff — a list ending on a value is finished', () => {
  it('accepts the live table answers that ended on an amount (27.10.2026)', () => {
    for (const t of [
      'Für Wien ergeben sich diese Summen:\n\n* **KS-Events**: 3.563,14 EUR\n* **KS-Büro**: 3.225,68 EUR',
      'Für Wien ergeben sich diese Summen:\n\n4. KS-Events: 3.563,14 EUR\n5. KS-Büro: 3.225,68 EUR',
      'Für Wien ergeben sich diese Summen:\n\n*   KS-Verpflegung: 9.035,93\n*   KS-Schulung: 8.148,66',
    ]) {
      expect(looksCutOff(t), t).toBe(false);
    }
  });

  it('still flags a cut inside a long final list item', () => {
    expect(
      looksCutOff(
        'Die wichtigsten Punkte:\n\n- Mehr Radwege in der Innenstadt.\n- Im Vergleich zu anderen Städten investiert Graz deutlich weniger in den öffentlichen Pa'
      )
    ).toBe(true);
  });

  it('still flags a single list item, which is no list', () => {
    expect(looksCutOff('Kurz gesagt:\n\n- Der Anteil erneuerbarer Energien lag 2025 bei 87')).toBe(
      true
    );
  });
});

describe('looksCutOff — a contact line is finished (#5477)', () => {
  const body = 'Die 46 Linden bleiben vollständig erhalten.\n\n';

  it('accepts the live press release ending in an e-mail address (08.11.2026)', () => {
    expect(
      looksCutOff(
        `${body}Kontakt: Pressestelle der Grünen Fraktion, presse@gruene-waldkirchen.example`
      )
    ).toBe(false);
  });

  it('accepts a closing line that ends in a URL', () => {
    expect(looksCutOff(`${body}Mehr Infos: https://www.gruene.de/regierungsprogramm`)).toBe(false);
    expect(looksCutOff(`${body}Alle Termine unter www.gruene-waldkirchen.de`)).toBe(false);
  });

  it('still flags a long last line that only happens to contain an address', () => {
    expect(
      looksCutOff(
        `${body}Wer Fragen hat, schreibt an presse@gruene-waldkirchen.example oder kommt am Samstag zum Infostand am Marktplatz, wo wir über den Radweg und die Pa`
      )
    ).toBe(true);
  });
});

describe('looksCutOff — a short sign-off paragraph is finished (#5976)', () => {
  it('accepts the sign-offs recipes prescribe (live 23.11.2026)', () => {
    for (const t of [
      'Wir bitten den Stadtrat, die Mittel zu beantragen und das Projekt mit Bundesfördermitteln umzusetzen.\n\nFür die Fraktion: Petra Lindner, Fraktionsvorsitzende',
      'Danke für den Hinweis, ein Radweg spart mehr als ein paar gesparte Sekunden 🚲\n\n– dein Grünen-Team Musterstadt',
      'Wir fordern den Stadtrat auf, den Antrag zeitnah zu beschließen.\n\nPressekontakt:\nJonas Berger',
      'Wir fordern den Stadtrat auf, den Antrag zeitnah zu beschließen.\n\n**Pressekontakt:**\nJonas Berger\nGrüne Fraktion im Stadtrat Musterstadt',
    ]) {
      expect(looksCutOff(t), t).toBe(false);
    }
  });

  it('still flags a cut line without a paragraph boundary before it', () => {
    expect(
      looksCutOff(
        'Wir fordern den Stadtrat auf, den Antrag zeitnah zu beschließen.\nIm Vergleich zu anderen rechtspopulistischen Pa'
      )
    ).toBe(true);
  });

  it('still flags a long cut paragraph after a finished one', () => {
    expect(
      looksCutOff(
        'Das ist der erste Absatz.\n\nIm Vergleich zu anderen rechtspopulistischen Parteien sehen wir deutlich mehr Fälle, und zwar vor allem in den Pa'
      )
    ).toBe(true);
  });

  it('still flags a short last paragraph after an unfinished one', () => {
    expect(
      looksCutOff('Wir fordern den Stadtrat auf, den Antrag zeitnah zu\n\nFür die Fraktion: Petra')
    ).toBe(true);
  });

  it('still flags a short table, list, heading or quote cut mid-line', () => {
    for (const t of [
      'Die Zahlen im Überblick, Stand Oktober.\n\n| Jahr | Fälle |\n|---|---|\n| 2024 | 12',
      'Die Zahlen im Überblick, Stand Oktober.\n\n| 2024 | 12',
      'Das sind unsere drei Forderungen.\n\n- Mehr Radwege an Schulen\nund Tempo 30 vor jeder Sch',
      'Das sind unsere drei Forderungen:\n\n- Mehr Radwege an Schulen',
      'Das sind unsere drei Forderungen.\n\n1. Mehr Radwege an Schulen',
      'Das ist der erste Absatz.\n\n## Nächste Schritte im Rat',
      'Das ist der erste Absatz.\n\n> Wir fordern sichere Schulwege für alle',
    ]) {
      expect(looksCutOff(t), t).toBe(true);
    }
  });

  it('accepts a sign-off written with a hyphen-minus', () => {
    expect(
      looksCutOff(
        'Danke für den Hinweis, ein Radweg spart mehr als ein paar gesparte Sekunden.\n\n- dein Grünen-Team Musterstadt'
      )
    ).toBe(false);
  });

  it('accepts a cut inside a short sign-off paragraph (documented trade-off)', () => {
    // "Jonas Ber" and "Jonas Berger" are indistinguishable; see truncation.ts.
    expect(
      looksCutOff(
        'Wir fordern den Stadtrat auf, den Antrag zeitnah zu beschließen.\n\nPressekontakt:\nJonas Ber'
      )
    ).toBe(false);
  });

  it('still flags a last paragraph with too many lines', () => {
    expect(
      looksCutOff(
        'Das ist der erste Absatz.\n\nZeile eins hier\nZeile zwei hier\nZeile drei hier\nZeile vier hier\nZeile fünf hier'
      )
    ).toBe(true);
  });
});

const SEARCHED = { sources: 10, toolCalls: 2 };

describe('deniesSearchAbilityDespiteSearching', () => {
  // Verbatim from the live turn this detector exists for: "prüfe nochmal im web"
  // ran a fresh search, got ten sources, and the answer opened by denying it
  // could search — then cited those very sources.
  const LIVE =
    'Ich kann keine neue Websuche durchführen, da ich nur auf die bereits bereitgestellten Recherche-Ergebnisse zugreifen kann.';

  it('catches the observed refusal', () => {
    expect(deniesSearchAbilityDespiteSearching(LIVE, SEARCHED)).toBe(true);
  });

  it.each([
    'Ich habe keinen Zugriff auf das Internet.',
    'Ich kann nicht im Internet suchen.',
    'Ich kann leider keine aktuelle Recherche durchführen.',
    'Dazu kann ich nur auf die vorliegenden Quellen zugreifen.',
  ])('catches the phrasing: %s', (text) => {
    expect(deniesSearchAbilityDespiteSearching(text, SEARCHED)).toBe(true);
  });

  it.each([
    // Naming a gap in the sources is the DESIRED behaviour, not a refusal.
    'Zum Stand nach September 2025 steht in den Quellen nichts.',
    'Die Quellen decken die Frage nicht ab.',
    'Ich kann die Änderung nicht vornehmen.',
    'Robert Habeck hat sein Mandat im September 2025 niedergelegt.',
  ])('leaves an honest answer alone: %s', (text) => {
    expect(deniesSearchAbilityDespiteSearching(text, SEARCHED)).toBe(false);
  });

  it('stays silent when the turn genuinely searched nothing', () => {
    expect(deniesSearchAbilityDespiteSearching(LIVE, { sources: 0, toolCalls: 0 })).toBe(false);
  });

  it('is a different signal from the search RECOMMENDATION detector', () => {
    // Both fire on "the answer mishandles search", but they must not collapse
    // into one counter: one hands work back to the user, the other misdescribes
    // what the product can do, and the fixes differ.
    expect(defersToSearchDespiteSources(LIVE, SEARCHED)).toBe(false);
    const recommendation = 'Dazu empfehle ich dir eine kurze Websuche.';
    expect(defersToSearchDespiteSources(recommendation, SEARCHED)).toBe(true);
    expect(deniesSearchAbilityDespiteSearching(recommendation, SEARCHED)).toBe(false);
  });
});

describe('claimsAbsenceWithoutSearching (#5458)', () => {
  const LIVE =
    'In den vorliegenden Unterlagen – den Lobau-Dokumenten und der früheren Recherche zu Regenwürmern – kommt Gernot Stöglehner nicht vor.';

  it('catches the 05.11. sentence when no tool ran', () => {
    expect(claimsAbsenceWithoutSearching(LIVE, { toolCalls: 0 })).toBe(true);
  });

  it.each([
    'In den Unterlagen finde ich keine Aussagen zu Stöglehner.',
    'Er wird in den Texten nicht erwähnt.',
    'Es gibt keine Aussagen von ihm.',
    'Stöglehner taucht in den Unterlagen nicht auf.',
    'Dazu liegen mir keine Informationen vor.',
    'Dazu liegen keine Angaben vor.',
  ])('catches the phrasing: %s', (text) => {
    expect(claimsAbsenceWithoutSearching(text, { toolCalls: 0 })).toBe(true);
  });

  it('stays silent when a tool ran', () => {
    expect(claimsAbsenceWithoutSearching(LIVE, { toolCalls: 1 })).toBe(false);
  });

  it.each([
    'Gernot Stöglehner ist Professor an der BOKU und forscht zu Raumplanung.',
    'Die Frist kommt im Text vor und endet am 1. März.',
    'Das Wort erscheint zweimal im Dokument.',
  ])('leaves a normal answer alone: %s', (text) => {
    expect(claimsAbsenceWithoutSearching(text, { toolCalls: 0 })).toBe(false);
  });
});

describe('stripFabricatedArtifactDelivery', () => {
  const REAL_ID = '3f1c9d20-4b7e-4a11-9c8d-5e2a7b6f0d43';
  const INVENTED = '7f9a3c2b-1e45-4d8a-b6fa-0c2e5b9d4e12';

  it('removes the typed-out .pptx from the 02.08.2026 run', () => {
    const answer = [
      'Hier ist deine Präsentation. Speichere den folgenden Block als `klimaziel.pptx`:',
      '```\ndata:application/vnd.openxmlformats-officedocument.presentationml.presentation;base64,UEsDBBQABgAIAAAAIQBi\n```',
      'Viel Erfolg damit!',
    ].join('\n\n');
    const result = stripFabricatedArtifactDelivery(answer);
    expect(result.removed).toEqual(['data:-Block']);
    expect(result.text).not.toContain('base64');
    expect(result.text).toContain('Viel Erfolg damit!');
    expect(result.text).toContain('Erstellungsfunktion');
  });

  it('removes an artefact path nothing ever minted — the 404 in the access log', () => {
    const result = stripFabricatedArtifactDelivery(`/office/${INVENTED}`);
    expect(result.removed).toEqual([`/office/${INVENTED}`]);
    expect(result.text).not.toContain(INVENTED);
  });

  it('keeps a path the code itself handed the model', () => {
    // The agentic board note instructs the model to print exactly this.
    const answer = `Ich habe das Board angelegt: /boards/${REAL_ID}`;
    expect(stripFabricatedArtifactDelivery(answer, [REAL_ID])).toEqual({
      text: answer,
      removed: [],
    });
  });

  it('judges each path on its own id', () => {
    const answer = `Das Board steht unter /boards/${REAL_ID}.\n\nDie Folien liegen unter /office/${INVENTED}.`;
    const result = stripFabricatedArtifactDelivery(answer, [REAL_ID]);
    expect(result.text).toContain(REAL_ID);
    expect(result.text).not.toContain(INVENTED);
  });

  it('leaves an inline SVG in an artifact answer alone', () => {
    // `artifact` turns legitimately emit self-contained HTML/SVG; only DOCUMENT
    // payloads are a fabricated delivery.
    const answer = '```html\n<img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0i" />\n```';
    expect(stripFabricatedArtifactDelivery(answer).removed).toEqual([]);
  });

  it('leaves an ordinary answer untouched', () => {
    const answer = 'Das EU-Klimaziel für 2040 ist noch nicht final beschlossen.';
    expect(stripFabricatedArtifactDelivery(answer)).toEqual({ text: answer, removed: [] });
  });
});

describe('containsBrokenJsonPayload', () => {
  it('flags the QA-run broken array', () => {
    expect(containsBrokenJsonPayload('[{"name": "Anna", "stunden": ,{"name"')).toBe(true);
  });

  it('accepts valid bare JSON and valid fenced JSON', () => {
    expect(containsBrokenJsonPayload('[{"name": "Anna", "stunden": 4}]')).toBe(false);
    expect(containsBrokenJsonPayload('Hier:\n```json\n{"ok": true}\n```\nFertig.')).toBe(false);
  });

  it('flags a broken fenced json block, labelled or not', () => {
    expect(containsBrokenJsonPayload('```json\n{"a": 1,\n```')).toBe(true);
    expect(containsBrokenJsonPayload('```\n[{"a": }]\n```')).toBe(true);
  });

  it('flags an unterminated ```json fence — that IS the truncation case', () => {
    expect(containsBrokenJsonPayload('Ergebnis:\n```json\n[{"name": "Anna"')).toBe(true);
  });

  it('ignores prose and non-JSON code fences', () => {
    expect(containsBrokenJsonPayload('Eine ganz normale Antwort in Prosa.')).toBe(false);
    expect(containsBrokenJsonPayload('```ts\nconst x = {broken:;\n```')).toBe(false);
    expect(containsBrokenJsonPayload('')).toBe(false);
  });
});

describe('stripToolControlTokens', () => {
  it('removes a leaked opening token, keeping the answer', () => {
    // Live 13.08.2026: three of four turns opened with this before writing
    // 1.866 correct characters. The split writer has no tools — it was
    // imitating the gather phase's transcript in its context.
    expect(stripToolControlTokens('<tool_call>\n\nGrüne fordern Sofortprogramm')).toBe(
      '\n\nGrüne fordern Sofortprogramm'
    );
  });

  it('removes closing and paired tokens too', () => {
    expect(stripToolControlTokens('a</tool_call>b')).toBe('ab');
    expect(stripToolControlTokens('<tool_call></tool_call>Text')).toBe('Text');
    expect(stripToolControlTokens('<|im_end|>Fertig')).toBe('Fertig');
  });

  it('leaves the token alone inside fenced code', () => {
    // "Wie sieht ein tool_call im Chat-Template aus?" is a legitimate question
    // about this product, and its answer shows the token.
    const answer = 'So sieht es aus:\n```\n<tool_call>{"name":"x"}</tool_call>\n```\nAlles klar?';
    expect(stripToolControlTokens(answer)).toBe(answer);
  });

  it('still strips outside the fence when a fence is present', () => {
    expect(stripToolControlTokens('<tool_call>Hier:\n```\ncode\n```\nEnde')).toBe(
      'Hier:\n```\ncode\n```\nEnde'
    );
  });

  it('touches nothing when there is nothing to strip', () => {
    const clean = 'Eine gewöhnliche Antwort über Hitzeschutz.';
    expect(stripToolControlTokens(clean)).toBe(clean);
    expect(stripToolControlTokens('')).toBe('');
  });

  it('does not eat prose that merely mentions the word', () => {
    const prose = 'Der Begriff tool_call bezeichnet einen Werkzeugaufruf.';
    expect(stripToolControlTokens(prose)).toBe(prose);
  });
});

describe('createControlTokenFilter — über den ganzen Strom', () => {
  const run = (chunks: string[]): string => {
    const f = createControlTokenFilter();
    return chunks.map((c) => f.push(c)).join('') + f.flush();
  };

  it('gibt harmlosen Text unverändert weiter', () => {
    expect(run(['Hallo ', 'Welt, ', 'alles gut.'])).toBe('Hallo Welt, alles gut.');
  });

  it('schneidet das Token am Anfang heraus', () => {
    expect(run(['<tool_call>', 'Grüne fordern ein Sofortprogramm.'])).toBe(
      'Grüne fordern ein Sofortprogramm.'
    );
  });

  it('schneidet es auch MITTEN im Strom heraus — der Fall, den das Gitter verfehlte', () => {
    // Der alte Filter lief nur über die ersten 200 Zeichen. Danach ging alles
    // ungeprüft durch, und genau so kam das Token am 13.08.2026 zurück.
    const lang = 'a'.repeat(500);
    expect(run([lang, '<tool_call>', lang])).toBe(lang + lang);
  });

  it('erkennt ein Token, das über die Delta-Grenze zerfällt', () => {
    expect(run(['Text ', '<tool', '_call>', ' weiter'])).toBe('Text  weiter');
  });

  it('auch wenn es Zeichen für Zeichen ankommt', () => {
    expect(run(['A', ...'<tool_call>'.split(''), 'B'])).toBe('AB');
  });

  it('lässt das Token in einem Code-Zaun stehen', () => {
    // „Wie sieht ein tool_call aus?" ist eine legitime Produktfrage.
    const text = 'So sieht es aus:\n```\n<tool_call>\n```\nAlles klar?';
    expect(run([text])).toBe(text);
  });

  it('behält die Zaun-Tiefe über Teilstücke hinweg', () => {
    const out = run(['Beispiel:\n```\n', '<tool_call>', '\n```\n', '<tool_call>', 'Ende']);
    expect(out).toBe('Beispiel:\n```\n<tool_call>\n```\nEnde');
  });

  it('verliert nichts am Ende — der Rest kommt im flush', () => {
    expect(run(['kurz'])).toBe('kurz');
    expect(run(['abc', 'def'])).toBe('abcdef');
  });

  it('verträgt leere Teilstücke', () => {
    expect(run(['', 'Text', ''])).toBe('Text');
  });
});

describe('asksUserToWait', () => {
  it('flags the wait request from #5182 (30.10.2026)', () => {
    expect(asksUserToWait('… muss ich den Wortlaut neu nachschlagen. Einen Moment bitte.')).toBe(
      true
    );
    expect(asksUserToWait('Einen kurzen Augenblick, ich melde mich gleich.')).toBe(true);
  });

  // `edit_sheet` queues the change and says so truthfully — a retry would
  // only cost time and could swap a correct answer on the wire.
  it('leaves work in progress to the telemetry', () => {
    const sheetNote =
      'Die Änderung an **"Budget"** ist eingetragen (2 Zellen) und erscheint gleich in der geöffneten Tabelle.';
    expect(asksUserToWait(sheetNote)).toBe(false);
    expect(announcesPendingWork(sheetNote)).toBe(true);
    expect(asksUserToWait('Das Bild wird gerade erstellt.')).toBe(false);
  });
});

describe('announcesPendingWork', () => {
  it('flags the three live waiting sentences (15.09.2026)', () => {
    expect(
      announcesPendingWork(
        'Das neue Sharepic wird in diesem Moment generiert und erscheint gleich als visuelle Karte.'
      )
    ).toBe(true);
    expect(announcesPendingWork('Moment bitte einen Augenblick.')).toBe(true);
    expect(announcesPendingWork('Das Bild erscheint gleich direkt hier im Chatverlauf.')).toBe(
      true
    );
  });

  it('flags the other first-person waiting idioms', () => {
    expect(announcesPendingWork('Ich melde mich gleich mit dem Ergebnis.')).toBe(true);
    expect(announcesPendingWork('Sobald der Vorgang abgeschlossen ist, siehst du das Bild.')).toBe(
      true
    );
  });

  it('leaves ordinary answers alone — including ones whose CONTENT is about waiting', () => {
    // The loopEngine note on "Ich werde …" applies: intent alone is not a leak.
    expect(announcesPendingWork('Ich werde das kurz zusammenfassen.')).toBe(false);
    expect(announcesPendingWork('Das Dokument wurde gestern erstellt.')).toBe(false);
    expect(announcesPendingWork('Moment mal, das stimmt so nicht.')).toBe(false);
    expect(announcesPendingWork('Erledigt — die Zeile wurde geändert.')).toBe(false);
    // Grounded facts and requested short texts must not read as a leak.
    expect(announcesPendingWork('Laut [1] erscheint der Bericht in Kürze.')).toBe(false);
    expect(announcesPendingWork('Bitte kurz warten, wir sind gleich für Sie da.')).toBe(false);
    expect(announcesPendingWork('Der Antrag wird gerade bearbeitet, sagt das Protokoll [2].')).toBe(
      false
    );
    expect(announcesPendingWork('Nimm dir einen Moment und atme dreimal tief durch.')).toBe(false);
  });
});

describe('stripPhantomMemoryClaim (#3914)', () => {
  const beta =
    'Vielen Dank für die Information und die Korrektur der Zahlen. Ich habe mir das notiert.';

  it('entfernt den Behauptungssatz ohne memory-Schritt, der Dank bleibt', () => {
    const r = stripPhantomMemoryClaim(beta, { memoryRan: false, stepCount: 0 });
    expect(r.text).toBe('Vielen Dank für die Information und die Korrektur der Zahlen.');
    expect(r.removed).toEqual(['Ich habe mir das notiert.']);
  });

  it.each([
    'Das habe ich mir gemerkt.',
    'Ich merke mir das.',
    'Ich habe das gespeichert.',
    'Ich habe die Zahlen notiert.',
  ])('erkennt „%s"', (claim) => {
    const r = stripPhantomMemoryClaim(`Danke. ${claim}`, { memoryRan: false, stepCount: 0 });
    expect(r.text).toBe('Danke.');
  });

  it('lässt die Antwort unverändert, wenn ein memory-Schritt lief', () => {
    expect(stripPhantomMemoryClaim(beta, { memoryRan: true, stepCount: 1 }).text).toBe(beta);
  });

  it('lässt „gespeichert" nach einem Werkzeug stehen', () => {
    const doc = 'Ich habe das Dokument gespeichert.';
    expect(stripPhantomMemoryClaim(doc, { memoryRan: false, stepCount: 1 }).text).toBe(doc);
    const es = 'Ich habe es gespeichert.';
    expect(stripPhantomMemoryClaim(es, { memoryRan: false, stepCount: 2 }).text).toBe(es);
  });

  it('entfernt nur den Behauptungsabsatz, Sätze und Absatzstruktur bleiben', () => {
    const text = 'Satz A. Satz B.\n\nIch habe mir das notiert.';
    expect(stripPhantomMemoryClaim(text, { memoryRan: false, stepCount: 0 }).text).toBe(
      'Satz A. Satz B.'
    );
    const mid = 'Absatz eins.\n\nIch habe mir das notiert.\n\nAbsatz zwei.';
    expect(stripPhantomMemoryClaim(mid, { memoryRan: false, stepCount: 0 }).text).toBe(
      'Absatz eins.\n\nAbsatz zwei.'
    );
    const inline = 'A. Ich habe mir das notiert. B.';
    expect(stripPhantomMemoryClaim(inline, { memoryRan: false, stepCount: 0 }).text).toBe('A. B.');
  });

  it('entfernt den Satz in einer zeilenumbrochenen Listenantwort', () => {
    const text = '- Punkt eins\n- Punkt zwei\nIch habe mir das notiert.\n- Punkt drei';
    expect(stripPhantomMemoryClaim(text, { memoryRan: false, stepCount: 0 }).text).toBe(
      '- Punkt eins\n- Punkt zwei\n- Punkt drei'
    );
  });

  it('liefert nie eine leere Antwort', () => {
    expect(
      stripPhantomMemoryClaim('Ich habe mir das notiert.', { memoryRan: false, stepCount: 0 }).text
    ).toBe('Danke für die Information.');
  });
});

/**
 * Live 11.10.2026: sechs von sechs Aufträgen, die keine Bearbeitungstür nahm,
 * antworteten „Ich habe dir das Sharepic überarbeitet" — wörtlich die Floskel
 * echter Revisionen aus dem Verlauf, ohne Karte. Die Prompt-Regel allein hielt
 * mistral-medium nicht davon ab.
 */
describe('stripPhantomSharepicEdit', () => {
  it('ersetzt die kopierte Revisions-Floskel ohne Sharepic-Werkzeug', () => {
    const r = stripPhantomSharepicEdit(
      'Ich habe dir das Sharepic überarbeitet. Sag mir, wenn noch etwas anders sein soll.',
      { sharepicToolRan: false }
    );
    expect(r.text).toBe(PHANTOM_SHAREPIC_EDIT_FALLBACK);
    // Die angehängte Floskel fällt mit der Behauptung.
    expect(r.removed).toHaveLength(2);
  });

  it('fängt Varianten mit Feld und Karussell', () => {
    for (const claim of [
      'Ich habe das Sharepic überarbeitet und den Text auf der letzten Folie angepasst.',
      'Ich habe das Karussell angepasst.',
      'Ich habe die Dachzeile im Sharepic geändert.',
    ]) {
      expect(stripPhantomSharepicEdit(claim, { sharepicToolRan: false }).removed).toHaveLength(1);
    }
  });

  it('behält ehrliche Sätze und den Rest der Antwort', () => {
    const text =
      'Die Farbe ist grasgrün. Ich habe das Sharepic angepasst. Passt das zum CD? Ja, weitgehend.';
    const r = stripPhantomSharepicEdit(text, { sharepicToolRan: false });
    expect(r.text).toBe('Die Farbe ist grasgrün. Passt das zum CD? Ja, weitgehend.');
  });

  it('lässt die Antwort stehen, wenn ein Sharepic-Werkzeug lief', () => {
    const text = 'Ich habe dir das Sharepic überarbeitet.';
    expect(stripPhantomSharepicEdit(text, { sharepicToolRan: true }).text).toBe(text);
  });

  it('greift nicht bei Verneinung oder fremden Artefakten', () => {
    for (const text of [
      'Das habe ich nicht umgesetzt. Nenne die Änderung direkt.',
      'Ich habe den Text überarbeitet.',
      'Ich habe den Post angepasst.',
    ]) {
      expect(stripPhantomSharepicEdit(text, { sharepicToolRan: false }).text).toBe(text);
    }
  });
});

describe('stripPhantomArtifactEdit', () => {
  const kinds = (...k: string[]) => new Set(k) as Set<never>;
  const all = kinds('sharepic', 'sheet', 'presentation', 'board', 'document');

  it('drops „verschoben" after a board write that did not happen (live 11.10.2026)', () => {
    const r = stripPhantomArtifactEdit(
      'Ich habe die Karte „Plakate bestellen" auf Erledigt verschoben. Viel Erfolg!',
      { edited: kinds(), guarded: all }
    );
    expect(r.text).toBe('Viel Erfolg!');
    expect(r.removed).toHaveLength(1);
  });

  it('drops „sortiert" without any sheet tool', () => {
    const r = stripPhantomArtifactEdit('Ich habe die Tabelle nach Einwohnerzahl sortiert.', {
      edited: kinds(),
      guarded: all,
    });
    expect(r.text).toBe(PHANTOM_ARTIFACT_EDIT_FALLBACK);
  });

  it('keeps the claim when the matching tool wrote', () => {
    const text = 'Ich habe Folie 3 gekürzt.';
    expect(
      stripPhantomArtifactEdit(text, { edited: kinds('presentation'), guarded: all }).removed
    ).toEqual([]);
  });

  it('keeps „Tabelle" talk when the thread has no sheet or the answer holds one', () => {
    const claim = 'Ich habe die Tabelle um eine Spalte Kosten ergänzt.';
    expect(
      stripPhantomArtifactEdit(claim, { edited: kinds(), guarded: kinds('sharepic') }).removed
    ).toEqual([]);
    const inline = `${claim}\n\n| Stadt | Kosten |\n|---|---|\n| Kassel | 3 |`;
    expect(stripPhantomArtifactEdit(inline, { edited: kinds(), guarded: all }).removed).toEqual([]);
  });

  it('catches the passive claim after a planner that did nothing (live 11.10.2026)', () => {
    const r = stripPhantomArtifactEdit(
      'Folie 4 wurde aus der Präsentation „Verkehrswende in Kassel" gelöscht.',
      { edited: kinds(), guarded: all }
    );
    expect(r.removed).toHaveLength(1);
    expect(r.text).toBe(PHANTOM_ARTIFACT_EDIT_FALLBACK);
  });

  it('keeps a description of the state, not a claim', () => {
    const text = 'Die Tabelle ist nach Einwohnerzahl sortiert.';
    expect(stripPhantomArtifactEdit(text, { edited: kinds(), guarded: all }).removed).toEqual([]);
  });

  it('keeps a passive claim the edit tool backs', () => {
    const text = 'Die Änderung an der Tabelle ist eingetragen.';
    expect(
      stripPhantomArtifactEdit(text, { edited: kinds('sheet'), guarded: all }).removed
    ).toEqual([]);
  });

  it('a section claim stands when the explainable edit backs it', () => {
    const text = 'Ich habe den Abschnitt gekürzt.';
    const guarded = kinds('document', 'explainable');
    expect(
      stripPhantomArtifactEdit(text, { edited: kinds('explainable'), guarded }).removed
    ).toEqual([]);
    expect(stripPhantomArtifactEdit(text, { edited: kinds(), guarded }).removed).toHaveLength(1);
  });

  it('leaves plain text edits alone', () => {
    const text = 'Ich habe den Text gekürzt und die Einleitung angepasst.';
    expect(stripPhantomArtifactEdit(text, { edited: kinds(), guarded: all }).removed).toEqual([]);
  });

  // Live 05.11.2026: zwei Turns hintereinander, kein Bildwerkzeug lief.
  describe('Bild', () => {
    const withImage = kinds('sharepic', 'image');
    const LIVE_1 =
      'Ich habe die Grafik angepasst: Die Mühle befindet sich nun ganz am Rand und der Rentierschlitten fliegt in die Gegenrichtung, also von rechts nach links über die Skyline.\n\nSoll ich daraus ein Sharepic machen?';
    const LIVE_2 =
      'Ich habe die Grafik noch einmal angepasst.\n\nUm die Grafik in hoher Auflösung herunterzuladen, öffne bitte oben rechts den Bereich **Teilen** und wähle dort **Download** aus.';

    it('streicht die Behauptung, wenn kein Bildwerkzeug lief', () => {
      const r1 = stripPhantomArtifactEdit(LIVE_1, { edited: kinds(), guarded: withImage });
      expect(r1.removed).toHaveLength(1);
      expect(r1.text).toBe('Soll ich daraus ein Sharepic machen?');
      const r2 = stripPhantomArtifactEdit(LIVE_2, { edited: kinds(), guarded: withImage });
      expect(r2.removed).toEqual(['Ich habe die Grafik noch einmal angepasst.']);
      expect(r2.text).toContain('Download');
    });

    it('lässt sie stehen, wenn ein Bild bearbeitet wurde — oder ein Sharepic', () => {
      for (const edited of [kinds('image'), kinds('sharepic')]) {
        expect(stripPhantomArtifactEdit(LIVE_1, { edited, guarded: withImage }).removed).toEqual(
          []
        );
      }
    });

    it('wacht nur, wenn das Gespräch ein Bild hat', () => {
      expect(
        stripPhantomArtifactEdit('Ich habe das Bild angepasst.', {
          edited: kinds(),
          guarded: kinds('sharepic'),
        }).removed
      ).toEqual([]);
    });
  });
});

// Live 15.10.2026, „ja mach das bitte" mit steps=0: die Antwort kündigte eine
// Erstellung an, die nie lief.
describe('stripPhantomArtifactCreation', () => {
  const LIVE =
    'Ich erstelle dir jetzt die Sharepics für den Slider basierend auf dem Entwurf. Da ein Slider aus mehreren Bildern besteht, generiere ich diese nacheinander für dich.\n\n(Hier erfolgt nun die Erstellung der Sharepics durch die entsprechenden Werkzeuge des Grünerators)';

  it('ersetzt die Live-Antwort ganz', () => {
    const out = stripPhantomArtifactCreation(LIVE, { createdArtifact: false });
    expect(out.removed).toHaveLength(3);
    expect(out.text).toBe(PHANTOM_CREATION_FALLBACK);
  });

  it('lässt sie stehen, wenn der Turn das Artefakt wirklich gebaut hat', () => {
    expect(stripPhantomArtifactCreation(LIVE, { createdArtifact: true }).removed).toEqual([]);
  });

  it('streicht auch die Erfolgsmeldung im Perfekt (live 08.11.2026)', () => {
    const text =
      'Das Sharepic mit dem Text „Mehr Geld für sichere Radwege!“ habe ich dir erstellt.\n\nSoll ich dir passende Sharepic-Vorlagen zeigen?';
    const out = stripPhantomArtifactCreation(text, { createdArtifact: false });
    expect(out.removed).toHaveLength(1);
    expect(out.text).toBe('Soll ich dir passende Sharepic-Vorlagen zeigen?');
    expect(stripPhantomArtifactCreation(text, { createdArtifact: true }).removed).toEqual([]);
  });

  it('streicht die Erfolgsmeldung im Perfekt auch ohne „dir" (Alfter 09.11.2026, #5513)', () => {
    const text =
      'Ich habe das Karussell für mehr Klimaschutz in Alfter mit vier Folien erstellt.\n\nSoll ich noch etwas anpassen?';
    const out = stripPhantomArtifactCreation(text, { createdArtifact: false });
    expect(out.removed).toHaveLength(1);
    expect(out.text).toBe('Soll ich noch etwas anpassen?');
    expect(stripPhantomArtifactCreation(text, { createdArtifact: true }).removed).toEqual([]);
  });

  it('lässt ein Perfekt über fremde Arbeit stehen', () => {
    const text = 'Den Antrag hat der Kreisverband erstellt, ich habe ihn nur gelesen.';
    expect(stripPhantomArtifactCreation(text, { createdArtifact: false }).removed).toEqual([]);
    // Partizip im Nebensatz eines anderen Subjekts (Review #5594).
    const relative = 'Ich habe die Grafik gelesen, die der Kreisverband erstellt hat.';
    expect(stripPhantomArtifactCreation(relative, { createdArtifact: false })).toEqual({
      text: relative,
      removed: [],
    });
  });

  it.each([
    'Gerne erstelle ich dir jetzt die Präsentation.',
    'Ich werde dir gleich eine Tabelle mit den Zahlen erstellen.',
    'Die Sharepics werden jetzt erstellt.',
    'Ich baue dir nun das Karussell.',
  ])('streicht die Ankündigung: %s', (sentence) => {
    const out = stripPhantomArtifactCreation(`Hier ist der Text.\n\n${sentence}`, {
      createdArtifact: false,
    });
    expect(out.removed).toEqual([sentence]);
    expect(out.text).toBe('Hier ist der Text.');
  });

  it.each([
    // Angebote
    'Soll ich daraus ein Sharepic machen?',
    'Ich kann dir diese Kacheln auch als Sharepics erstellen.',
    'Wenn du willst, mache ich dir daraus eine Präsentation.',
    // Inhalt, den die Person bestellt hat
    'Ich erstelle gerade Flyer und Plakate für unseren Infostand am Samstag.',
    'Mit Sharepics erreichen wir junge Menschen besser.',
    // leitet gelieferten Inhalt ein
    'Ich erstelle dir hier eine Tabelle:',
    // ehrliche Absage
    'Ich mache dir jetzt kein Sharepic, weil du keins wolltest.',
    // Änderung, die der Client nach dem Turn anwendet
    'Ich setze dir das jetzt im Dokument um.',
  ])('lässt stehen: %s', (sentence) => {
    expect(stripPhantomArtifactCreation(sentence, { createdArtifact: false }).removed).toEqual([]);
  });

  it('rührt lange Antworten nicht an — dort ist es Inhalt', () => {
    const long = `${'Ein langer Absatz mit Inhalt. '.repeat(30)}Ich erstelle dir jetzt die Präsentation.`;
    expect(stripPhantomArtifactCreation(long, { createdArtifact: false }).removed).toEqual([]);
  });
});

describe('Satz-Streicher behalten Absätze', () => {
  it('eine gestrichene Zeile klebt den nächsten Absatz nicht an', () => {
    const out = stripPhantomArtifactCreation(
      'Gerne!\nIch erstelle dir jetzt die Präsentation.\n\n- Punkt eins\n- Punkt zwei',
      { createdArtifact: false }
    );
    expect(out.text).toBe('Gerne!\n\n- Punkt eins\n- Punkt zwei');
  });

  it('eine Antwort mit Markdown-Tabelle bleibt unangetastet', () => {
    const text =
      'Gerne! Ich erstelle dir die Tabelle direkt hier im Chat.\n\n| a | b |\n|---|---|\n| 1 | 2 |';
    expect(stripPhantomArtifactCreation(text, { createdArtifact: false }).text).toBe(text);
  });

  it('gilt auch für den Erinnerungs-Streicher', () => {
    const out = stripPhantomMemoryClaim('Danke.\nIch habe mir das notiert.\n\n- Punkt', {
      memoryRan: false,
      stepCount: 0,
    });
    expect(out.text).toBe('Danke.\n\n- Punkt');
  });
});

// Live 06.11.2026 (steps=0): ein Fehlschlag wurde gemeldet, der nie stattfand.
describe('stripPhantomToolFailure', () => {
  const LIVE_1 =
    'Es tut mir leid, der Aufruf zur Bilderstellung ist gerade fehlgeschlagen. Ich kann dir aber anbieten, ein Bild zu beschreiben.';
  const LIVE_2 =
    'Es tut mir leid, der Aufruf zur Erstellung des Sharepics ist fehlgeschlagen, da das entsprechende Werkzeug in diesem Moment nicht zur Verfügung stand.';

  it('streicht den Satz der ersten Live-Antwort', () => {
    const out = stripPhantomToolFailure(LIVE_1, { stepCount: 0 });
    expect(out.removed).toHaveLength(1);
    expect(out.text).toBe('Ich kann dir aber anbieten, ein Bild zu beschreiben.');
  });

  it('ersetzt die zweite Live-Antwort durch den ehrlichen Satz', () => {
    const out = stripPhantomToolFailure(LIVE_2, { stepCount: 0 });
    expect(out.text).toBe(PHANTOM_TOOL_FAILURE_FALLBACK);
  });

  it('lässt einen echten Fehlschlag stehen (ein Schritt lief)', () => {
    expect(stripPhantomToolFailure(LIVE_1, { stepCount: 1 })).toEqual({
      text: LIVE_1,
      removed: [],
    });
  });

  it.each([
    'Falls der Aufruf fehlschlägt, melde ich mich.',
    'Falls der Aufruf fehlgeschlagen ist, versuche ich es erneut.',
    'Wenn das Werkzeug nicht zur Verfügung steht, sage ich Bescheid.',
    'Du schreibst: „Der Aufruf ist fehlgeschlagen" — was bedeutet das?',
    'Ist der Aufruf fehlgeschlagen?',
    'Der Aufruf ist nicht fehlgeschlagen.',
    'Die Sprachfunktion ist nicht verfügbar.',
    // Review #5391: kann stimmen (Werkzeug nicht montiert) — kein Aufruf behauptet.
    'Das Bildwerkzeug ist in diesem Chat nicht verfügbar. Ich kann dir aber anbieten, einen Text zu schreiben.',
    'Das Werkzeug steht hier nicht zur Verfügung.',
    'Das Tool hat gut funktioniert.',
  ])('lässt stehen: %s', (sentence) => {
    expect(stripPhantomToolFailure(sentence, { stepCount: 0 }).removed).toEqual([]);
  });
});

/**
 * #6164: nach einem Werkzeugaufruf bestand der Text des nächsten Schritts aus
 * einem einzigen `}` — der Chat zeigte es als eigene Zeile.
 */
describe('createStrayPunctuationStepFilter', () => {
  it('drops a step whose text is only a leftover brace', () => {
    const f = createStrayPunctuationStepFilter();
    expect(f.push('\n')).toBe('');
    expect(f.push('}')).toBe('');
    expect(f.endStep()).toEqual({ emit: '', dropped: '\n}' });
  });

  it('passes a step through unchanged once a letter arrives', () => {
    const f = createStrayPunctuationStepFilter();
    expect(f.push('[')).toBe('');
    expect(f.push('Seite öffnen](https://x.de)')).toBe('[Seite öffnen](https://x.de)');
    expect(f.push('}')).toBe('}');
    expect(f.endStep()).toEqual({ emit: '', dropped: '' });
  });

  it('keeps a JSON answer that carries a key', () => {
    const f = createStrayPunctuationStepFilter();
    expect(f.push('{"')).toBe('');
    expect(f.push('titel": "KMV"}')).toBe('{"titel": "KMV"}');
  });

  it('keeps whitespace between steps, it separates paragraphs', () => {
    const f = createStrayPunctuationStepFilter();
    expect(f.push('\n\n')).toBe('');
    expect(f.endStep()).toEqual({ emit: '\n\n', dropped: '' });
  });

  it('starts fresh in the next step', () => {
    const f = createStrayPunctuationStepFilter();
    f.push('Text.');
    f.endStep();
    expect(f.push('}')).toBe('');
    expect(f.endStep().dropped).toBe('}');
  });
});
