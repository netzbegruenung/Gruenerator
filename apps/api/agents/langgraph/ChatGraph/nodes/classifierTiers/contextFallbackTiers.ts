/**
 * Tier 2: context-only fallback branches — fire only when no search-capable
 * mention above already routed the request.
 */

import { ownedDefaultRecipeMention } from '../../../../../routes/chat/agents/lvRecipePreference.js';
import { recommendedToolsFor } from '../../../../../routes/chat/agents/recipeCatalog.js';
import { reworksSuppliedText } from '../../../../../routes/chat/services/agenticLoop/routing.js';
import { presentsPasteOnly } from '../../../../../routes/chat/services/attachmentProcessingService.js';
import { createLogger } from '../../../../../utils/logger.js';

import { classifyWithForcedSearch } from './forcedSearch.js';
import { classifyCreationOrderOverAttachment } from './materialTiers.js';

import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

/**
 * Excerpt of an attachment's text for the query refiner. The typed user
 * message of an attachment turn often carries no topic at all ("Antworte auf
 * diese E-Mail: …") — the subject lives in the attachment. Mirrors
 * extractDocumentTopicHint, minus the markdown stripping (attachments arrive
 * as plain extracted text).
 */
function extractAttachmentTopicHint(attachmentContext: string): string {
  return attachmentContext.replace(/\s+/g, ' ').trim().slice(0, 300);
}

