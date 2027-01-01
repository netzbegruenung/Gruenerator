import { describe, it, expect } from 'vitest';

import {
  INLINE_SOURCE_URL_RULE,
  SOURCE_LINK_RULE,
} from '../../../../agents/langgraph/ChatGraph/nodes/sourceLinkRule.js';

import { materialDominatesTurn } from './materialDominance.js';
import { buildToolUsageBlock, buildTurnToolRules } from './toolUsageBlock.js';

const turnRules = (
  toolNames: readonly string[],
  turn: Partial<Parameters<typeof buildTurnToolRules>[0]> = {}
) =>
  buildTurnToolRules({
    toolNames,
    researchBanned: false,
    hasCarriedSources: false,
    notebook: null,
    notebookChosen: false,
    ...turn,
  });

describe('buildToolUsageBlock', () => {
  const block = buildToolUsageBlock(6);

  it('states the step budget', () => {
    expect(block).toContain('maximal 6 Schritte');
  });

  it('forbids answering factual follow-ups from unverified history (long-thread tool loss)', () => {
    // Regression: "Und die FDP?" after a bundestag turn answered from history
    // with zero tool calls. The prompt must require a fresh tool call.
    expect(block).toMatch(/KEINE belegte Quelle/i);
    expect(block).toMatch(/ERNEUTEN Tool-Aufruf/i);
    expect(block).toContain('Und die FDP?');
  });

  it('no longer blanket-permits skipping tools for "einfache Folgefrage"', () => {
    expect(block).not.toContain('einfache Folgefrage');
  });
});

describe('buildToolUsageBlock — Aktion ohne Werkzeug', () => {
  it('verlangt im Unified-Modus bei jedem Katalog das ehrliche „kann ich hier nicht"', () => {
    // Live 15.09.2026: kein Sharepic-Edit-Tool montiert, das Modell suchte die
    // Medienbibliothek und meldete den Edit als erledigt. Die Regel hängt an
    // keinem Tool, denn sie gilt genau dann, wenn das Tool FEHLT.
    for (const block of [
      buildToolUsageBlock(5, false, []),
      buildToolUsageBlock(5, true, ['media']),
    ]) {
      expect(block).toContain('hast du dafür kein passendes Tool, sag das in EINEM Satz');
      expect(block).toContain('kündige nichts für „gleich" an');
    }
  });
});

describe('buildToolUsageBlock — ask_human-Regel', () => {
  it('nur wenn das Tool wirklich montiert ist', () => {
    const withAsk = buildToolUsageBlock(6, false, ['gruenerator_search', 'ask_human']);
    expect(withAsk).toContain('RÜCKFRAGE MIT ask_human');
    expect(withAsk).toContain('EINZIGER Aufruf des Schritts');
  });

  it('fehlt ohne Montage — auch wenn die Werkzeugnamen unbekannt sind', () => {
    // Anders als die übrigen Gates (Default: Regel behalten): eine Anweisung
    // auf ein fehlendes Tool wäre eine Anweisung ins Leere.
    expect(buildToolUsageBlock(6, false, ['gruenerator_search'])).not.toContain(
      'RÜCKFRAGE MIT ask_human'
    );
    expect(buildToolUsageBlock(6)).not.toContain('RÜCKFRAGE MIT ask_human');
  });
});

describe('buildToolUsageBlock — Vorlagen-Regel', () => {
  it('nimmt Designfragen aus der „kreativen Aufgabe" heraus, nur mit montiertem Werkzeug', () => {
    expect(buildToolUsageBlock(6, false, ['vorlagen_vorschlagen'])).toContain(
      'DESIGN UND VORLAGEN'
    );
    expect(buildToolUsageBlock(6, false, ['gruenerator_search'])).not.toContain(
      'DESIGN UND VORLAGEN'
    );
    expect(buildToolUsageBlock(6)).not.toContain('DESIGN UND VORLAGEN');
  });
});

