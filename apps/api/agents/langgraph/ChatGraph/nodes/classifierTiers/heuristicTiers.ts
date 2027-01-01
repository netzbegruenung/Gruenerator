/**
 * Tier 3 and everything below it: the rule table's verdict, and what happens to
 * a turn it is not sure about.
 */

import { isAgenticLoopEnabled } from '../../../../../routes/chat/services/agenticLoop/flags.js';
import { looksLikeToolableQuestion } from '../../../../../routes/chat/services/agenticLoop/routing.js';
import { recordDecision } from '../../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../../utils/logger.js';
import { heuristicExtractFilters } from '../classifierFilters.js';
import { HEURISTIC_CONFIDENCE_THRESHOLD, extractSearchTopic } from '../classifierHeuristics.js';
import {
  CHAT_HISTORY_DIRECT,
  CURRENT_THREAD_REFERENCE,
  DEMOTABLE_HEURISTIC_INTENTS,
  NON_SEARCH_INTENTS,
  NO_RETRIEVAL_VERDICTS,
  asksOwnNotebookContents,
  detectSearchSources,
  looksLikeRecurringOrder,
} from '../classifierSignals.js';
import { parseRelativeDateRange } from '../relativeDates.js';

import { NEW_ARTIFACT_ASK } from './preHeuristicTiers.js';

import type { ChatGraphState, SearchIntent } from '../../types.js';
import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

/**
 * Das eine Tor, durch das ein Prosa-Verdikt (ausser dem Gruss) zu `agentic`
 * wird. Ist die Schleife aus, bleibt das Prosa-Verdikt stehen: `agentic` hat
 * keinen Einzeldurchlauf, der Entscheider fienge es mit `agentic_to_search` ab,
 * und ein Gedicht liefe als Suche.
 */
function proseGoesToLoop(intent: string): boolean {
  return NO_RETRIEVAL_VERDICTS.has(intent) && intent !== 'greeting' && isAgenticLoopEnabled();
}

/**
 * Ein Prosa-Verdikt, das nur in den Loop gerutscht ist, behält sein Verdikt
 * für die Modellwahl (Lane und Denkstufe der Prosa-Zeile in `AUTO_POLICY`).
 * Routing und Werkzeuge sehen weiter `agentic`.
 */
function proseOrigin(intent: SearchIntent): Partial<ChatGraphState> {
  return proseGoesToLoop(intent) ? { loopDemotedFromProse: intent } : {};
}

/** Artefakte, die im Loop eigene Bearbeitungswerkzeuge haben. */
const EDIT_LOOP_KIND_BY_CREATE_INTENT: Readonly<Record<string, string>> = {
  create_sheet: 'sheet',
  create_presentation: 'presentation',
  create_explainable: 'explainable',
};

// Ein Prosa-Verdikt (ausser dem Gruss) geht an den Loop, nie an eine Antwort
// ohne Werkzeug: Kurznachrichten („heller", „kürzer", „und Bayern?") sind das,
// was der Thread sagt, und nur der Loop sieht den Thread samt seinen
// Werkzeugen (`edit_image`, `edit_sharepic`, Suche). Live 05.11.2026: „die
// Mühle an den Rand …" lief ohne Werkzeug, und die Antwort erzählte eine
// Anpassung, die nie stattfand. Ein angehängtes Foto bleibt beim
// Einzeldurchlauf (`isPixelTurn`, im Router).