export async function workOnAttachment(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    askText,
    hasAttachmentContext,
  } = facts;
  if (hasAttachmentContext && userContent.length > 0) {
    // Ein Erstell-Auftrag über dem Anhang ist ein Erstell-Turn, kein
    // Schreibauftrag am Material. Dieser Rückfall lief vor jeder Erstell-Regel
    // und machte „erstelle ein Sharepic aus dieser PM" oder „mach daraus eine
    // Präsentation" mit Paste-Chip zu `produktion` ohne Werkzeug (live
    // 15.10.2026). Dasselbe Prädikat wie der Router, damit beide dieselbe Art
    // lesen. Arten ohne eigenen Intent (Dokument, Board) bleiben `produktion`;
    // die hebt der Router mit dem Werkzeug in den Loop.
    //
    // Bewusst VOR dem Notebook-Zweig darunter: dessen erzwungene Suche baute
    // nie ein Artefakt (`search` hat keine Erstell-Art), ein Notebook-Agent
    // beantwortete „mach daraus eine Präsentation" also mit Text. Der bestellte
    // Gegenstand und sein Stoff im Anhang gehen der Notebook-Erdung vor.
    const orderedTurn = classifyCreationOrderOverAttachment(facts, 'tier2_attachment_create_order');
    if (orderedTurn) return orderedTurn;

    // Agent-bound default notebooks (or a deliberate composer pick): the
    // attachment is working material (e.g. a pasted citizen email), but the
    // answer must still be grounded in the notebook. `produktion` would skip
    // the search stage entirely (intentExecutionService), so the mandatory
    // research step of notebook-bound agents would silently never run. The
    // topic for the query refiner lives in the attachment, not in the typed
    // instruction ("Antworte auf diese E-Mail: …"), so pass an excerpt as
    // topical context.
    //
    // Not when the order reworks the attachment itself („rechtschreibung
    // korrigieren", „übersetze das", „kürze den Text"): that is text work on
    // material already here, and the forced search put it into the loop under
    // `toolChoice: required` — live 29.09.2026 the planner then summarised the
    // pasted newsletter instead of correcting it.
    //
    // The same holds for a chosen recipe that declares research (its
    // `recommendedTools` name `gruenerator_search`): `@wahlpruefstein` with a
    // pasted catalogue on the default agent has no notebook, so it used to
    // fall through to `produktion` — eval 05.11.2026: 0 of 12 catalogues got
    // a single search, every answer opened with "Da ich … keine Recherche
    // durchgeführt habe".
    const defaultNotebookScopeCount =
      (state.defaultNotebookCollectionIds?.length ?? 0) +
      (state.defaultNotebookDocumentIds?.length ?? 0);
    // Auch das vorab geladene Rezept eines Ein-Rezept-Agenten zählt
    // (Bürger*innenanfragen): es steht nicht in `activeSkillMention`, verlangt
    // aber die Recherche — „Hier ist die Mail" bleibt dort eine Suche.
    const turnRecipe =
      state.activeSkillMention ??
      (state.agentConfig ? ownedDefaultRecipeMention(state.agentConfig) : null);
    const recipeWantsSearch =
      turnRecipe != null &&
      recommendedToolsFor(turnRecipe, () => true).includes('gruenerator_search');
    //
    // Und nicht, wenn die Zeile den Paste nur vorstellt („Hier sind die
    // Termine"): sie fragt nichts und bestellt nichts, die erzwungene Suche
    // holte Programme zu einer Terminliste (#5484). Gilt nur fürs Notebook;
    // ein Rezept mit Recherche sucht auch bei „Hier der Katalog:" weiter.
    const notebookSearchWanted = defaultNotebookScopeCount > 0 && !presentsPasteOnly(askText);
    if ((notebookSearchWanted || recipeWantsSearch) && !reworksSuppliedText(askText)) {
      return classifyWithForcedSearch({
        reason: notebookSearchWanted ? 'AttachmentDefaultNotebook' : 'AttachmentResearchRecipe',
        docCount: defaultNotebookScopeCount,
        userContent,
        conversationContext,
        topicalContext: [
          topicalContext,
          `- Inhalt der hochgeladenen Datei: "${extractAttachmentTopicHint(state.attachmentContext!)}"`,
        ]
          .filter(Boolean)
          .join('\n'),
        temporal,
        complexity,
        startTime,
      });
    }

    log.info(
      `[Classifier] File attachment detected (${state.attachmentContext!.length} chars), forcing produktion intent`
    );
    return {
      intent: 'produktion',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'File attachment present — respondNode will use attachmentContext',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Image attachments (no edit verb above) — vision model interprets in respond.
export function readAttachedImage(facts: TurnFacts): TierDecision | null {
  const { state, startTime, temporal, complexity, hasImageAttachments } = facts;
  if (hasImageAttachments) {
    // Derselbe Erstell-Auftrag wie beim Datei-Anhang: „erstelle ein Sharepic …"
    // mit Foto darf nicht im Vision-Text enden (live 05.11.2026).
    const orderedTurn = classifyCreationOrderOverAttachment(
      facts,
      'tier2_image_attachment_create_order'
    );
    if (orderedTurn) return orderedTurn;

    log.info(
      `[Classifier] Image attachment detected (${state.imageAttachments.length} images), forcing produktion intent`
    );
    return {
      intent: 'produktion',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'Image attachment present — vision model will interpret the image',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Board mentions (no mutation, no co-present search source).
export function answerWithBoard(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, hasBoards } = facts;
  if (hasBoards && userContent.length > 0) {
    const classificationTimeMs = Date.now() - startTime;
    log.info(
      `[Classifier] Board mention detected (${state.boardIds.length} board(s)), forcing produktion intent`
    );
    return {
      intent: 'produktion',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'Board mention forces direct intent — board context injected by controller',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs,
    };
  }

  return null;
}

// Collaborative document mentions (no mutation, no co-present search source).
export function answerWithDocument(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, hasDocMentions } = facts;
  if (hasDocMentions && userContent.length > 0) {
    const classificationTimeMs = Date.now() - startTime;
    log.info(
      `[Classifier] Collaborative document mention detected (${state.docMentionIds.length} doc(s)), forcing produktion intent`
    );
    return {
      intent: 'produktion',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning:
        'Collaborative document mention forces direct intent — content injected by controller',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs,
    };
  }

  return null;
}
