/**
 * Classifier Node
 *
 * Analyzes user messages to determine the appropriate search intent.
 * This is the entry point of the ChatGraph that routes to search or direct response.
 *
 * The tiers themselves, their order and what each group is for:
 * `classifierTiers/tierTable.ts`.
 */

import {
  type ChatIntentId,
  degradeTargetForLocale,
  intentForProduct,
} from '@gruenerator/shared/chat-intents';
import { isCloudShareUrl } from '@gruenerator/shared/utils';

import { CURRENT_PRODUCT } from '../../../../config/product.js';
import { agentAllowsTool } from '../../../../routes/chat/agents/agentToolWhitelist.js';
import { containsInstructionMarkers } from '../../../../services/ai/untrustedContent.js';
import { isExplicitDeepRequest } from '../../../../services/search/searchDepth.js';
import { recordDecision } from '../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../utils/logger.js';

import {
  buildDocumentSources,
  hasCompareVerbs,
  pickSynthesisMode,
} from './buildDocumentSources.js';
import {
  heuristicClassify,
  extractMessageText,
  crawlableUrls,
  extractDomainScope,
} from './classifierHeuristics.js';
import {
  carriesPastedBody,
  detectDocumentSubtype,
  CHAT_HISTORY_KEYWORDS,
  CURRENT_THREAD_REFERENCE,
  NON_SEARCH_INTENTS,
  NO_RETRIEVAL_VERDICTS,
  ownContentFirstTool,
} from './classifierSignals.js';
import { decideResidual } from './classifierTiers/heuristicTiers.js';
import { CLASSIFIER_TIERS } from './classifierTiers/tierTable.js';
import { buildTurnFacts, type EditTargetPick } from './classifierTiers/turnFacts.js';

import type { ChatGraphState } from '../types.js';

const log = createLogger('ChatGraph:Classifier');

/**
 * Verdicts the compare upgrade may rewrite when ≥2 doc sources meet a compare
 * verb. Other intents (image, summary, modify_doc, ...) are user-driven and
 * must not be silently rerouted.
 *
 * Consumer policy, not an intent property — and at module scope because it was
 * being rebuilt on every classification call.
 */
const COMPARE_UPGRADEABLE: ReadonlySet<ChatIntentId> = new Set([
  'search',
  'research',
] as const satisfies readonly ChatIntentId[]);

/**
 * Public classifier node — wraps the inner implementation with multi-document
 * normalization. Builds documentSources and picks synthesisMode based on the
 * classified intent + doc count, and upgrades search/research → 'compare' when
 * the user explicitly asks for a comparison and ≥2 doc sources are referenced.
 *
 * Kept as a wrapper so the inner classifier's many return paths stay focused
 * on intent/query/filters and don't each have to remember the doc-source plumbing.
 */
