/**
 * Tier 1: mutation intents, a referenced resource plus an action keyword.
 *
 * These are the most specific signals — a user explicitly requesting a change
 * to a referenced resource. Must be checked BEFORE passive context checks,
 * otherwise an image attachment or OCR text would shadow the mutation intent.
 */

import { isDocumentContextEditAllowed } from '../../../../../routes/chat/services/agenticLoop/routing.js';
import { agenturaCreateTarget } from '../../../../../routes/chat/services/agenturaContext.js';
import { recordDecision } from '../../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../../utils/logger.js';
import { BOARD_MODIFY_PATTERN, DOC_MODIFY_PATTERN } from '../classifierHeuristics.js';
import { classifyDocsIntentTiebreak } from '../docsIntentTiebreak.js';

import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

// Open board in the boards-editor surface + modification keywords → live edit
// via the boards assistant (client-side executor on the live Yjs board). Must
// fire before any board/doc retrieval branches. Honors the per-board
// "AI may edit" toggle (enabledTools.edit_current_board === false).
export function editCurrentBoard(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, hasCurrentBoard } = facts;
  const editCurrentBoardAllowed = state.enabledTools?.edit_current_board !== false;
  if (
    hasCurrentBoard &&
    editCurrentBoardAllowed &&
    userContent.length > 0 &&
    BOARD_MODIFY_PATTERN.test(userContent)
  ) {
    const classificationTimeMs = Date.now() - startTime;
    log.info(`[Classifier] Live board edit (regex fast-path) → edit_current_board`);
    return {
      intent: 'edit_current_board',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'currentBoard + modification keywords → edit_current_board',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs,
    };
  }

  return null;
}

export function modifyMentionedBoard(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, hasBoards } = facts;
  if (hasBoards && userContent.length > 0 && BOARD_MODIFY_PATTERN.test(userContent)) {
    const classificationTimeMs = Date.now() - startTime;
    log.info(
      `[Classifier] Board mutation detected (${state.boardIds.length} board(s)), forcing modify_board intent`
    );
    return {
      intent: 'modify_board',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'Board mention + modification keywords → modify_board',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs,
    };
  }

  return null;
}

// Open document in docs editor + modification keywords → live edit via
// BlockNote AI. This MUST fire before the modify_doc branch below: a docs
// editor surface always has currentDocument, and we want the live-edit path
// (Yjs-synced, undoable in-place) instead of /chat's modify_doc HITL flow
// (DB-only update, breaks Yjs).
// Honor the sidebar's "AI may edit" toggle: when the client explicitly
// disables its surface key, fall through to normal intent classification so
// the assistant answers conversationally instead of patching the open
// document. All three currentDocument surfaces count — docs, sheets and
// presentations each send their own key now (#3438).
//
// Seit #3428 EMITTIERT dieses Verdikt nichts mehr von sich aus: den
// `trigger_doc_edit`-Versand macht das Loop-Werkzeug `edit_document`, und
// ob es montiert wird, entscheidet die FLÄCHE (`decideEditToolLoop`), nicht
// der Intent. Was `edit_current_doc` noch tut, ist steuern — es ist eines
// von drei Signalen der Bearbeitungs-Zusicherung (`loopGuarantees`) und
// wählt im Einzeldurchlauf den Antworttext. Diese Schnellbahn und
// `docsIntentTiebreak` bleiben deshalb bis zu einem Eval-Lauf stehen; ihre
// Abschaffung hängt an ihm (#3428), nicht an diesem Umbau.
export async function editCurrentDocument(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    conversationContext,
    temporal,
    complexity,
    hasCurrentDocument,
  } = facts;
  const editCurrentDocAllowed = isDocumentContextEditAllowed(state.enabledTools);

  if (hasCurrentDocument && editCurrentDocAllowed && userContent.length > 0) {
    // Layer 1: fast-path regex. Covers the common explicit-edit verbs
    // (bearbeit, verbesser, kürz, erweiter, …) with zero latency.
    if (DOC_MODIFY_PATTERN.test(userContent)) {
      const classificationTimeMs = Date.now() - startTime;
      log.info(`[Classifier] Live document edit (regex fast-path) → edit_current_doc`);
      return {
        intent: 'edit_current_doc',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'currentDocument + modification keywords → edit_current_doc',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs,
      };
    }

    // Layer 2: LLM tiebreak. Catches indirect/colloquial/multilingual
    // phrasings the regex can't ("mach das knackiger", "polish this",
    // "kannst du das anders?", "ja, mach das" as a follow-up). Hard 800ms
    // timeout, fail-safe to chat path. See docsIntentTiebreak.ts.
    const tiebreak = await classifyDocsIntentTiebreak({ userContent, conversationContext });
    if (tiebreak === 'edit') {
      const classificationTimeMs = Date.now() - startTime;
      log.info(`[Classifier] Live document edit (LLM tiebreak) → edit_current_doc`);
      return {
        intent: 'edit_current_doc',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'currentDocument + LLM tiebreak ruled edit → edit_current_doc',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs,
      };
    }
    // tiebreak === 'question' or null → fall through to chat-path
    // classification (existing behavior).
  }

  return null;
}