describe('buildToolUsageBlock with includeArtifactOutcomeRule (unified mode)', () => {
  const unifiedBlock = buildToolUsageBlock(6, false);

  it('requires one outcome sentence per artifact on a multi-artifact turn', () => {
    // Unified mode has no separate synth step and no buildArtifactNotes note —
    // this is its only channel for "don't leave an attempted artifact unmentioned".
    expect(unifiedBlock).toMatch(/MEHR ALS EIN Artefakt/);
    expect(unifiedBlock).toMatch(/EINEM klaren Satz pro Artefakt/);
    expect(unifiedBlock).toMatch(/Lass kein versuchtes Artefakt unerwähnt/);
  });

  it('asks for one opening sentence naming the whole plan on a multi-artifact turn', () => {
    // Unified mode has no gather phase / GATHER_SUFFIX — this is its only
    // channel for the "name the full plan up front" instruction.
    expect(unifiedBlock).toMatch(/MEHRERE Erstellungen/);
    expect(unifiedBlock).toMatch(/bevor du die Tools aufrufst/);
  });
});

/**
 * Under a research ban the ordinary block says the opposite of the instruction
 * twice over — "Recherchiere ZUERST" and, flattest of all, "beantworte sie
 * NIEMALS ungeprüft aus dem Verlauf", when answering from the transcript is
 * exactly what was asked for. The search tools are already unmounted by then;
 * this stops the prompt from ordering a search into an empty catalog.
 */
describe('buildToolUsageBlock under a research ban', () => {
  const banned = buildToolUsageBlock(6, true);

  it('drops the rule that demands a fresh tool call', () => {
    expect(banned).not.toMatch(/ERNEUTEN Tool-Aufruf/i);
    expect(banned).not.toMatch(/KEINE belegte Quelle/i);
  });

  it('says why there are no search tools, so the model does not apologise for it', () => {
    expect(banned).toMatch(/AUSGESCHLOSSEN/);
    expect(banned).toMatch(/Gesprächsverlauf/);
  });

  it('still forbids inventing what it cannot look up', () => {
    expect(banned).toMatch(/erfinde/i);
  });
});

describe('buildToolUsageBlock — gated on the mounted toolset', () => {
  // Live 13.08.2026 22:12: a turn with `steps=0` (pasted text, no tool call at
  // all) still carried ~1.350 chars of search rules and ~600 of artifact rules,
  // on top of 19 tool schemata. None of it was actionable.
  const SEARCHLESS = ['expand_attachment', 'summarize', 'read_artifact', 'rezept_laden'];
  const WITH_SEARCH = [...SEARCHLESS, 'gruenerator_search', 'web_search'];

  it('drops the search rules when no search tool is mounted', () => {
    const block = buildToolUsageBlock(6, false, SEARCHLESS);
    expect(block).not.toMatch(/interne Dokumentsuche/);
    expect(block).not.toMatch(/SUCHEN BAUEN AUFEINANDER AUF/);
    expect(block).not.toMatch(/KEINE belegte Quelle/);
    expect(block).not.toMatch(/\[N\]-Markern/);
  });

  it('keeps them as soon as one search tool is there', () => {
    const block = buildToolUsageBlock(6, false, WITH_SEARCH);
    expect(block).toMatch(/interne Dokumentsuche/);
    expect(block).toMatch(/KEINE belegte Quelle/);
  });

  it('drops the artifact rules when nothing can create an artifact', () => {
    expect(buildToolUsageBlock(6, false, SEARCHLESS)).not.toMatch(/MEHR ALS EIN Artefakt/);
    expect(buildToolUsageBlock(6, false, [...SEARCHLESS, 'create_board'])).toMatch(
      /MEHR ALS EIN Artefakt/
    );
  });

  it('keeps every rule when the caller does not know the toolset', () => {
    // Omitting the list must never silently lose guidance.
    const block = buildToolUsageBlock(6, false);
    expect(block).toMatch(/interne Dokumentsuche/);
    expect(block).toMatch(/MEHR ALS EIN Artefakt/);
  });

  it('no longer advertises tools that are not mounted', () => {
    // The dropped inventory sentence named DIP and abgeordnetenwatch; neither
    // was among the 19 tools of the live turn. It duplicated the schemata and
    // invited calls to tools that did not exist.
    const block = buildToolUsageBlock(6, false, WITH_SEARCH);
    expect(block).not.toMatch(/abgeordnetenwatch/);
    expect(block).not.toMatch(/\(DIP\)/);
  });

  it('saves real length on a tool-less turn', () => {
    const full = buildToolUsageBlock(8, false);
    const lean = buildToolUsageBlock(8, false, SEARCHLESS);
    expect(full.length - lean.length).toBeGreaterThan(1800);
  });
});