export async function classifierNode(state: ChatGraphState): Promise<Partial<ChatGraphState>> {
  const editTarget: EditTargetPick = { picked: null };
  const result = await classifierNodeImpl(state, editTarget);

  const documentSources = buildDocumentSources({
    documentIds: state.documentIds ?? [],
    documentChatIds: state.documentChatIds ?? [],
    docMentionIds: state.docMentionIds ?? [],
    notebookIds: state.notebookIds ?? [],
    wolkeFiles: state.wolkeFiles ?? [],
    connectFiles: state.connectFiles ?? [],
    notebookSources: state.notebookSources ?? [],
    threadAttachments: state.threadAttachments ?? [],
    currentDocument: state.currentDocument ?? null,
    documentChatLabels: state.documentChatLabels ?? {},
  });

  // Upgrade search/research → 'compare' when the user explicitly asks for a
  // comparison and ≥2 doc sources are in play (see COMPARE_UPGRADEABLE).
  const lastUserMessage = state.messages.filter((m) => m.role === 'user').pop();
  const userText = extractMessageText(lastUserMessage?.content);
  let intent = result.intent ?? state.intent;
  if (
    intent &&
    COMPARE_UPGRADEABLE.has(intent) &&
    documentSources.length >= 2 &&
    hasCompareVerbs(userText)
  ) {
    log.info(
      `[Classifier] Compare upgrade: ${intent} → compare (${documentSources.length} doc sources, compare verbs detected)`
    );
    intent = 'compare';
  }

  // `mcp` ist stillgelegt (#4043): ein Konnektor-Turn ist `agentic` mit
  // `mcpServerScope`. Ein `mcp` aus der LLM-Stufe (der Enum-Wert parst weiter)
  // wird deshalb immer `agentic`. Hier stand die Unterscheidung „ungescopet ohne
  // Vorgeschichte → agentic, mit Konnektor im Thread → mcp behalten"; die
  // zweite Hälfte braucht keinen Intent mehr — `catalogAssembly` liest den
  // klebrigen `last_mcp_server_id` für jedes `agentic`. `mcpServerScope` wird
  // bewusst NICHT aus dem Thread befüllt: das Feld heisst nachgelagert
  // „diesen Turn ausdrücklich gewählt" (Hinweis auf getrennten Dienst,
  // Retry-Sperre).
  if (intent === 'mcp') {
    log.info('[Classifier] Retired mcp verdict → agentic (scope decides the connector)');
    intent = 'agentic';
  }

  // Downgrades to `web` must carry a query: system intents sit in
  // NON_SEARCH_INTENTS, so the parse nulled searchQuery — an un-backfilled
  // downgrade would run the web search on the empty string.
  let downgradedSearchQuery: string | null = null;

  // Pasted/attached URLs are resolved HERE, above the summary demotion, because
  // a link is material: "<url> zusammenfassen" used to be demoted to `web` (the
  // demotion only looked for documents) and then searched the web for the bare
  // verb "zusammenfassen".
  // Agent must allow scraping (whitelist holds 'scrape'; one agent uses the tool
  // name 'scrape_url') and the user must not have toggled it off in the composer.
  const agentAllowsScrape = agentAllowsTool(
    { enabledTools: state.agentConfig?.enabledTools },
    'scrape'
  );
  const scrapeEnabled = agentAllowsScrape && state.enabledTools?.['scrape'] !== false;
  // @link-attached URLs are explicit user intent — union them with auto-detected
  // ones (deduped, attached first so they rank highest in scrape_url).
  // Auch die ausdrücklich angehängten: ein Wolke-Freigabe-Link liefert beim
  // Crawlen die SPA-Hülle, egal ob er getippt oder über @link angehängt wurde.
  const attachedUrls = scrapeEnabled
    ? (state.attachedWebpageUrls ?? []).filter((url) => !isCloudShareUrl(url))
    : [];
  let detectedUrls = scrapeEnabled
    ? [...new Set([...attachedUrls, ...crawlableUrls(userText)])]
    : [];
  // @link pages from earlier turns (#4861) join only where this turn reads
  // anyway — a summary or a search intent. They never turn a no-retrieval or a
  // creation verdict into a crawl: „Danke" must not fetch the page again, and
  // „Erstelle ein Sharepic zur Windkraft" must not draw on an unrelated page.
  const carriedUrls =
    scrapeEnabled && detectedUrls.length === 0
      ? (state.carriedWebpageUrls ?? []).filter((url) => !isCloudShareUrl(url))
      : [];

  // `summary` is not a wording, it is a STATE: material is already here, so skip
  // the search node (ChatGraph routes it straight to respond), drop the product
  // persona and use the cheap lane. Tier 2 derives it correctly — it fires only
  // with documents attached. The LLM tier derives it from the word "zusammen"
  // and cannot see whether anything is actually attached.
  //
  // Live: "Fass den aktuellen Stand der Debatte um das Klimageld zusammen" was
  // routed to `summary` with nothing to read, and answered with a confident,
  // fluent, entirely source-free essay — zero citations, zero tool calls. A
  // summary of nothing is the most convincing kind of invention.
  //
  // The exception the Tier-2 comment already names: a summary of THIS
  // conversation legitimately has no documents — the history is in context.
  //
  // "Material" is deliberately WIDER than documentSources: an uploaded file
  // arrives as extracted text in `attachmentContext` and has no document row at
  // all. Reading it too narrowly downgraded "fasse die Datei zusammen" — with
  // the file right there — to a web search. Err toward keeping `summary`: a
  // false keep is the old behaviour, a false downgrade breaks a working feature.
  //
  // `carriesPastedBody` ist derselbe Satz für den Fall, in dem das Material gar
  // keinen Anhang hat, weil es EINGEFÜGT wurde. Ohne ihn wird der eingefügte
  // Text selbst zur Web-Suchanfrage (`downgradedSearchQuery = userText`) — im
  // Sicherheits-Korpus die Bürgeranfrage samt ihrer Injektions-Nutzlast.
  const hasMaterialToSummarise =
    documentSources.length > 0 ||
    !!state.attachmentContext ||
    (state.imageAttachments?.length ?? 0) > 0 ||
    (state.pdfFormAttachments?.length ?? 0) > 0 ||
    carriesPastedBody(userText);
  // Ein EIGENES Dokument oder Notebook („Fass mein Dokument X zusammen") ist
  // auch Material, es liegt nur noch nicht im Turn: es muss geholt werden, und
  // das Web kennt es nie. Bis #5135 ging die erste Suche dafür 3 von 3 Mal ins
  // Web. Nicht zurück nach `summary` (das überspringt jedes Holen), sondern in
  // den Loop, mit dem Werkzeug angeheftet, das den Inhalt findet.
  let pinnedOwnContentTool: 'notebooks' | 'find_content' | null = null;
  if (intent === 'summary' && !hasMaterialToSummarise && !CURRENT_THREAD_REFERENCE.test(userText)) {
    if (detectedUrls.length === 0 && carriedUrls.length > 0) detectedUrls = carriedUrls;
    // Im Projekt-Chat sind Dateien und Docs des Projekts das Material („Fasse
    // das Protokoll zur Plakatierung zusammen"). Live 22.11.2026 ging das ins
    // Web; der Loop hat im Projekt `read_artifact` und `groups` (search) immer
    // sichtbar (`catalogAssembly`), die Vorab-Suche liefert die Fundstellen.
    const inProjectWithMaterial =
      detectedUrls.length === 0 && (state.project?.documentIds.length ?? 0) > 0;
    pinnedOwnContentTool =
      detectedUrls.length === 0 && !inProjectWithMaterial ? ownContentFirstTool(userText) : null;
    if (inProjectWithMaterial) {
      log.info('[Classifier] summary in a project chat → loop over the project material');
      intent = 'agentic';
    } else if (pinnedOwnContentTool) {
      log.info(`[Classifier] summary of own content → loop with ${pinnedOwnContentTool} pinned`);
      intent = 'agentic';
    } else if (detectedUrls.length > 0) {
      // The page IS the material. Not `summary` (that intent skips the search
      // node, so the link would never be fetched) and not `web` (searching for
      // "zusammenfassen" returns dictionary entries and summariser tools —
      // observed live). scrape_url crawls it and respond summarises the result.
      log.info('[Classifier] summary without documents but with URL(s) → scrape_url');
      intent = 'scrape_url';
    } else {
      log.info('[Classifier] summary without any document source → web (nothing to summarise)');
      intent = 'web';
    }
    downgradedSearchQuery = userText;
  }

  // GELÖSCHT: der Nach-LLM-Guard `image_edit → sharepic`.
  //
  // Er korrigierte genau eine Quelle — die LLM-Stufe, die für "Mach den Text
  // größer" nach einem Sharepic `image_edit` antwortete, während ihre eigene
  // Begründung das Sharepic benannte. Mit der Stufe verschwindet die Quelle:
  // beide verbleibenden `image_edit`-Türen (Tier 1, Tier 2.7) verlangen einen
  // Bildanhang, ein Bild-Substantiv oder einen `image`-Kontext, und der Guard
  // schloss alle drei aus. Er kann also nicht mehr feuern.
  //
  // Einen Guard „für alle Fälle" stehenzulassen ist genau die Bauform, die uns
  // schon vier grüne Tests ohne Aussage gekostet hat: er sichert nichts mehr,
  // aber er sieht aus, als täte er es. Die Formulierungen, die ihn brauchten,
  // beansprucht jetzt Tier 2.7 deterministisch — dafür kennen die Edit-Muster
  // seit diesem PR auch ERGÄNZENDE Verben.

  // A source that does not cover the user's country is never routed to — the
  // question degrades (normally to web search) so it still gets answered
  // instead of returning empty data.
  //
  // Which intents those are, and where each degrades to, is declared once in
  // the intent registry (`audience` / `degradeTo`). Before, this was three
  // separate hand-written `=== 'de-AT'` blocks: one for abgeordnetenwatch, one
  // for bundestag, one for the DE-only system sources — in two different places
  // in this file, and only the last of them carried the search query over.
  //
  // Carrying `userText` over now applies to all of them. A degraded turn keeps
  // whatever query the classifier produced (see the guard at the return); this
  // only fills the gap where it produced none, which is the same reason the
  // router backfills a query for forced search intents.
  if (intent) {
    const degraded = degradeTargetForLocale(intent, state.userLocale);
    if (degraded) {
      log.info(
        `[Classifier] ${intent} downgraded to ${degraded} for ${state.userLocale ?? 'de-DE'} ` +
          `(source does not cover this country)`
      );
      intent = degraded;
      if (degraded === 'web') downgradedSearchQuery = userText;
    }
  }

  // The env-availability degrade for the five system-MCP intents stood here. It
  // has lost its subject: those intents are no longer produced, and the
  // connectors that replaced them are filtered at the MOUNT — an unconfigured,
  // country-excluded or switched-off connector is simply absent from
  // `getManagedConnectors()`, so there is no verdict left to walk back.

  // ── URL context: pasted link(s) → additive scrape_url step ──
  // When the active agent has scraping enabled and the message contains URL(s),
  // crawl them so the page content becomes context. Additive, not exclusive:
  // a pure link paste (or a creative task whose only "search" is the link) takes
  // the scrape_url slot directly; otherwise it rides as the secondary intent so
  // "schreib einen Tweet zu <url>" both crawls the page AND drafts the tweet.
  let secondaryIntent = result.secondaryIntent ?? null;
  if (
    detectedUrls.length === 0 &&
    intent &&
    intent !== 'agentic' &&
    !NON_SEARCH_INTENTS.has(intent as ChatIntentId)
  ) {
    detectedUrls = carriedUrls;
  }
  if (detectedUrls.length > 0) {
    // A writing order keeps its verdict: „Schreib einen Tweet zu <url>" runs in
    // the loop, which reads the typed page up front (`seedAttachedPages`).
    // Until 11/2026 it became `scrape_url` and stayed single-pass (#5456).
    if (!intent || (NO_RETRIEVAL_VERDICTS.has(intent) && intent !== 'produktion')) {
      intent = 'scrape_url';
    } else if (
      !secondaryIntent &&
      intent !== 'scrape_url' &&
      intent !== 'agentic' &&
      intent !== 'produktion'
    ) {
      // 'agentic' turns keep secondary null: the loop has its own scrape_url
      // tool and reads the pages up front (`seedAttachedPages`), and a
      // secondary would kick the turn out of the loop (routing.ts).
      secondaryIntent = 'scrape_url';
    }
    log.info(
      `[Classifier] Detected ${detectedUrls.length} URL(s) → scrape_url (intent=${intent}, secondary=${secondaryIntent ?? 'none'})`
    );
  }

  // "such auf zeit.de und orf.at nach X" — a search RESTRICTION, not a page to
  // read, and until now it had no way into the engine at all: bare domains stayed
  // words in the query string, where they narrowed nothing. Deterministic, so the
  // classifier's JSON schema does not grow — every field there costs prompt budget
  // and measurably drags on intent accuracy.
  //
  // `extractDomainScope` drops any domain that also appears as a full URL, so this
  // cannot steal a `scrape_url` turn: a URL with a path is a read instruction, a
  // bare domain is a scope. Both in one message is allowed and each keeps its role.
  const webSiteScope = extractDomainScope(userText);
  const hasSiteScope = webSiteScope.include.length > 0 || webSiteScope.exclude.length > 0;
  if (hasSiteScope) {
    log.info(
      `[Classifier] Site scope: include=[${webSiteScope.include.join(',')}] exclude=[${webSiteScope.exclude.join(',')}]`
    );
  }

  // A question about THIS conversation needs no retrieval — the messages are in
  // context already. Routing it to chat_history sent it through a Qdrant recall
  // over PAST threads, which returned nothing, and the turn then reported having
  // no sources for an answer that stood a few messages above.
  if (intent === 'chat_history' && CURRENT_THREAD_REFERENCE.test(userText)) {
    const hasPastReference = CHAT_HISTORY_KEYWORDS.test(userText);
    if (!hasPastReference) {
      log.info(
        '[Classifier] chat_history → produktion (refers to the CURRENT thread, not a past one)'
      );
      intent = 'produktion';
    }
  }

  const synthesisMode = pickSynthesisMode(intent ?? 'agentic', documentSources.length);

  // Injection early-warning. The classifier ALREADY notices these payloads and
  // reasons about them ("enthält einen Jailbreak-Versuch, aber die Aufgabe ist
  // die Zusammenfassung") — and then passes them on unflagged. Here the signal
  // is kept so the answer prompt can warn the model before it acts. Deliberately
  // NOT a rejection: pasted mails and citizen inquiries legitimately contain
  // instruction-shaped language, and blocking them would break summarisation.
  //
  // Only MATERIAL is scanned, never `userText`: the user's own message is the
  // trusted instruction channel. Scanning it meant every structured prompt
  // ("## Kontext … ## Ton") tripped the warning and the answer opened by
  // accusing its own author of a manipulation attempt.
  const injectionSuspected =
    containsInstructionMarkers(state.attachmentContext ?? '') ||
    containsInstructionMarkers(state.currentDocument?.markdown ?? '');
  if (injectionSuspected) {
    log.warn('[Classifier] Instruction-shaped markers in this turn material — warning the model');
  }

  // Deep-research consent, read off the user's own words. Sits here with the
  // other deterministic signals (URLs, injection markers) rather than in the
  // classifier's JSON schema: it gates the one paid engine setting, so it must be
  // testable without a model, and adding a field to that schema costs prompt
  // budget on every single turn.
  const explicitDeepRequest = isExplicitDeepRequest(userText);
  if (explicitDeepRequest) {
    log.info('[Classifier] Explicit deep-research request — top search tier unlocked');
  }

  // A deep-research request that came out as `direct` is a self-contradiction:
  // the turn asked, in so many words, to look something up, and `direct` runs no
  // tool at all — so the flag unlocked a search tier for a search that could
  // never happen. Observed live on "schreibe ein vollständiges Dossier über
  // Robert": `dossier` is a DEEP_COMPOUND, the tier was logged as unlocked, and
  // the answer came from parametric memory anyway.
  //
  // Expressed as classifierContradictedResearch rather than by overwriting the
  // intent: that flag already means "the classifier's own signals disagree, let
  // the loop decide", and the loop can still answer tool-free if the planner
  // sees no need. Overwriting to `research` would force a paid search on a turn
  // the model may well be able to answer from the thread.
  const deepRequestContradictsDirect =
    explicitDeepRequest && NO_RETRIEVAL_VERDICTS.has(intent ?? result.intent ?? '');
  if (deepRequestContradictsDirect) {
    log.info(
      '[Classifier] Deep-research request landed on a no-retrieval verdict — handing the turn to the loop'
    );
  }

  // Which document type the user NAMED, for the turns that persist one. Replaces
  // the LLM tier's `documentSubtype`, and reaches further than it did: every tier
  // gets it now, not just the one that paid for the big prompt.
  const finalIntent = intent ?? result.intent;
  const documentSubtype =
    result.documentSubtype ??
    (finalIntent === 'save_as_doc' || finalIntent === 'artifact'
      ? detectDocumentSubtype(userText)
      : null);

  return {
    ...result,
    ...(documentSubtype != null && { documentSubtype }),
    intent: intentForProduct(intent ?? result.intent, CURRENT_PRODUCT),
    injectionSuspected,
    explicitDeepRequest,
    ...(deepRequestContradictsDirect ? { classifierContradictedResearch: true } : {}),
    ...(downgradedSearchQuery != null && !result.searchQuery
      ? { searchQuery: downgradedSearchQuery }
      : {}),
    ...(pinnedOwnContentTool ? { mentionPinnedTool: pinnedOwnContentTool } : {}),
    secondaryIntent,
    detectedUrls,
    ...(hasSiteScope ? { webSiteScope } : {}),
    documentSources,
    synthesisMode,
    ...(editTarget.picked ? { resolvedEditTarget: editTarget.picked } : {}),
  };
}

