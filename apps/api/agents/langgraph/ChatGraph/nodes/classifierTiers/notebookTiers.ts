/**
 * Tier 2: a notebook the turn names, or the one its thread already works with.
 */

import {
  isUserNotebookId,
  resolveNotebookCollections,
} from '../../../../../config/notebookCollectionMap.js';
import { collectionsForLocale } from '../../../../../routes/chat/agents/searchTools.js';
import {
  looksLikeNotebookToolAsk,
  looksLikeNotebookWriteAsk,
} from '../../../../../routes/chat/services/notebookToolAsk.js';
import { recordDecision } from '../../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../../utils/logger.js';

import { classifyWithForcedSearch } from './forcedSearch.js';

import type { GatherSource } from '../../types.js';
import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

/** Liest `notebook_quellen` dieses System-Notebook? Eine Sammlung, und die
 *  steht der Locale zu — dieselbe Prüfung wie im Werkzeug
 *  (`resolveSystemCollection` gegen `collectionsForLocale`). */
function toolReadsSystemNotebook(id: string, locale: string | null): boolean {
  const keys = resolveNotebookCollections([id]);
  return keys.length === 1 && collectionsForLocale(locale).includes(keys[0]!);
}

// If notebooks are mentioned, force search intent with LLM query optimization.
// Also detect compound queries: notebook + non-default agent = gather-then-apply pipeline.
export async function askSelectedNotebook(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    askText,
    hasNotebooks,
  } = facts;
  if (hasNotebooks) {
    const isNonDefaultAgent = state.agentConfig.identifier !== 'gruenerator-universal';

    // Ein Werkzeugauftrag an ein EIGENES Notebook („sortiere die Quellen",
    // „was steht auf Seite 12") geht in die Schleife, mit `notebook_quellen`
    // als erstem Aufruf — dieselbe Form wie der Dauerauftrag in Tier 3.4. Der
    // Pin macht den Turn zu `mustLoop` (`turnPlan`), das hebt die
    // Notebook-Sperre in `decideRunAgentic` auf; das Werkzeug fällt ohne
    // `notebookId` auf das gewählte Notebook zurück. Nicht bei benannten
    // Agenten (`isCompound` hält sie im Einzeldurchlauf, der Pin liefe dort
    // ins Leere). Ein System-Notebook nur, wenn das Werkzeug es lesen kann —
    // EINE Sammlung, in der Locale des Turns — und nicht für einen
    // Schreibauftrag (schreibgeschützt). Alles andere bleibt die gemessene
    // Notebook-Suche unten.
    if (
      !isNonDefaultAgent &&
      state.notebookIds.some(
        (id) =>
          isUserNotebookId(id) ||
          (toolReadsSystemNotebook(id, state.userLocale ?? null) &&
            !looksLikeNotebookWriteAsk(askText))
      ) &&
      // Ohne Erwähnungen gelesen: `messages` tragen sie als „@Label", und ein
      // Notebook namens „Kapitel 3 Satzung" pinnte sonst bei jeder Erwähnung.
      looksLikeNotebookToolAsk(askText)
    ) {
      log.info('[Classifier] Notebook tool ask → loop with notebook_quellen pinned');
      recordDecision('classifier.tier', 'tier2_notebook_tool_ask', {});
      return {
        intent: 'agentic',
        mentionPinnedTool: 'notebook_quellen',
        searchSources: [],
        searchQuery: userContent.slice(0, 500),
        detectedFilters: null,
        reasoning: 'Werkzeugauftrag an ein gewähltes Notebook → Werkzeug notebook_quellen',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }

    const gatherSources: GatherSource[] = ['notebook-search'];

    // Empty user content after mention stripping (e.g., "@hamburg @presse")
    if (userContent.length === 0) {
      const classificationTimeMs = Date.now() - startTime;
      log.info(
        `[Classifier] Notebook mention with empty text, forcing search intent (compound: ${isNonDefaultAgent})`
      );
      return {
        intent: 'search',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'Notebook mention with empty text forces search intent',
        hasTemporal: false,
        complexity: 'simple' as const,
        classificationTimeMs,
        gatherSources,
        ...(isNonDefaultAgent ? { contentType: null } : {}),
      };
    }

    log.info(
      `[Classifier] Notebook mention detected, forcing search intent with LLM query optimization (compound: ${isNonDefaultAgent})`
    );

    return classifyWithForcedSearch({
      reason: 'Notebook',
      docCount: state.notebookIds.length,
      userContent,
      conversationContext,
      topicalContext,
      temporal,
      complexity,
      startTime,
      gatherSources,
    });
  }

  return null;
}

// Kein Notebook im Turn, aber der Thread hat schon mit `notebook_quellen`
// gearbeitet: ein Werkzeugauftrag („zeig mir fünf Stellen …", „nenne mir die
// 10 relevantesten Quellen …") pinnt das Werkzeug, das dann das Notebook des
// Threads nimmt. Ohne Pin griff der Planer zu `gruenerator_search` und riet
// die Sammlung — live einmal „deutschland" statt Berlin (Testserver
// 24.09.2026). Kein Scope wie oben: eine Inhaltsfrage im selben Thread
// bleibt frei. Ein System-Notebook nicht für Schreibaufträge.
export function askThreadNotebook(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, askText } = facts;
  const threadNotebookId = state.threadNotebookId;
  if (
    threadNotebookId &&
    state.agentConfig.identifier === 'gruenerator-universal' &&
    looksLikeNotebookToolAsk(askText) &&
    (isUserNotebookId(threadNotebookId) || !looksLikeNotebookWriteAsk(askText))
  ) {
    log.info('[Classifier] Tool ask in a notebook thread → loop with notebook_quellen pinned');
    recordDecision('classifier.tier', 'tier2_thread_notebook_tool_ask', {});
    return {
      intent: 'agentic',
      mentionPinnedTool: 'notebook_quellen',
      searchSources: [],
      searchQuery: userContent.slice(0, 500),
      detectedFilters: null,
      reasoning: 'Werkzeugauftrag im Thread eines Notebooks → Werkzeug notebook_quellen',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}