export function modifyMentionedDocument(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, hasDocMentions } = facts;
  if (hasDocMentions && userContent.length > 0 && DOC_MODIFY_PATTERN.test(userContent)) {
    const classificationTimeMs = Date.now() - startTime;
    log.info(
      `[Classifier] Collaborative document mutation detected (${state.docMentionIds.length} doc(s)), forcing modify_doc intent`
    );
    return {
      intent: 'modify_doc',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'Collaborative document mention + modification keywords → modify_doc',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs,
    };
  }

  return null;
}

// Ein Rezept oder einen Grünerator-Agenten ANLEGEN geht in die Schleife,
// wo `recipes`/`user_agents` montiert sind — VOR allen Kontext-Zweigen
// von Tier 2: „erstell mir ein Rezept für Instagram-Posts" nennt eine
// Textsorte, und der Social-Post-Pfad machte daraus einen Post
// (`produktion`); „ein Rezept für die Zusammenfassung …" mit Anhang wurde
// zur Zusammenfassung; ein Anhang (klein, @Dokument, oder vektorisiert als
// `documentChatIds`), eine Wolke- oder Connect-Datei zwang den Turn sonst
// in die Zwangssuche des Einzeldurchlaufs. Die Schleife bringt beides
// selbst mit (Anhang-Seed samt `document_chat`, `cloud_files`). Anders als
// beim Dauerauftrag OHNE Pin: ein Pin erzwingt den ersten Aufruf, und ein
// Fehlalarm („ein Rezept für Kürbissuppe") legte dann ohne Rückfrage ein
// Rezept an — das Werkzeug zu wählen bleibt dem Planer.
//
// Auch mit gewähltem Notebook: `agenturaCreateOrder` hebt in `turnPlan` die
// Notebook-Sperre auf, und die Schleife liest das Notebook selbst
// (`notebook_quellen`, im Prompt benannt), bevor sie das Rezept anlegt.
export function createAgenturaItem(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, temporal, complexity, askText } = facts;
  const agenturaTarget = agenturaCreateTarget(askText);
  if (agenturaTarget) {
    log.info(`[Classifier] Agentura create order → loop (${agenturaTarget})`);
    recordDecision('classifier.tier', 'tier2_agentura_create', {
      inputs: { target: agenturaTarget },
    });
    return {
      intent: 'agentic',
      searchSources: [],
      searchQuery: userContent.slice(0, 500),
      detectedFilters: null,
      reasoning:
        agenturaTarget === 'recipes'
          ? 'Auftrag, ein Rezept anzulegen → Schleife mit recipes'
          : 'Auftrag, einen Grünerator-Agenten anzulegen → Schleife mit user_agents',
      agenturaCreateOrder: true,
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}