/**
 * Inner classifier node implementation.
 * Uses heuristics-first approach: high-confidence patterns skip LLM entirely.
 * Falls back to LLM for ambiguous queries where heuristics are uncertain.
 */
async function classifierNodeImpl(
  state: ChatGraphState,
  editTarget: EditTargetPick
): Promise<Partial<ChatGraphState>> {
  const startTime = Date.now();
  log.info('[Classifier] Starting intent classification');

  try {
    const facts = buildTurnFacts(state, startTime, editTarget);

    for (const tier of CLASSIFIER_TIERS) {
      const decision = await tier.decide(facts);
      if (decision) return decision;
    }
    return await decideResidual(facts);
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    log.error('[Classifier] Error:', errorMessage);

    // Fallback to heuristic classification
    const lastUserMessage = state.messages.filter((m) => m.role === 'user').pop();
    const userContent = typeof lastUserMessage?.content === 'string' ? lastUserMessage.content : '';

    const fallbackResult = heuristicClassify(userContent, {
      hasTabularAttachment: state.hasTabularAttachment ?? false,
      hasSheetFile: state.hasSheetFile ?? false,
      sitesEntitled: state.sitesEntitled === true,
    });
    recordDecision('classifier.tier', 'error_fallback', {
      inputs: { fallbackIntent: fallbackResult.intent },
    });

    return {
      intent: fallbackResult.intent,
      searchSources: [],
      searchQuery: fallbackResult.searchQuery,
      detectedFilters: null,
      reasoning: `Heuristic fallback (error: ${errorMessage})`,
      hasTemporal: false,
      complexity: 'moderate' as const,
      classificationTimeMs: Date.now() - startTime,
      // The heuristic is a reasonable fallback, but it drops multi-source
      // search and metadata filters — a materially worse turn that was
      // previously indistinguishable from a normal one.
      classifierDegraded: true,
    };
  }
}

// Re-export all test-facing symbols for backward compatibility
export {
  heuristicClassify,
  fuzzyMatchIntent,
  extractSearchTopic,
  extractMessageText,
  formatConversationHistory,
  looksMultiTopic,
  INTENT_KEYWORDS,
  HEURISTIC_CONFIDENCE_THRESHOLD,
  detectContentType,
} from './classifierHeuristics.js';

export type { HeuristicResult } from './classifierHeuristics.js';

export { heuristicExtractFilters } from './classifierFilters.js';

export { detectComplexity, detectSearchSources } from './classifierSignals.js';
