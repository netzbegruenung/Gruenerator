/**
 * Tiers 2.9 to 2.97: phrasings the rule table would misread, decided before it
 * runs.
 */

import { namedLoopArtifact } from '../../../../../routes/chat/services/editAddressee.js';
import { recordDecision } from '../../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../../utils/logger.js';
import { isAmbiguousGraphicRequest } from '../classifierHeuristics.js';
import { looksLikeDocsHelpQuestion } from '../classifierSignals.js';
import { forbidsPersistentAction } from '../fastPathGuards.js';

import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

const SLIDE_PART = /(?<!\p{L})folien?(?!\p{L})/iu;
const PRESENTATION_NOUN =
  /(?<!\p{L})(?:präsentation(?:en)?|praesentation(?:en)?|deck|vortrag)(?!\p{L})/iu;
/** Ein Auftrag an Folien, keine Frage über sie: „Was macht eine gute Folie aus?" bleibt draussen. */
const SLIDE_ORDER_VERB =
  /(?<!\p{L})(?:füg\w*|hinzu\w*|einfüg\w*|ergänz\w*|lösch\w*|entfern\w*|verschieb\w*|tausch\w*|kürz\w*|änder\w*|mach\w*|schreib\w*|setz\w*|ersetz\w*)(?!\p{L})/iu;

/** Ein ausdrücklich NEUES Artefakt — dann bleibt es beim Erstellen. */
export const NEW_ARTIFACT_ASK =
  /(?<!\p{L})(?:erstell|generier|neue[nsrm]?(?!\p{L})|weitere[nsrm]?(?!\p{L})|(?:noch|bau\w*|mach\w*)\s+(?:mir\s+)?(?:noch\s+)?eine?[nrms]?(?!\p{L}))/iu;

// ── TIER 2.9: Grünerator help question ("wie erstelle ich ein Sharepic?") ──
// MUST run before Tier 3: the heuristics see "erstelle … sharepic" and
// classify the turn as a GENERATION intent, so the assistant would build a
// sharepic for a user who only asked how sharepics work.
// `looksLikeDocsHelpQuestion` is deliberately high-precision (see
// classifierParsing) — what it misses still reaches the LLM tier, which
// knows the `hilfe` intent too.
export function answerDocsHelp(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, temporal, complexity } = facts;
  if (looksLikeDocsHelpQuestion(userContent)) {
    log.info(`[Classifier] Docs help question → hilfe: "${userContent.slice(0, 60)}"`);
    recordDecision('classifier.tier', 'tier2.9_docs_help');
    return {
      intent: 'hilfe',
      searchSources: [],
      // The docs tool runs BM25 over the question itself, so the raw text is
      // the query — no separate extraction step like the search intents have.
      searchQuery: userContent.slice(0, 500),
      detectedFilters: null,
      reasoning: 'Grünerator help question (docs)',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// ── TIER 2.95: "Grafik" is three different products ────────────────────
// MUST run before Tier 3, which would swallow it: `imageKeywords` contains
// `grafik`, so "erstelle eine Grafik zur Windkraft" silently became a free
// AI image. It could equally mean a branded sharepic or a data chart — and
// all three cost a generation. Guessing produces the wrong artifact two
// times out of three, so ask instead.
//
// Only fires when the word is genuinely ambiguous: naming a sharepic, a
// chart type or a drawing verb already answers the question, and those
// paths stay untouched.
export function askWhichGraphic(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, isLongPaste } = facts;
  if (
    !isLongPaste &&
    (state.imageAttachments?.length ?? 0) === 0 &&
    isAmbiguousGraphicRequest(userContent)
  ) {
    log.info(`[Classifier] Ambiguous "Grafik" ask — asking which kind`);
    recordDecision('classifier.tier', 'tier2.95_ambiguous_graphic');
    return {
      intent: 'produktion',
      needsClarification: true,
      clarificationQuestion:
        'Was für eine Grafik soll es werden? Ein Sharepic ist eine gebrandete Vorlage mit Text, ein KI-Bild ein frei generiertes Motiv, ein Diagramm stellt Zahlen dar.',
      clarificationOptions: ['Sharepic', 'KI-Bild', 'Diagramm'],
      clarificationKind: 'graphic_kind',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'Ambiguous graphic request — asking which artifact is meant',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// ── TIER 2.97: Auftrag an ein vorhandenes Artefakt mit Loop-Werkzeugen ──
// „Da fehlt noch Gießen in der Tabelle": kein Änderungsverb, also greift
// Tier 2.7 nicht, und der Auflöser in 3.8 entschied live mal `tabelle`
// (zweite Tabelle), mal `keine` (werkzeuglose Absage). Vor der Heuristik:
// „Erklär im Explainable den Begriff einfacher" wurde dort live zu
// `create_explainable`, einem zweiten Explainable. Nennt der Auftrag
// das vorhandene Artefakt und bestellt nichts Neues, entscheidet der Loop
// mit dessen Lese- und Bearbeitungswerkzeugen.
// Eine Folie ist ein Teil des Decks: „Füg noch eine Folie zu den Kosten
// hinzu" ändert die vorhandene Präsentation, auch mit „noch eine" — live
// (Eval 12.10.2026) wurde es `produktion` ohne Werkzeug.
export function orderExistingArtifact(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity } = facts;
  const slidePartOrder =
    SLIDE_PART.test(userContent) &&
    SLIDE_ORDER_VERB.test(userContent) &&
    !/\?\s*$/.test(userContent) &&
    !PRESENTATION_NOUN.test(userContent) &&
    state.threadArtifacts?.some((a) => a.kind === 'presentation') === true;
  const namedKind = namedLoopArtifact(userContent) ?? (slidePartOrder ? 'presentation' : null);
  if (
    namedKind &&
    state.threadArtifacts?.some((a) => a.kind === namedKind) === true &&
    (slidePartOrder || !NEW_ARTIFACT_ASK.test(userContent)) &&
    !forbidsPersistentAction(userContent)
  ) {
    recordDecision('classifier.tier', 'tier2.97_existing_artifact_order', {
      inputs: { kind: namedKind },
    });
    return {
      intent: 'agentic',
      artifactEditOrder: true,
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: `Auftrag an die vorhandene ${namedKind} → Loop mit ihren Werkzeugen`,
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}