// Short messages: heuristics decide the verdict; prose goes to the loop.
export function classifyShortMessage(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, temporal, complexity } = facts;
  if (userContent.length < 10) {
    const { heuristic: result } = facts.heuristicVerdict();
    log.info(
      `[Classifier] Short message, heuristics: ${result.intent} (confidence: ${result.confidence.toFixed(2)})`
    );
    if (proseGoesToLoop(result.intent)) {
      recordDecision('classifier.tier', 'tier3_short_message_to_loop', {
        inputs: { heuristicIntent: result.intent },
      });
      return {
        intent: 'agentic',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'Kurznachricht ohne Abruf-Verdikt → Loop',
        ...proseOrigin(result.intent),
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }
    recordDecision('classifier.tier', 'tier3_short_message', {
      inputs: { heuristicIntent: result.intent, confidence: result.confidence },
    });
    return {
      intent: result.intent,
      searchSources: [],
      searchQuery: result.searchQuery,
      detectedFilters: null,
      reasoning: result.reasoning,
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Try heuristics first - check confidence
export function applyRuleTable(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, temporal, complexity } = facts;
  const { heuristic, needsDecomposition, isVagueFollowup, effectiveConfidence } =
    facts.heuristicVerdict();

  if (needsDecomposition) {
    log.info(
      `[Classifier] Multi-topic — past the heuristic early return (${heuristic.confidence.toFixed(2)} → ${effectiveConfidence.toFixed(2)})`
    );
  }
  if (isVagueFollowup) {
    log.info(
      `[Classifier] Vague follow-up — past the heuristic early return (${heuristic.confidence.toFixed(2)} → ${effectiveConfidence.toFixed(2)})`
    );
  }

  // High confidence: skip LLM, use heuristics directly
  if (effectiveConfidence >= HEURISTIC_CONFIDENCE_THRESHOLD) {
    const classificationTimeMs = Date.now() - startTime;

    // Apply query optimization for search intents
    let optimizedQuery = heuristic.searchQuery;
    if (heuristic.searchQuery && !NON_SEARCH_INTENTS.has(heuristic.intent)) {
      const extracted = extractSearchTopic(heuristic.searchQuery);
      if (extracted !== heuristic.searchQuery) {
        log.debug(
          `[Classifier] Heuristic query optimized: "${heuristic.searchQuery}" → "${extracted}"`
        );
        optimizedQuery = extracted;
      }
    }

    const heuristicSearchSources = detectSearchSources(userContent, heuristic.intent);
    const heuristicFilters = heuristicExtractFilters(userContent);
    if (heuristicFilters) {
      log.debug(`[Classifier] Heuristic filters: ${JSON.stringify(heuristicFilters)}`);
    }
    log.info(
      `[Classifier] Heuristics (confidence: ${heuristic.confidence.toFixed(2)}): ${heuristic.intent} - ${heuristic.reasoning}${heuristicSearchSources.length > 1 ? ` [multi-source: ${heuristicSearchSources.join('+')}]` : ''}`
    );
    recordDecision('classifier.tier', 'tier3_heuristic', {
      inputs: {
        heuristicIntent: heuristic.intent,
        confidence: heuristic.confidence,
        effectiveConfidence,
        needsDecomposition,
        isVagueFollowup,
      },
    });
    return {
      intent: heuristic.intent,
      searchSources: heuristicSearchSources,
      searchQuery: optimizedQuery?.slice(0, 500) || null,
      detectedFilters: heuristicFilters,
      reasoning: `${heuristic.reasoning} (heuristic, confidence: ${heuristic.confidence.toFixed(2)})`,
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs,
      ...(heuristic.targetGroupName != null && { targetGroupName: heuristic.targetGroupName }),
    };
  }

  return null;
}

// ── TIER 3.4: gated specials the heuristic table never owned ──────────
// Two intents were LLM-ONLY, so every turn asking for them paid for the 27k
// prompt — and `chat_history` additionally had to be VETOED out of Tier-3.5
// demotion below just to survive that far. Both decisions are deterministic
// once the phrasing is unambiguous, and the patterns behind them are the
// precision half of gates that already exist (see `CHAT_HISTORY_DIRECT`).
//
// Ambiguous phrasings keep today's route exactly: they match the recall gate
// but not the precision pattern, so they fall past this tier, the veto below
// still holds them out of demotion, and Tier 4 decides as before.

// A reference to THIS thread is not a recall — the messages are already in
// context, and running a Qdrant search over PAST threads for them is the
// live failure `CURRENT_THREAD_REFERENCE` was written for ("was war meine
// allererste Frage in diesem Chat?" → 0 hits → "keine Quellen verfügbar",
// with the answer sitting a few messages above).
export function recallChat(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, temporal, complexity } = facts;
  if (CHAT_HISTORY_DIRECT.test(userContent) && !CURRENT_THREAD_REFERENCE.test(userContent)) {
    const recallWindow = parseRelativeDateRange(userContent);
    const recallFilters = { ...(heuristicExtractFilters(userContent) ?? {}), ...recallWindow };
    log.info(
      `[Classifier] Chat recall (direct route, LLM skipped)${recallWindow ? ` [${recallWindow.date_from}..${recallWindow.date_to}]` : ''}`
    );
    recordDecision('classifier.tier', 'tier3.4_chat_recall', {
      // `hasWindow`, nicht `hasDateWindow`: `check-decision-journal.mjs`
      // verbietet zeitförmige Schlüsselnamen in `inputs`, weil ein Zeitwert
      // dort jeden Lauf zu einem Diff gegen den vorigen macht. Der Wert hier
      // ist ein Boolean und wäre harmlos — aber die Regel prüft den NAMEN,
      // und eine Ausnahme für „ist diesmal wirklich kein Zeitstempel" wäre
      // genau die Aufweichung, die den Guard wertlos macht.
      inputs: { hasWindow: recallWindow != null },
    });
    return {
      intent: 'chat_history',
      searchSources: detectSearchSources(userContent, 'chat_history'),
      searchQuery: (extractSearchTopic(userContent) || userContent).slice(0, 500),
      detectedFilters: Object.keys(recallFilters).length > 0 ? recallFilters : null,
      reasoning: 'Bezug auf frühere eigene Inhalte (deterministisch erkannt)',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Ein Dauerauftrag geht in die Schleife, nicht auf einen Intent: der Pin
// auf `recurring_tasks` zwingt den Turn hinein (`turnPlan`) und kündigt das
// Werkzeug an (`buildPinnedToolNote`), so wie `@umfragen` es über die
// Erwähnung tut — nur dass hier der Detektor pinnt. Der Loop-Planer füllt
// Takt und Zustellung selbst, und das Anlegen ist eine Karte; bis 09/2026
// schrieb der Intent `create_recurring_task` ohne Bestätigung in die DB.
export function createRecurringOrder(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity } = facts;
  if (state.scheduledTasksEnabled && looksLikeRecurringOrder(userContent)) {
    log.info('[Classifier] Recurring order → loop with recurring_tasks pinned (LLM skipped)');
    recordDecision('classifier.tier', 'tier3.4_recurring_order', {});
    return {
      intent: 'agentic',
      mentionPinnedTool: 'recurring_tasks',
      searchSources: [],
      searchQuery: userContent.slice(0, 500),
      detectedFilters: null,
      reasoning: 'Wiederkehrender Auftrag (Takt + Zustellung erkannt) → Werkzeug recurring_tasks',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Eine Frage an die eigenen Notebooks, ohne gewähltes Notebook (das trägt
// Tier 2 mit `notebook_quellen`). Ohne Pin lief „Was steht in meinem
// Notebook zur Kommunalwahl?" als `direct@0.5` ohne Zwang in den Loop, und
// der Planer griff 3 von 3 Mal zuerst zu `find_content` — dem Werkzeug, das
// Notebooks laut eigener Beschreibung nicht erreicht (#5137).
export function askOwnNotebooks(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, temporal, complexity } = facts;
  if (asksOwnNotebookContents(userContent)) {
    log.info('[Classifier] Own-notebook ask → loop with notebooks pinned (LLM skipped)');
    recordDecision('classifier.tier', 'tier3.4_own_notebook', {});
    return {
      intent: 'agentic',
      mentionPinnedTool: 'notebooks',
      searchSources: [],
      searchQuery: userContent.slice(0, 500),
      detectedFilters: null,
      reasoning: 'Frage an die eigenen Notebooks → Werkzeug notebooks',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// ── TIER 3.5: Loop demotion ──
// A low-confidence but TOOLABLE verdict skips the LLM call (~800ms) and
// hands the turn to the agentic loop, whose model picks the tools itself.
// Only retrieval-shaped intents demote — generation/platform-gated intents
// (sharepic, social_post, image, ...) and chat-recall phrasings keep the
// LLM tier so their gates/HITL/routing stay intact.
// Das Chat-Recall-VETO ist weg, und zwar aus demselben Grund, aus dem es
// existierte. Es hielt jede Formulierung aus dem RECALL-Gitter aus der
// Demotion zurück, damit die LLM-Stufe entscheiden konnte, ob wirklich ein
// früheres Gespräch gemeint war. Die Stufe ist gelöscht — ein Veto ohne Ziel
// schickt seine Turns nicht mehr zu einem Entscheider, sondern ins Residual,
// also in eine werkzeuglose Antwort.
//
// Gemessen: „Was war letzte Woche in der Ukraine los?" wurde damit zu
// `produktion` — eine Nachrichtenfrage, aus dem Gedächtnis beantwortet.
// Genau die Antwortform, gegen die diese Serie gebaut ist.
//
// Die eindeutigen Formulierungen sind längst vorher entschieden (Tier 3.4,
// `CHAT_HISTORY_DIRECT`). Was hier ankommt, ist per Konstruktion das
// MEHRDEUTIGE Band, und für das ist der Loop der bessere Ort als eine
// Antwort ohne Werkzeug: er sieht den Verlauf, und wo wirklich Nachrichten
// gefragt sind, kann er suchen.
// Nothing is held back for a live source any more.
//
// `SYSTEM_MCP_PHRASING` used to park exactly these turns here so Tier 3.7
// could ask a model WHICH source they meant, because the answer had to be a
// single intent. It does not have to be one any more: the router's vocabulary
// trigger names the connectors directly and opens the loop for them, so a
// timetable question now takes the ordinary demotion path with its tools
// already mounted. Holding it back would only delay that.
// Der Schalter gilt nur für die eine der zwei Türen, und der Unterschied ist
// der Preis der Demotion: sie TAUSCHT das Verdikt gegen `agentic`.
//
//  - Ein benanntes Abruf-Verdikt (`web`, `examples`, `bundestag`, …) kann
//    `executeIntentPipeline` selbst ausführen. Mit ausgeschalteter Schleife
//    wäre der Tausch also ein Verlust: der Entscheider fängt `agentic`
//    pauschal mit `search` auf, aus einer Websuche würde eine Qdrant-Suche.
//    Hier bleibt das Gate.
//  - Ein Prosa-Verdikt hat nichts zu verlieren. `produktion` heisst „aus dem
//    Gedächtnis antworten", und genau das ist die Antwortform, gegen die
//    diese Stufe gebaut ist. Mit ausgeschalteter Schleife ist der Auffang
//    auf `search` die bessere Antwort, nicht die schlechtere — deshalb
//    demotiert diese Tür unabhängig vom Schalter.
//
// Vorher hing das Gate über beiden. Der Opt-out-Pfad sagte damit zweierlei
// Verschiedenes zugleich: der Klassifikator liess einen abruf-förmigen Turn
// bei `produktion`, während der `agentic_to_search`-Auffang des Entscheiders
// für genau diesen Fall „dann such eben" vorsah und nie erreicht wurde.
// Jedes Prosa-Verdikt ausser dem Gruss geht in den Loop — als Zustandsregel,
// nicht als Textheuristik: kein Wortzähler, keine Selbstgenügsamkeits-Prüfung.
// Was einen Turn im Einzeldurchlauf hält, steht im Router (`keepsSinglePass`).
export function demoteToLoop(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, temporal, complexity } = facts;
  const { heuristic, effectiveConfidence } = facts.heuristicVerdict();
  const demotable =
    (isAgenticLoopEnabled() && DEMOTABLE_HEURISTIC_INTENTS.has(heuristic.intent)) ||
    proseGoesToLoop(heuristic.intent) ||
    // Schleife aus: wie bisher nur der abruf-förmige Turn (→ `search` im Auffang).
    (NO_RETRIEVAL_VERDICTS.has(heuristic.intent) && looksLikeToolableQuestion(userContent));
  if (!demotable) return null;

  log.info(
    `[Classifier] Loop demotion (tier3.5_loop_demotion): heuristic ${heuristic.intent}@${effectiveConfidence.toFixed(2)} (< ${HEURISTIC_CONFIDENCE_THRESHOLD}, demotable) → agentic`
  );
  recordDecision('classifier.tier', 'tier3.5_loop_demotion', {
    inputs: {
      heuristicIntent: heuristic.intent,
      confidence: heuristic.confidence,
      effectiveConfidence,
      demotable,
    },
  });
  return {
    intent: 'agentic',
    ...proseOrigin(heuristic.intent),
    searchSources: detectSearchSources(userContent, heuristic.intent),
    searchQuery: (heuristic.searchQuery ?? userContent).slice(0, 500),
    detectedFilters: heuristicExtractFilters(userContent),
    reasoning: `Loop demotion: heuristic ${heuristic.intent}@${effectiveConfidence.toFixed(2)} below threshold`,
    hasTemporal: temporal.hasTemporal,
    complexity,
    classificationTimeMs: Date.now() - startTime,
  };
}

// Tier 3.7 stood here: a 900-ms model call that decided WHICH live source a
// turn needed, because the answer had to be one intent. Live sources are
// managed connectors now and mount only on an @mention or when pinned —
// never on prose (their names are ordinary words, see
// McpServerRegistry.getClassifierContext). `sourceScopeResolver.ts` is
// deleted with it.

// ── TIER 3.8: generation scope ────────────────────────────────────────
// The other half of what the big prompt was still being paid for. Placed at
// its door for the same reason as Tier 3.7: Tier 4 is the only place these
// verdicts were ever produced, so a resolver sitting in front of it has
// exactly the prompt's reach and nothing can slip past that the prompt would
// have caught. `GENERATION_SIGNAL` is the recall gate — a miss costs the 27k
// prompt, a false positive costs one ~900-character call and lands here
// anyway.
//
// A decided `keine` ends the turn as `produktion`: the model said there is
// no artifact, and asking the tool taxonomy the same question again is what
// this tier exists to stop. `null` (timeout/failure/garbage) falls through.
export async function resolveGeneration(facts: TurnFacts): Promise<TierDecision | null> {
  const { state, startTime, userContent, temporal, complexity } = facts;
  const generation = await facts.generationScope();
  if (generation === 'not_asked' || generation === null) return null;

  const resolvedIntent =
    generation === 'keine'
      ? isAgenticLoopEnabled()
        ? 'agentic'
        : 'produktion'
      : generation.intent;
  // „Da fehlt noch Marburg in der Tabelle": kein Erstell-Imperativ, die
  // Tabelle gibt es schon — das Modell las nur das Nomen und baute live
  // (11.10.2026) eine zweite. Der Loop hat edit_sheet & Co.
  const existingKind = EDIT_LOOP_KIND_BY_CREATE_INTENT[resolvedIntent];
  if (
    existingKind &&
    state.threadArtifacts?.some((a) => a.kind === existingKind) === true &&
    !NEW_ARTIFACT_ASK.test(userContent)
  ) {
    recordDecision('classifier.tier', 'tier3.8_existing_artifact_edit', {
      inputs: { resolved: resolvedIntent },
    });
    return {
      intent: 'agentic',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: `${resolvedIntent} ohne Erstell-Auftrag, ${existingKind} existiert → Bearbeitung im Loop`,
      artifactEditOrder: true,
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }
  log.info(`[Classifier] Generation scope → ${resolvedIntent} (LLM tier skipped)`);
  recordDecision('classifier.tier', 'tier3.8_generation_scope', {
    inputs: { resolved: resolvedIntent, decidedNoArtifact: generation === 'keine' },
  });
  return {
    intent: resolvedIntent,
    searchSources: [],
    searchQuery: (extractSearchTopic(userContent) || userContent).slice(0, 500),
    detectedFilters: heuristicExtractFilters(userContent),
    reasoning:
      generation === 'keine'
        ? 'Kein Artefakt gefragt (deterministisch aufgelöst)'
        : `Artefakt erkannt: ${resolvedIntent}`,
    ...(generation === 'keine' && proseOrigin('produktion')),
    hasTemporal: temporal.hasTemporal,
    complexity,
    classificationTimeMs: Date.now() - startTime,
  };
}

// ── RESIDUAL: no tier claimed the turn ────────────────────────────────
// This is where the 27k-character CLASSIFIER_PROMPT used to sit. What it
// was asked here, after every tier above had passed, was "nothing matched —
// now what?", and it answered that with the entire tool taxonomy: a
// hand-maintained second copy of the tool catalogue, re-deciding a question
// the agentic planner decides again one step later.
//
// The verdict is the heuristic table's own, with one substitution. A
// no-retrieval verdict down here is the table's RESIDUAL (`direct@0.50`
// means "no rule fired"), not a finding. "Nothing matched" is no evidence
// that nothing is needed, so it goes to the loop (`agentic`); the router's
// `keepsSinglePass` is the only place that keeps a turn out. Anything else
// the table produced (a low-confidence artifact or gated verdict) stands — it found SOMETHING, just not confidently, and the
// router's licence and negative-action gates are what check it.
// Der Auflöser war gefragt und blieb ohne Urteil (Zeitlimit, Ausfall): dann
// entscheidet der Loop, nicht die schwache Regel. Live 22.11.: „… 8 Folien mit
// Diagrammen" lief nach 1501 ms Zeitlimit als `chart@0.65` und bekam kein Deck
// (#5958); der Loop bietet die Erstell-Werkzeuge an und das Modell wählt.
export async function decideResidual(facts: TurnFacts): Promise<TierDecision> {
  const { startTime, userContent, temporal, complexity } = facts;
  const { heuristic, effectiveConfidence } = facts.heuristicVerdict();
  const residualIntent: SearchIntent =
    proseGoesToLoop(heuristic.intent) ||
    ((await facts.generationScope()) === null && isAgenticLoopEnabled())
      ? 'agentic'
      : NO_RETRIEVAL_VERDICTS.has(heuristic.intent) && heuristic.intent !== 'greeting'
        ? 'produktion'
        : heuristic.intent;
  const classificationTimeMs = Date.now() - startTime;
  log.info(
    `[Classifier] Residual: heuristic ${heuristic.intent}@${effectiveConfidence.toFixed(2)} → ${residualIntent} in ${classificationTimeMs}ms`
  );
  recordDecision('classifier.tier', 'residual', {
    inputs: { heuristicIntent: heuristic.intent, resolved: residualIntent },
  });

  return {
    intent: residualIntent,
    searchSources: detectSearchSources(userContent, residualIntent),
    searchQuery: (heuristic.searchQuery ?? extractSearchTopic(userContent) ?? userContent).slice(
      0,
      500
    ),
    detectedFilters: heuristicExtractFilters(userContent),
    reasoning: `Kein Gitter beansprucht den Turn (Heuristik ${heuristic.intent}@${effectiveConfidence.toFixed(2)})`,
    ...proseOrigin(heuristic.intent),
    hasTemporal: temporal.hasTemporal,
    complexity,
    classificationTimeMs,
    ...(heuristic.targetGroupName != null && { targetGroupName: heuristic.targetGroupName }),
  };
}