/**
 * #2954: die Regel stand nur im Quellenblock von `buildRepairSystem` — dem
 * Prompt der split-Schreibphase. Unified hat keine solche Phase und bekam die
 * Datumsangaben ohne jede Anweisung dazu. Die Gatter der beiden Orte müssen
 * sich ausschliessen: doppelt ausgegeben wäre der Befund nur umgedreht.
 */
describe('buildToolUsageBlock — die Datumsregel (AKTUALITÄT)', () => {
  const SEARCHLESS = ['expand_attachment', 'summarize'];
  const WITH_SEARCH = [...SEARCHLESS, 'web_search'];

  it('stellt sie dem unified-Modell zu, das die Antwort selbst schreibt', () => {
    expect(buildToolUsageBlock(6, false, WITH_SEARCH)).toMatch(/AKTUALITÄT:/);
  });

  it('gilt auch ohne Suchwerkzeug, sobald mitgeführte Quellen da sind', () => {
    // Der material-heavy Turn: Anhang plus Quellen aus früheren Turns, null
    // Werkzeuge — genau dort steht eine alte Quelle ohne Regel daneben.
    expect(buildToolUsageBlock(6, false, SEARCHLESS)).not.toMatch(/AKTUALITÄT:/);
    expect(turnRules(SEARCHLESS, { hasCarriedSources: true })).toMatch(/AKTUALITÄT:/);
  });

  it('gilt erst recht unter dem Recherche-Bann', () => {
    // Nichts wird nachgeschlagen — es zählt nur noch, wie ALTE Quellen gelesen
    // werden.
    expect(buildToolUsageBlock(6, true)).toMatch(/AKTUALITÄT:/);
  });

  it('steht nie doppelt: wo der feste Block sie trägt, lässt der Turn-Teil sie weg', () => {
    expect(turnRules(WITH_SEARCH, { hasCarriedSources: true })).toBe('');
    expect(turnRules(SEARCHLESS, { hasCarriedSources: true, researchBanned: true })).toBe('');
  });
});

describe('materialDominatesTurn', () => {
  // The live system prompt of 13.08.2026, 22:12 measured 3.164 chars before
  // the tool block was appended.
  const SYSTEM = 'x'.repeat(3164);

  it('an ordinary question stays on the unified path', () => {
    expect(materialDominatesTurn('Was fordern die Grünen zum Hitzeschutz?', SYSTEM)).toBe(false);
    expect(materialDominatesTurn('x'.repeat(3000), SYSTEM)).toBe(false);
  });

  it('the pasted article that looped four times does not', () => {
    // 11.191 chars of pasted text plus rules — the turn is material, not a
    // question, and every unified run of it degenerated.
    expect(materialDominatesTurn('x'.repeat(11_191), SYSTEM)).toBe(true);
  });

  it('moves with the prompt instead of standing on a tuned constant', () => {
    // Same material, a system prompt that grew past it → no longer dominant.
    // This is the point of comparing the two rather than picking a number.
    const material = 'x'.repeat(5000);
    expect(materialDominatesTurn(material, 'x'.repeat(4000))).toBe(true);
    expect(materialDominatesTurn(material, 'x'.repeat(6000))).toBe(false);
  });

  it('is not tripped by an empty turn', () => {
    expect(materialDominatesTurn('', SYSTEM)).toBe(false);
  });

  describe('a document carried into the system message', () => {
    // Measured 13.08.2026 07:23-07:24: the article is persisted and re-injected
    // as FRÜHERE DOKUMENTE, so `base` grows 3.414 → 14.554 while the follow-up
    // asking to CHECK that article is only 712 chars.
    const GROWN = 'x'.repeat(14_554);
    const DOCUMENT = 10_149;

    it('keeps the check turn off the unified path', () => {
      expect(materialDominatesTurn('x'.repeat(712), GROWN, DOCUMENT)).toBe(true);
    });

    it('without counting it, the same turn would go unified', () => {
      // The regression this guards: fixing the missing context re-arms the loop.
      expect(materialDominatesTurn('x'.repeat(712), GROWN)).toBe(false);
    });

    it('a small document does not make every question material', () => {
      expect(materialDominatesTurn('Was steht da zum Hitzeschutz?', SYSTEM, 400)).toBe(false);
    });
  });
});

// Testserver 23.09.2026: im Thread des Berlin-Notebooks ging „analysiere die
// neuesten Beiträge zum Thema Verkehr und beantworte eine Bürgeranfrage" an die
// Websuche. Der Planer sah das Notebook nur indirekt (Verlauf, alte Aufrufe),
// die einzige Suchregel nannte gruenerator_search und das Web.
describe('buildTurnToolRules — Notebook des Threads', () => {
  const TOOLS = ['notebook_quellen', 'gruenerator_search', 'web_search'];
  const berlin = { id: 'berlin', name: 'Berlin' };

  it('nennt das Notebook samt id und das Werkzeug dafür', () => {
    const rules = turnRules(TOOLS, { notebook: berlin });
    expect(rules).toContain('„Berlin"');
    expect(rules).toContain('notebookId: berlin');
    expect(rules).toContain('ZUERST mit notebook_quellen');
  });

  it('nennt bei einem eigenen Notebook ohne Namen nur die id', () => {
    expect(turnRules(TOOLS, { notebook: { id: 'nb-1', name: null } })).toContain(
      'notebookId: nb-1'
    );
  });

  it('fehlt ohne Notebook, ohne montiertes notebook_quellen und unter dem Recherche-Bann', () => {
    expect(turnRules(TOOLS)).toBe('');
    expect(turnRules(['gruenerator_search', 'web_search'], { notebook: berlin })).toBe('');
    expect(turnRules(TOOLS, { notebook: berlin, researchBanned: true })).toBe('');
  });

  it('macht ein bloßes Thema nur bei einem gewählten Notebook zur Frage daran', () => {
    expect(turnRules(TOOLS, { notebookChosen: true })).toContain('Ein bloßes Thema');
  });
});

describe('buildTurnToolRules — Rezepte für vorhandene Artefakte', () => {
  it('prescribes the sharepic recipe only when edit_sharepic is mounted', () => {
    expect(turnRules(['read_sharepic'])).toBe('');
    const withEdit = turnRules(['read_sharepic', 'edit_sharepic']);
    expect(withEdit).toContain('SHAREPIC-REZEPT');
    expect(withEdit).not.toContain('check_sharepic');
    expect(turnRules(['edit_sharepic', 'check_sharepic'])).toContain('check_sharepic');
  });

  it('gilt auch unter dem Recherche-Bann', () => {
    expect(turnRules(['edit_document_text'], { researchBanned: true })).toContain(
      'DOKUMENT-REZEPT'
    );
  });

  // Ein Artefakt im Thread montiert sein Bearbeiten-Werkzeug. Der feste Block
  // steht in der ersten Systemnachricht und darf sich davon nicht ändern.
  it('ändert den festen Block nicht', () => {
    const before = ['gruenerator_search', 'create_document'];
    const after = [
      ...before,
      'edit_document_text',
      'edit_sheet',
      'edit_presentation',
      'edit_explainable',
      'edit_sharepic',
    ];
    expect(buildToolUsageBlock(6, false, after)).toBe(buildToolUsageBlock(6, false, before));
  });
});

// #5615: Antwort-Mails der Bürger*innen-Agents werden aus der App kopiert, ein
// `(quelle:N)` ist dort ein toter Link.
describe('buildToolUsageBlock — Quellenlinks', () => {
  const tools = ['gruenerator_search'];

  it('nimmt sonst die quelle:N-Regel', () => {
    const block = buildToolUsageBlock(6, false, tools);
    expect(block).toContain(SOURCE_LINK_RULE);
    expect(block).not.toContain(INLINE_SOURCE_URL_RULE);
  });

  it('nimmt bei inlineSourceLinks die URL-Regel — auch ohne Recherche', () => {
    for (const banned of [false, true]) {
      const block = buildToolUsageBlock(6, banned, tools, true);
      expect(block).toContain(INLINE_SOURCE_URL_RULE);
      expect(block).not.toContain(SOURCE_LINK_RULE);
    }
  });
});
