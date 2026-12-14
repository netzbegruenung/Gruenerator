/**
 * Classifier Node
 *
 * Analyzes user messages to determine the appropriate search intent.
 * This is the entry point of the ChatGraph that routes to search or direct response.
 *
 * Every tier is deterministic or answers ONE closed question; there is no tier
 * that re-derives the tool catalogue:
 *   Tier 1/2:   Mutation and context intents (open surfaces, @-mentions, files)
 *   Tier 2.7:   Follow-up on one of the thread's artifacts
 *   Tier 2.9/95 Docs help; "Grafik" disambiguation
 *   Tier 3:     Heuristic rule table (high confidence decides outright)
 *   Tier 3.4:   Gated specials (chat recall, recurring order)
 *   Tier 3.5:   Loop demotion — the DEFAULT for anything retrieval-shaped
 *   Tier 3.7/8: Small resolvers, one question each (live source, generation)
 *   Residual:   The rule table's own verdict, named for what it is
 */

import { resolveSkillMention } from '@gruenerator/shared/agents';
import { type ChatIntentId, degradeTargetForLocale } from '@gruenerator/shared/chat-intents';
import { isCloudShareUrl } from '@gruenerator/shared/utils';

import {
  isUserNotebookId,
  resolveNotebookCollections,
} from '../../../../config/notebookCollectionMap.js';
import { agentAllowsTool } from '../../../../routes/chat/agents/agentToolWhitelist.js';
import { ownedDefaultRecipeMention } from '../../../../routes/chat/agents/lvRecipePreference.js';
import { recommendedToolsFor } from '../../../../routes/chat/agents/recipeCatalog.js';
import { collectionsForLocale } from '../../../../routes/chat/agents/searchTools.js';
import { isAgenticLoopEnabled } from '../../../../routes/chat/services/agenticLoop/flags.js';
import {
  compoundGenerationKind,
  isDocumentContextEditAllowed,
  isReferentialFollowup,
  looksLikeToolableQuestion,
  looksLikeUnsourcedWritingOrder,
  reworksSuppliedText,
} from '../../../../routes/chat/services/agenticLoop/routing.js';
import { agenturaCreateTarget } from '../../../../routes/chat/services/agenturaContext.js';
import { artifactKind } from '../../../../routes/chat/services/artifactKindRegistry.js';
import {
  acceptsOffer,
  offerTopic,
  QUESTION_EDITABLE_KINDS,
} from '../../../../routes/chat/services/artifactOffer.js';
import { presentsPasteOnly } from '../../../../routes/chat/services/attachmentProcessingService.js';
import {
  namedLoopArtifact,
  namesDocumentTarget,
  namesSheetTarget,
} from '../../../../routes/chat/services/editAddressee.js';
import {
  looksLikeNotebookToolAsk,
  looksLikeNotebookWriteAsk,
} from '../../../../routes/chat/services/notebookToolAsk.js';
import { orderMayMeanArtifact, orderText } from '../../../../routes/chat/services/orderText.js';
import {
  isSharepicEditInstruction,
  namesSharepicTarget,
  sharepicEditAddressed,
} from '../../../../routes/chat/services/sharepicEditHeuristics.js';
import { containsInstructionMarkers } from '../../../../routes/chat/services/untrustedContent.js';
import { documentChatIdsToSearch } from '../../../../routes/chat/services/wholeDocument.js';
import { isWolkePhoto } from '../../../../routes/chat/services/wolkePhoto.js';
import { escapeRegExp } from '../../../../services/BaseSearchService/textUtils.js';
import {
  McpServerRegistry,
  type McpClassifierServer,
} from '../../../../services/mcp/McpServerRegistry.js';
import { isExplicitDeepRequest } from '../../../../services/search/searchDepth.js';
import { analyzeTemporality } from '../../../../services/search/TemporalAnalyzer.js';
import { type BranchOf, recordDecision } from '../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../utils/logger.js';

import { getActiveAnchors } from './anchorContext.js';
import {
  buildDocumentSources,
  hasCompareVerbs,
  pickSynthesisMode,
} from './buildDocumentSources.js';
import { forcedSearchFilters, heuristicExtractFilters } from './classifierFilters.js';
import {
  ANSWER_REPEAT_PATTERN,
  heuristicClassify,
  extractSearchTopic,
  extractMessageText,
  crawlableUrls,
  extractDomainScope,
  wantsImageResults,
  formatConversationHistory,
  hasImageEditVerb,
  isImageRegenRequest,
  isImageEditInstruction,
  mentionsImageNoun,
  looksMultiTopic,
  BOARD_MODIFY_PATTERN,
  DOC_MODIFY_PATTERN,
  HEURISTIC_CONFIDENCE_THRESHOLD,
  nounNearCreateVerb,
  NOUN_TRIGGER_MAX_LENGTH,
  SOCIAL_BARE_NOUN_PATTERN,
  SOCIAL_META_QUESTION_PATTERN,
  POST_NOUN_PATTERN,
  EXPLICIT_WEB_SEARCH_PATTERN,
  isAmbiguousGraphicRequest,
} from './classifierHeuristics.js';
import {
  carriesPastedBody,
  detectComplexity,
  detectDocumentSubtype,
  detectSearchSources,
  CHAT_HISTORY_DIRECT,
  CHAT_HISTORY_KEYWORDS,
  CURRENT_THREAD_REFERENCE,
  DEMOTABLE_HEURISTIC_INTENTS,
  NON_SEARCH_INTENTS,
  NO_RETRIEVAL_VERDICTS,
  looksLikeDocsHelpQuestion,
  looksLikeRecurringOrder,
  acceptsVorlagenOffer,
  asksOwnNotebookContents,
  ownContentFirstTool,
} from './classifierSignals.js';
import { classifyDocsIntentTiebreak } from './docsIntentTiebreak.js';
import { resolveEditTarget } from './editTargetResolver.js';
import {
  addressesThreadImage,
  ARTIFACT_NOUN_BY_KIND,
  asksForChatDeliverable,
  CREATION_VERB_RE,
  forbidsPersistentAction,
  hasExplicitSharepicWord,
  isNegatedArtifactRequest,
  namesNonImageArtifact,
  stripQuotedSpans,
  type ForbiddableArtifact,
} from './fastPathGuards.js';
import { GENERATION_SIGNAL, resolveGenerationScope } from './generationResolver.js';
import { refineSearchQuery } from './queryRefineResolver.js';
import { parseRelativeDateRange } from './relativeDates.js';

import type { ChatGraphState, GatherSource, SearchIntent, ThreadToolContext } from '../types.js';

const log = createLogger('ChatGraph:Classifier');

/** Liest `notebook_quellen` dieses System-Notebook? Eine Sammlung, und die
 *  steht der Locale zu — dieselbe Prüfung wie im Werkzeug
 *  (`resolveSystemCollection` gegen `collectionsForLocale`). */
function toolReadsSystemNotebook(id: string, locale: string | null): boolean {
  const keys = resolveNotebookCollections([id]);
  return keys.length === 1 && collectionsForLocale(locale).includes(keys[0]!);
}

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

// Content-creation agent (öffentlichkeitsarbeit) routing heuristics.
// Module-scope so V8 doesn't recompile per classification call. Hoisted out
// of the override block where they were originally inlined.
const PM_NOUN_PATTERN =
  /\b(pressemitteilung|pressemeldung|pm|presseaussendung|presse[-\s]?statement)\b/i;
const SOCIAL_NOUN_PATTERN =
  /\b(post|tweet|tweete|tweeten|posting|reel|tiktok|instagram|facebook|linkedin|twitter|social[-\s]?media)\b/i;

/**
 * Public classifier node — wraps the inner implementation with multi-document
 * normalization. Builds documentSources and picks synthesisMode based on the
 * classified intent + doc count, and upgrades search/research → 'compare' when
 * the user explicitly asks for a comparison and ≥2 doc sources are referenced.
 *
 * Kept as a wrapper so the inner classifier's many return paths stay focused
 * on intent/query/filters and don't each have to remember the doc-source plumbing.
 */
// Conservative prose routing for connected MCP servers: fire only when the
// message both names a connected service AND carries an imperative action shape,
// so statements ("Ich finde Notion super") never trigger a write-capable tool
// loop. Deliberately excludes opinion-/question-prone stems (finde, frag, welche)
// that read as commentary rather than a command.
const MCP_ACTION_PATTERN =
  /(?<![\p{L}])(erstell\w*|leg\w*|f(?:ü|ue)g\w*|hinzu|aktualisier\w*|(?:ä|ae)nder\w*|l(?:ö|oe)sch\w*|entfern\w*|hol\w*|zeig\w*|list\w*|such\w*|send\w*|schick\w*|abruf\w*|abfrag\w*|(?:ö|oe)ffn\w*|starte?|wie\s+viele?|gib\s+mir)/iu;

// A vague follow-up that CONTINUES the thread's last MCP connector task. The
// Tier-2.7 mcp branch re-scopes such a turn to that server (an @mention is
// stripped on send, so "denk dir was aus" / "versuchs nochmal" carry no textual
// trace). Anaphoric markers, OR bare "das"/"es" ONLY at a clause end (anaphora,
// e.g. "wo ist das?" — but NOT the article in "erkläre mir das Grundeinkommen").
const MCP_CONTINUATION_REFERENTIAL =
  /\b(dazu|davon|damit|daran|dahin|nochmal|noch\s?mal|nochmals|erneut|via\s+mcp|(?:ü|ue)ber\s+mcp|per\s+mcp)\b|\b(?:das|es)\b(?=\s*[?.!,]|\s*$)/iu;
// A NEW knowledge question / topic switch or a first-person comment — the shape
// of a message that ISN'T a connector-task instruction, so the imperative-
// continuation heuristic must NOT re-scope it to the last MCP server.
const NON_CONTINUATION_START =
  /^\s*(und\s+)?(was|wer|wie|warum|weshalb|wieso|wo|wann|welche\w*|wieviel\w*|wozu|wof(?:ü|ue)r|erkl(?:ä|ae)r\w*|ich|wir|mir|mich|mein\w*|unser\w*)\b/iu;
// Pure acknowledgement / greeting — not a task instruction either.
const MCP_CHITCHAT_ONLY =
  /^\s*(danke\w*|hallo|hi|hey|servus|moin|ok(?:ay)?|super|top|passt|cool|perfekt|nice|gut|prima|jo|ja|nein|n(?:ö|oe))\b[\s!.]*$/iu;
// Names of OUR OWN artifacts — a follow-up creating one of these is a different
// intent, not an MCP continuation, so it must NOT be hijacked to the connector.
const OWN_ARTIFACT_NOUN =
  /\b(sharepic|share-pic|bild|bilder|grafik|foto|pr(?:ä|ae)sentation|presentation|folien|slides?|tabelle|spreadsheet|kalkulation|dokument|board|reel|video|newsletter)\b/iu;

/**
 * Returns the id of the single connected server named in the message, or null.
 * Word-boundary match on the server name (so "Brevo-Kampagne" matches "Brevo");
 * the caller gates on MCP_ACTION_PATTERN. Ambiguous (≥2 named) → null.
 */
function matchMcpServerByName(userContent: string, servers: McpClassifierServer[]): string | null {
  const hits = servers.filter((srv) => {
    const name = srv.name.trim();
    if (name.length < 3) return false;
    return new RegExp(`(?<![\\p{L}])${escapeRegExp(name)}(?![\\p{L}])`, 'iu').test(userContent);
  });
  return hits.length === 1 ? hits[0]!.id : null;
}

// „ja dann mach das", „mach weiter" — eine Bestätigung ohne eigenen
// Gegenstand. `isReferentialFollowup` schließt sie aus, weil „mach" ein
// Erstellverb ist; ohne Objekt erstellt sie aber nichts.
const BARE_CONFIRMATION =
  /^\s*(?:(?:ja|ok(?:ay)?|gut|genau)[\s,!.]*)?(?:dann\s+)?(?:bitte\s+)?mach(?:e|'?s)?(?:\s+(?:das|es|weiter|mal))?(?:\s+bitte)?[\s!.]*$/iu;

// `isReferentialFollowup` erkennt nur die EIN-Wort-Höflichkeit; „super,
// danke!" käme durch.
const THANKS = /(?<!\p{L})(?:danke\p{L}*|dank|thx)(?!\p{L})/iu;

// Die Schreibverben aus `WRITING_ORDER_RE` (agenticLoop/routing.ts) ohne
// dessen Textsorten-Nomen: „Soll ich die vorletzte Pressemitteilung
// vorlesen?" ist ein Nachschlage-Angebot, kein Schreibauftrag.
const WRITING_VERB = /(?<!\p{L})(?:schreib|formulier|verfass|entwirf|entwerfe)\p{L}*/iu;

/**
 * Hat eine Dokument- bzw. Tabellen-Bearbeitung in Tier 2.7 einen ADRESSATEN:
 * das Artefakt kam im Turn direkt davor (gebaut oder bearbeitet), oder der
 * Auftrag nennt es („das Dokument", „in der Tabelle", sein Titel)?
 *
 * `last_tool_context` überschreibt erst das nächste Artefakt, und
 * `DOC_MODIFY_PATTERN` feuert auf einzelne Verben — zehn Turns nach einem
 * Dokument wurde „Verbesser meine Formulierung: …" zu `modify_doc` (#3941).
 * Das offene Dokument fehlt hier absichtlich: mit `currentDocument` oder einem
 * Dokument-Chat entscheidet Tier 1 (`edit_current_doc`), und Tier 2.7 steht
 * dann ohnehin still.
 */
function docFollowUpAddressed(
  state: ChatGraphState,
  kind: 'document' | 'sheet',
  text: string,
  target: { ref?: string | null; label?: string | null }
): boolean {
  // „Kam direkt davor" gilt nur für GENAU das Artefakt, auf das
  // `last_tool_context` zeigt — `lastTurnEditables` kennt nur die Art. Mit zwei
  // Dokumenten im Thread konnte die Modell-Wahl (`resolveEditTarget`) sonst das
  // ältere nehmen, und die Art des neueren stand dafür ein (Claude-Review #3949).
  // Eine Bearbeitung setzt `last_tool_context` nicht neu: nach der Bearbeitung
  // eines älteren Dokuments muss der nächste Auftrag es wieder nennen.
  if (
    state.lastTurnEditables?.includes(kind) === true &&
    target.ref != null &&
    target.ref === state.lastToolContext?.ref
  ) {
    return true;
  }
  const order = stripQuotedSpans(orderText(text));
  const title = target.label ?? null;
  return kind === 'document' ? namesDocumentTarget(order, title) : namesSheetTarget(order, title);
}

/**
 * Liest sich der Turn als Bearbeitung eines Artefakts, das der Thread hält?
 * Dieselben Muster wie Tier 2.7, das tiefer unten entscheidet. Der Anschluss
 * an einen Notebook-Turn steht dann zurück, sonst nähme er Tier 2.7 einen
 * Folgeauftrag weg („Und jetzt noch die Uhrzeit ergänzen" nach Notebook-Turn
 * UND Sharepic). Nach 2.7 verschieben geht nicht: `last_tool_context` bleibt
 * über Notebook-Turns stehen, und 2.7s MCP-Zweig nähme dann „nun die
 * vorletzte" für einen alten Konnektor.
 */
function editsThreadArtifact(state: ChatGraphState, text: string): boolean {
  const held = [state.lastToolContext, ...(state.threadArtifacts ?? [])];
  const kinds = new Set(held.map((a) => a?.kind));
  const addressed = (kind: 'document' | 'sheet') =>
    held.some((a) => a?.kind === kind && docFollowUpAddressed(state, kind, text, a));
  return (
    ((addressed('document') || addressed('sheet')) && DOC_MODIFY_PATTERN.test(text)) ||
    (kinds.has('image') &&
      (hasImageEditVerb(text) || isImageRegenRequest(text) || isImageEditInstruction(text))) ||
    (kinds.has('sharepic') && isSharepicEditInstruction(text))
  );
}

/**
 * Das Angebot, das eine nackte Bestätigung annimmt: die letzte Frage der
 * vorigen Antwort, sonst ihr letzter Satz. Die Frage zuerst, weil ein Füllsatz
 * dahinter („Sag mir einfach Bescheid!") das Angebot sonst verdeckt. `null`
 * ohne vorige Antwort im Verlauf.
 */
function previousAssistantOffer(messages: ChatGraphState['messages']): string | null {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user');
  const previous = messages
    .slice(0, lastUser === -1 ? messages.length : lastUser)
    .filter((m) => m.role === 'assistant')
    .pop();
  if (!previous) return null;
  const sentences = extractMessageText(previous.content)
    .split(/(?<=[.?!])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  return [...sentences].reverse().find((x) => x.endsWith('?')) ?? sentences.at(-1) ?? null;
}

/**
 * Setzt dieser Turn nur die Werkzeugarbeit des vorigen fort? Kurz und
 * rückbezüglich (`isReferentialFollowup`: keine Höflichkeit, kein
 * Umschreiben, kein Erstellverb, ≤ 8 Wörter), kein Dank, und weder Artefakt
 * (`GENERATION_SIGNAL`) noch Schreibauftrag.
 *
 * Eine nackte Bestätigung („ja mach das") sagt selbst nichts — sie nimmt das
 * Angebot am Ende der vorigen Antwort an. Pin nur, wenn das kein Erstell- oder
 * Schreibangebot war („Soll ich daraus einen Social-Media-Post machen?" bleibt
 * beim heutigen Weg; „…, müsste ich diese neu nachschlagen." pinnt).
 */
// Woran eine längere Nachricht erkennbar am Werkzeugturn davor hängt. Ohne
// eines davon ist sie eine neue Frage, auch wenn sie kurz ist: „Wie ist die
// letzte Landtagswahl in Berlin ausgegangen?" pinnte live das Notebook des
// Turns davor (Beta 28.09.2026) — `isReferentialFollowup` lässt alles bis
// acht Wörter durch. Einwände gegen den Turn davor („stimmt nicht, du hast
// die Tools", „nochmal") hängen ebenfalls daran. Nicht „mehr" oder „Tools":
// zu allgemein, sie stehen auch in neuen Fragen (Review #3800).
const ANAPHORIC_CUE =
  /(?<![\p{L}])(?:davon|daraus|darin|dazu|dort|diese[rnms]?|dieselben?|n(?:ä|ae)chste[nrs]?|vorletzte[nrs]?|davor|danach|weitere[nrs]?|nochmal|noch\s+mal|erneut|stimmt\s+nicht)(?![\p{L}])/iu;
const SHORT_FOLLOWUP_WORDS = 4;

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

function continuesToolTurn(text: string, messages: ChatGraphState['messages']): boolean {
  // „suche im web danach" nennt eine andere Quelle — kein Anschluss ans Notebook.
  if (EXPLICIT_WEB_SEARCH_PATTERN.test(text)) return false;
  if (BARE_CONFIRMATION.test(text)) {
    const offer = previousAssistantOffer(messages);
    return !(
      offer &&
      (CREATION_VERB_RE.test(offer) || GENERATION_SIGNAL.test(offer) || WRITING_VERB.test(offer))
    );
  }
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return (
    isReferentialFollowup(text) &&
    (words <= SHORT_FOLLOWUP_WORDS || ANAPHORIC_CUE.test(text)) &&
    !THANKS.test(text) &&
    !GENERATION_SIGNAL.test(text) &&
    !looksLikeUnsourcedWritingOrder(text, { hasOwnMaterial: false })
  );
}

/** Artefakte, die im Loop eigene Bearbeitungswerkzeuge haben. */
const EDIT_LOOP_KIND_BY_CREATE_INTENT: Readonly<Record<string, string>> = {
  create_sheet: 'sheet',
  create_presentation: 'presentation',
  create_explainable: 'explainable',
};

const SLIDE_PART = /(?<!\p{L})folien?(?!\p{L})/iu;
const PRESENTATION_NOUN =
  /(?<!\p{L})(?:präsentation(?:en)?|praesentation(?:en)?|deck|vortrag)(?!\p{L})/iu;
/** Ein Auftrag an Folien, keine Frage über sie: „Was macht eine gute Folie aus?" bleibt draussen. */
const SLIDE_ORDER_VERB =
  /(?<!\p{L})(?:füg\w*|hinzu\w*|einfüg\w*|ergänz\w*|lösch\w*|entfern\w*|verschieb\w*|tausch\w*|kürz\w*|änder\w*|mach\w*|schreib\w*|setz\w*|ersetz\w*)(?!\p{L})/iu;

/** Ein ausdrücklich NEUES Artefakt — dann bleibt es beim Erstellen. */
const NEW_ARTIFACT_ASK =
  /(?<!\p{L})(?:erstell|generier|neue[nsrm]?(?!\p{L})|weitere[nsrm]?(?!\p{L})|(?:noch|bau\w*|mach\w*)\s+(?:mir\s+)?(?:noch\s+)?eine?[nrms]?(?!\p{L}))/iu;

/** „Schreib das Dokument komplett neu" — der eine Fall, der den ganzen Text braucht. */
const FULL_REWRITE_ASK =
  /(?<!\p{L})(?:komplett|vollständig|ganz|grundlegend)\s+(?:neu|um|überarbeit)|neu\s+(?:schreiben|schreib|formulier|fassen|aufsetzen)|schreib\w*\s+(?:es|das|ihn|sie|den|die)\b[^.?!]{0,40}\bneu(?!\p{L})|von\s+grund\s+auf/iu;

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

  // Whether the answer gets pictures beside it. TWO sources, and neither can do
  // the other's job:
  //
  //  - The user's own words ("zeig mir Fotos von der Demo"). Deterministic, so it
  //    holds on every tier.
  //  - The classifier's judgement of the SUBJECT (`bilder` in the LLM tier's
  //    JSON): a regex cannot tell "wer war Marilyn Monroe" (a person, worth
  //    showing) from "wie berechne ich die Grunderwerbsteuer" (a procedure).
  //
  // The second source is GONE with the LLM tier, and knowingly so: it produced a
  // nicety (pictures beside an answer that did not ask for them) at the price of
  // a 27k-character call, and `result.webWantsImages` is now never set by any
  // tier. The field stays because the user's own half still fills it.
  //
  // Only meaningful on a web turn — an image-GENERATION turn returned long before
  // this point with `intent: 'image'`, so the two can never both be true.
  const askedForImages = wantsImageResults(userText);
  const webWantsImages = askedForImages || result.webWantsImages === true;
  if (webWantsImages) {
    log.info(
      `[Classifier] Web search will include image hits (${askedForImages ? 'user asked' : 'subject is visual'})`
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
    intent: intent ?? result.intent,
    injectionSuspected,
    explicitDeepRequest,
    ...(deepRequestContradictsDirect ? { classifierContradictedResearch: true } : {}),
    ...(webWantsImages ? { webWantsImages } : {}),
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
 * What the edit-target resolver picked this turn. A holder instead of a return
 * field: the pick happens in Tier 2.7, but the turn often returns from a later
 * tier (an open document skips the doc branch there), and the early sharepic
 * branches need the pick either way (#6215).
 */
interface EditTargetPick {
  picked: ThreadToolContext | null;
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
    const { messages } = state;

    // Extract user message content (handles both string and AI SDK v6 parts format)
    const lastUserMessage = messages.filter((m) => m.role === 'user').pop();
    const userContent = extractMessageText(lastUserMessage?.content);

    // Format prior conversation as context for the classifier LLM
    const conversationContext = formatConversationHistory(messages);

    // Topical hints from state anchors (open doc, doc-mentions, board,
    // attachments, images) so the query optimizer can resolve anaphoric
    // references like "dazu", "dies", "darüber" to a concrete subject.
    const topicalContext = formatTopicalContext(state);

    // Analyze temporality and complexity (used by all paths)
    const temporal = analyzeTemporality(userContent);
    const complexity = detectComplexity(userContent);

    // Resource presence flags
    const hasNotebooks = state.notebookIds && state.notebookIds.length > 0;
    const hasDocuments = state.documentIds && state.documentIds.length > 0;
    // Ohne die Pastes, deren Volltext ganz im Prompt steht (#5406).
    const documentChatToSearch = documentChatIdsToSearch(state);
    const hasDocumentChat = documentChatToSearch.length > 0;
    const hasWolkeFiles = state.wolkeFiles && state.wolkeFiles.length > 0;
    const hasConnectFiles = state.connectFiles && state.connectFiles.length > 0;
    const hasNotebookSources = (state.notebookSources?.length ?? 0) > 0;
    const hasBoards = state.boardIds && state.boardIds.length > 0;
    // Live board open in the boards-editor surface. Primary context, NOT a
    // retrieval mention — its id is deliberately NOT injected into boardIds, so
    // `hasBoards` stays false here and the legacy server-side modify_board path
    // cannot fire on the board page. @board mentions in /chat still hit modify_board.
    const hasCurrentBoard = !!state.currentBoard;
    // Open document in the docs-editor is primary context, not retrieval scope.
    // Distinct from documentChatIds — we do NOT force-route to search for it.
    const hasCurrentDocument = !!state.currentDocument;
    // Strip the open document from docMentionIds — when both are set for the
    // same doc, they convey the same fact. Counting the doc twice causes the
    // "Collaborative document mention → direct intent" branch below to win
    // over the "currentDocument → edit_current_doc" branch, which silently
    // drops the user's edit request. The docs-editor surface is authoritative
    // for the open doc; @-mentions of OTHER docs still flow through normally.
    const dedupedDocMentionIds = state.currentDocument?.id
      ? (state.docMentionIds ?? []).filter((id) => id !== state.currentDocument!.id)
      : (state.docMentionIds ?? []);
    const hasDocMentions = dedupedDocMentionIds.length > 0;
    const hasAttachmentContext = !!state.attachmentContext;
    const hasImageAttachments = state.imageAttachments && state.imageAttachments.length > 0;
    const hasAnyDocuments =
      hasDocumentChat ||
      hasDocuments ||
      hasNotebookSources ||
      hasAttachmentContext ||
      hasCurrentDocument;
    // @sheet mentions. currentDocument is shared with docs/presentations, so a
    // sheet open in its own editor is already covered by hasCurrentDocument.
    const hasSheetMentions = state.sheetIds && state.sheetIds.length > 0;

    // ── TIER 1: Mutation intents (resource + action keywords) ──
    // These are the most specific signals — a user explicitly requesting a change
    // to a referenced resource. Must be checked BEFORE passive context checks,
    // otherwise an image attachment or OCR text would shadow the mutation intent.
    const docModifyPattern = DOC_MODIFY_PATTERN;

    // Open board in the boards-editor surface + modification keywords → live edit
    // via the boards assistant (client-side executor on the live Yjs board). Must
    // fire before any board/doc retrieval branches. Honors the per-board
    // "AI may edit" toggle (enabledTools.edit_current_board === false).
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
    const editCurrentDocAllowed = isDocumentContextEditAllowed(state.enabledTools);

    if (hasCurrentDocument && editCurrentDocAllowed && userContent.length > 0) {
      // Layer 1: fast-path regex. Covers the common explicit-edit verbs
      // (bearbeit, verbesser, kürz, erweiter, …) with zero latency.
      if (docModifyPattern.test(userContent)) {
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

    if (hasDocMentions && userContent.length > 0 && docModifyPattern.test(userContent)) {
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
    const agenturaTarget = agenturaCreateTarget(state.lastUserTextNoMentions ?? userContent);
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

    // Gemeinsam für Datei- und Bild-Anhang: ein Erstell-Auftrag über dem Anhang
    // ist ein Erstell-Turn. `null` = kein Auftrag, der Aufrufer fällt weiter.
    const classifyCreationOrderOverAttachment = (
      decision: BranchOf<'classifier.tier'>
    ): Partial<ChatGraphState> | null => {
      const orderedKind = compoundGenerationKind(
        'produktion',
        state.lastUserTextNoMentions ?? userContent
      );
      const orderedIntent = orderedKind ? artifactKind(orderedKind).intent : null;
      if (!orderedKind || !orderedIntent) return null;
      log.info(`[Classifier] Creation order over an attachment → ${orderedIntent}`);
      recordDecision('classifier.tier', decision, { inputs: { kind: orderedKind } });
      return {
        intent: orderedIntent,
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: `Erstell-Auftrag über dem Anhang: ${artifactKind(orderedKind).label}`,
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    };

    // ── TIER 2: Context intents (resource presence, no mutation keywords) ──
    // Summary detection: when documents/attachments are present AND user asks for summary,
    // force summary intent. Without documents, "fasse zusammen" goes to LLM for disambiguation
    // (could mean web search + summarize, or conversation summary).
    const summaryPattern =
      /\b(fass[e]?\s+(das\s+|die\s+|den\s+)?(dokument\s+|datei\s+)?zusammen|zusammenfass|zusammenfassung|kurzfassung)\b/i;
    if (hasAnyDocuments && summaryPattern.test(userContent)) {
      const classificationTimeMs = Date.now() - startTime;
      log.info(`[Classifier] Summary request with documents detected, forcing summary intent`);
      return {
        intent: 'summary',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'Summary request with documents attached',
        hasTemporal: false,
        complexity: 'simple' as const,
        classificationTimeMs,
      };
    }

    // Ein Erstell-Auftrag über gewähltem Material (Wolke, Connect, @Dokument,
    // Dokument-Chat, Notebook-Quelle) ist ein Erstell-Turn — VOR den
    // Zwangssuchen darunter. Die erzwingen `search`, weil der Einzeldurchlauf
    // diese Arten nur über die Suche liest; `search` hat aber keine Erstell-Art,
    // und „erstelle ein Sharepic mit diesem Bild" + Wolke-Foto kam live als
    // „ich bin ein textbasiertes Modell" zurück (Prod 05.11.2026, `steps=0`).
    // Wer das Material lesen kann, bekommt den Turn: Wolke-Fotos liest der
    // Sharepic-Creator selbst (`photosForTurn`), also Einzeldurchlauf; alles
    // andere liest nur die Schleife (`resolveTurnMaterial`), die die bestellte
    // Art aus dem Auftrag ableitet und über `forceCompoundGeneration` zusichert.
    // Eine Frage zum Material ohne Auftrag fällt weiter in die Zwangssuche.
    const freshCloudFiles = !state.cloudFilesCarriedOnly && (hasWolkeFiles || hasConnectFiles);
    const freshNotebookSources = hasNotebookSources && !state.notebookSourcesCarriedOnly;
    if (
      (hasDocumentChat || hasDocuments || freshNotebookSources || freshCloudFiles) &&
      userContent.length > 0
    ) {
      const orderedKind = compoundGenerationKind(
        'produktion',
        state.lastUserTextNoMentions ?? userContent
      );
      if (orderedKind) {
        const onlyWolkePhotos =
          !hasDocumentChat &&
          !hasDocuments &&
          !freshNotebookSources &&
          !hasConnectFiles &&
          state.wolkeFiles.every(isWolkePhoto);
        if (orderedKind === 'sharepic' && onlyWolkePhotos) {
          const orderedTurn = classifyCreationOrderOverAttachment('tier2_cloud_photo_create_order');
          if (orderedTurn) return orderedTurn;
        }
        log.info(`[Classifier] Creation order over picked material → loop (${orderedKind})`);
        recordDecision('classifier.tier', 'tier2_material_create_order', {
          inputs: { kind: orderedKind },
        });
        return {
          intent: 'agentic',
          searchSources: [],
          searchQuery: userContent.slice(0, 500),
          detectedFilters: null,
          reasoning: `Erstell-Auftrag über gewähltem Material: ${artifactKind(orderedKind).label} → Schleife`,
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
    }

    // @dokumentchat multi-select: material for the loop (see the Wolke branch below).
    if (hasDocumentChat && userContent.length > 0) {
      return classifyPickedMaterial({
        reason: 'DocumentChat',
        docCount: documentChatToSearch.length,
        userContent,
        conversationContext,
        topicalContext,
        temporal,
        complexity,
        startTime,
      });
    }

    // Image edit detection — generation intent, exclusive. Must beat the
    // search-capable branches below so "bearbeite das Bild + @berlin" still
    // routes to imageEditNode rather than RAG.
    //
    // Two trigger patterns:
    //  1. Image attached + edit verb → image_edit (the natural-attach flow).
    //  2. No attachment but verb + image noun ("bearbeite das Foto") →
    //     image_edit anyway; the node returns the German "please attach an
    //     image" error from imageEditNode.ts:64-72.
    //
    // Das Verbots-Gitter fehlte hier, obwohl Tier 2.7 es eine Stufe tiefer
    // längst trägt: „Ändere das Bild nicht, sag mir nur was drauf ist" hat Verb
    // UND Nomen und wurde deshalb zur Bearbeitung — die Verneinung stand
    // dahinter und hat nie jemand gelesen. Dieselbe Bauform wie bei den anderen
    // Artefaktarten, nur an der frühesten Stufe, wo sie am meisten kostet: was
    // Tier 1 beansprucht, sieht keine spätere Prüfung mehr.
    const editVerb = userContent.length > 0 && hasImageEditVerb(userContent);
    // Liegt im Thread ein früher hochgeladenes Foto (mit Bytes), hat ein
    // Bearbeitungsauftrag ohne Anhang mehr als ein mögliches Ziel: das zuletzt
    // erzeugte Bild und die Fotos. Der Einzeldurchlauf kennt nur das erzeugte —
    // „mach aus meinem ursprünglichen Foto eine Sommer-Variante" bearbeitete das
    // Winterbild, und ohne erzeugtes Bild kam „Bitte hänge ein Bild an" (#5879).
    // Der Loop listet beide (`listTurnImageRefs`), und `edit_image` wählt per
    // `bild`. Entschieden wird am Zustand, nicht am Wortlaut.
    const threadHasStoredPhoto = (state.threadAttachments ?? []).some(
      (a) => a.isImage && a.hasFileData
    );
    const editInLoop = (from: 'verb' | 'follow_up'): Partial<ChatGraphState> => {
      log.info(`[Classifier] Image edit with a stored thread photo → loop (${from})`);
      recordDecision('classifier.tier', 'tier2_image_edit_thread_photo_loop', {
        inputs: { from },
      });
      return {
        intent: 'agentic',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning:
          'Bildbearbeitung mit gespeichertem Thread-Foto → Loop (edit_image wählt das Bild)',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    };
    if (
      editVerb &&
      (hasImageAttachments || mentionsImageNoun(userContent)) &&
      !forbidsPersistentAction(userContent, ARTIFACT_NOUN_BY_KIND.image)
    ) {
      if (!hasImageAttachments && threadHasStoredPhoto) return editInLoop('verb');
      log.info(
        `[Classifier] Image edit detected (attached=${hasImageAttachments}, noun=${mentionsImageNoun(userContent)}), forcing image_edit intent`
      );
      return {
        intent: 'image_edit',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: hasImageAttachments
          ? 'Image attachment + edit verb → image_edit'
          : 'Edit verb + image noun without attachment → image_edit (node will ask for attachment)',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }

    // Search-capable mentions take precedence over context-only branches.
    // Co-present anchors (boards / doc-mentions / files / images) still inject
    // into the system prompt via respondNode regardless of intent.

    if (hasDocuments && userContent.length > 0) {
      return classifyPickedMaterial({
        reason: 'Document',
        docCount: state.documentIds.length,
        userContent,
        conversationContext,
        topicalContext,
        temporal,
        complexity,
        startTime,
      });
    }

    // Gewählte Wolke-/Connect-Dateien sind Material, kein Intent: die Schleife
    // liest sie selbst (`resolveTurnMaterial`, Vorab-Abruf, `cloud_files`) und
    // der Planer entscheidet, was der Turn will. Bis 06.11.2026 erzwangen sie
    // `search`, und `search` montiert kein Erstell-Werkzeug — „erstelle ein bild
    // von mir …", „nimm das bild im anhang für das sharepic" und „ja" bekamen
    // live erfundene Ausreden statt eines Werkzeugs. Mitgeführte Dateien (#4112)
    // beanspruchen den Turn gar nicht mehr: ihn entscheiden die Stufen darunter.
    if (hasWolkeFiles && !state.cloudFilesCarriedOnly && userContent.length > 0) {
      return classifyPickedMaterial({
        reason: 'Wolke',
        hasText: !state.wolkeFiles.every(isWolkePhoto),
        docCount: state.wolkeFiles.length,
        userContent,
        conversationContext,
        topicalContext,
        temporal,
        complexity,
        startTime,
      });
    }

    if (hasConnectFiles && !state.cloudFilesCarriedOnly && userContent.length > 0) {
      return classifyPickedMaterial({
        reason: 'Connect',
        hasText: !state.connectFiles.every(isWolkePhoto),
        docCount: state.connectFiles.length,
        userContent,
        conversationContext,
        topicalContext,
        temporal,
        complexity,
        startTime,
      });
    }

    // Notebook documents handed over from the reader — same reason as @wolke:
    // their content only reaches respondNode through the search path's fan-out.
    // Only on the turn they were picked: carried from earlier turns they stay
    // material (summary, loop seed, search fan-out) but must not claim every
    // later turn — „Erstelle ein Sharepic …" after a pick would never build
    // one, and small talk would run a search (#4861).
    if (hasNotebookSources && !state.notebookSourcesCarriedOnly && userContent.length > 0) {
      return classifyPickedMaterial({
        reason: 'NotebookSource',
        docCount: state.notebookSources.length,
        userContent,
        conversationContext,
        topicalContext,
        temporal,
        complexity,
        startTime,
      });
    }

    // If notebooks are mentioned, force search intent with LLM query optimization.
    // Also detect compound queries: notebook + non-default agent = gather-then-apply pipeline.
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
              !looksLikeNotebookWriteAsk(state.lastUserTextNoMentions ?? userContent))
        ) &&
        // Ohne Erwähnungen gelesen: `messages` tragen sie als „@Label", und ein
        // Notebook namens „Kapitel 3 Satzung" pinnte sonst bei jeder Erwähnung.
        looksLikeNotebookToolAsk(state.lastUserTextNoMentions ?? userContent)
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

    // Kein Notebook im Turn, aber der Thread hat schon mit `notebook_quellen`
    // gearbeitet: ein Werkzeugauftrag („zeig mir fünf Stellen …", „nenne mir die
    // 10 relevantesten Quellen …") pinnt das Werkzeug, das dann das Notebook des
    // Threads nimmt. Ohne Pin griff der Planer zu `gruenerator_search` und riet
    // die Sammlung — live einmal „deutschland" statt Berlin (Testserver
    // 24.09.2026). Kein Scope wie oben: eine Inhaltsfrage im selben Thread
    // bleibt frei. Ein System-Notebook nicht für Schreibaufträge.
    const threadNotebookId = state.threadNotebookId;
    const askText = state.lastUserTextNoMentions ?? userContent;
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

    // Das „ja" auf das Angebot des Turns davor (#4367): die Art steht in
    // `metadata.offer`, nicht im Text — der Turn wird genau das angebotene
    // Artefakt, gebaut aus der vorigen Antwort. Vor dem Kurztext-Ausgang
    // (< 10 Zeichen), der „ja gern" sonst als `direct` ohne Werkzeug beendet.
    if (
      state.lastTurnOffer &&
      !hasAttachmentContext &&
      !hasImageAttachments &&
      !hasDocMentions &&
      !hasCurrentDocument &&
      !hasCurrentBoard &&
      acceptsOffer(askText)
    ) {
      const kind = state.lastTurnOffer;
      const lastAssistantText = extractMessageText(
        messages.filter((m) => m.role === 'assistant').pop()?.content
      );
      log.info(`[Classifier] Accepts the offered ${kind} → create it from the previous answer`);
      recordDecision('classifier.tier', 'tier2_offer_accept', { inputs: { kind } });
      return {
        intent: artifactKind(kind).intent ?? 'produktion',
        acceptedOfferKind: kind,
        creationTopic: offerTopic(lastAssistantText) || null,
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: `Nimmt das Angebot an: ${artifactKind(kind).label}`,
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }

    // „ja" auf eine Rückfrage zu Tabelle, Präsentation oder Explainable des Threads —
    // ein frei formuliertes Änderungsangebot oder die Löschrückfrage von
    // confirmGate. Nur der Loop hat edit_sheet/edit_presentation; der
    // Kurztext-Ausgang unten machte daraus `direct` ohne Werkzeug (#4456).
    if (
      !hasAttachmentContext &&
      acceptsOffer(askText) &&
      // Die Werkzeug-Rückfrage zählt auch, wenn der Schreiber sie nicht als
      // Frage ausformuliert hat (live 11.10.2026: „ja" auf die Dokument-
      // Rückfrage landete bei `direct`).
      (state.lastTurnPendingConfirm === true ||
        /\?\s*$/.test(
          extractMessageText(messages.filter((m) => m.role === 'assistant').pop()?.content)
        )) &&
      (state.lastTurnPendingConfirm === true ||
        state.threadArtifacts?.some((a) =>
          (QUESTION_EDITABLE_KINDS as readonly string[]).includes(a.kind)
        ) === true)
    ) {
      recordDecision('classifier.tier', 'tier2_artifact_question_accept');
      return {
        intent: 'agentic',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'Stimmt einer Rückfrage zu einer Tabelle/Präsentation zu → Werkzeug-Loop',
        artifactEditOrder: true,
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }

    // Der Turn davor hat mit `notebook_quellen` gearbeitet, und dieser knüpft
    // nur daran an („nun die vorletzte", „die dritte davon", „ja dann mach
    // das"). Ohne Pin fiel so ein Turn als vage Anschlussfrage auf
    // `produktion` ohne Werkzeug (Beta 27.09.2026: „kein Werkzeug in diesem
    // Turn"). Nicht für Erstellaufträge („mach daraus einen Post", „schreib
    // eine PM dazu"), Höflichkeiten, Schreibaufträge an ein System-Notebook
    // und nicht, wenn der Turn eigenes Material mitbringt.
    //
    // Dieselben Grenzen gelten für den Anschluss an einen GESCHEITERTEN
    // Werkzeugturn weiter unten; darum stehen sie einmal hier.
    const lastTurnNotebookId = state.lastTurnNotebookId;
    const continuesPreviousToolTurn =
      (!!lastTurnNotebookId || state.lastTurnRetrievalFailed === true) &&
      state.agentConfig.identifier === 'gruenerator-universal' &&
      !hasAttachmentContext &&
      !hasImageAttachments &&
      !hasBoards &&
      !hasDocMentions &&
      !hasCurrentDocument &&
      continuesToolTurn(askText, messages) &&
      !editsThreadArtifact(state, userContent);
    if (
      continuesPreviousToolTurn &&
      lastTurnNotebookId &&
      (isUserNotebookId(lastTurnNotebookId) || !looksLikeNotebookWriteAsk(askText))
    ) {
      log.info(
        '[Classifier] Follow-up on a notebook tool turn → loop with notebook_quellen pinned'
      );
      recordDecision('classifier.tier', 'tier2_notebook_turn_followup', {});
      return {
        intent: 'agentic',
        mentionPinnedTool: 'notebook_quellen',
        searchSources: [],
        searchQuery: userContent.slice(0, 500),
        detectedFilters: null,
        reasoning: 'Anschluss an einen Notebook-Werkzeugturn → Werkzeug notebook_quellen',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }

    // Anschluss an einen GESCHEITERTEN Werkzeugturn (#3778, beta 28.09.2026):
    // `notebooks` scheiterte zweimal, dann fiel „finde es" auf `direct`
    // (Einzeldurchlauf, kein Werkzeug) und „stimmt nicht du hast de tools" auf
    // `produktion` (Loop, steps=0). Der Zweig darüber greift nur nach einem
    // GELUNGENEN `notebook_quellen`-Aufruf; nach einem Fehlschlag gibt es
    // nichts mitzuführen, die Anschlussfrage ist ein neuer Versuch. `agentic`
    // öffnet den Loop, und der Planer sieht den Fehlschlag im Werkzeug-Replay.
    // Für rückbezügliche Anschlüsse erzwingt der siebte Weg in
    // `shouldForceFirstToolCall` den ersten Aufruf; eine nackte Bestätigung
    // („ja dann mach das") ist dort nicht rückbezüglich und bleibt dem Planer
    // überlassen. Kein Pin: welches Werkzeug diesmal richtig ist, steht in der
    // Fehlermeldung (seit #3779 nennt `notebooks` für System-Notebooks
    // `notebook_quellen`). Nicht für Fragen an die vorige Antwort („warum?"):
    // die wollen eine Erklärung des Fehlschlags, keinen erzwungenen Neuversuch.
    if (
      continuesPreviousToolTurn &&
      state.lastTurnRetrievalFailed &&
      !ANSWER_REPEAT_PATTERN.test(askText)
    ) {
      log.info('[Classifier] Follow-up on a failed tool turn → loop');
      recordDecision('classifier.tier', 'tier2_failed_tool_turn_followup', {});
      return {
        intent: 'agentic',
        searchSources: [],
        searchQuery: userContent.slice(0, 500),
        detectedFilters: null,
        reasoning: 'Anschluss an einen fehlgeschlagenen Werkzeugturn → Loop',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }

    // Context-only fallback branches — fire only when no search-capable
    // mention above already routed the request.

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
      const orderedTurn = classifyCreationOrderOverAttachment('tier2_attachment_create_order');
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
      const typedForAttachment = state.lastUserTextNoMentions ?? userContent;
      const notebookSearchWanted =
        defaultNotebookScopeCount > 0 && !presentsPasteOnly(typedForAttachment);
      if ((notebookSearchWanted || recipeWantsSearch) && !reworksSuppliedText(typedForAttachment)) {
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

    // Image attachments (no edit verb above) — vision model interprets in respond.
    if (hasImageAttachments) {
      // Derselbe Erstell-Auftrag wie beim Datei-Anhang: „erstelle ein Sharepic …"
      // mit Foto darf nicht im Vision-Text enden (live 05.11.2026).
      const orderedTurn = classifyCreationOrderOverAttachment(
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

    // Board mentions (no mutation, no co-present search source).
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

    // Collaborative document mentions (no mutation, no co-present search source).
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

    // Content-creation agents (e.g. öffentlichkeitsarbeit) instruct the model
    // to ground every PM / social post on real LV examples. The default
    // classifier rule routes "Schreib eine Pressemitteilung..." to `direct`,
    // which skips the search node entirely and contradicts the agent's
    // systemRole ("Nutze IMMER ..."). Force `examples` intent here so the
    // search node fires before respondNode.
    const agentWantsExamples =
      Array.isArray(state.agentConfig.enabledTools) &&
      state.agentConfig.enabledTools.includes('examples') &&
      state.agentConfig.alwaysSearchesExamples === true;
    // For content-creation agents, the noun alone is enough — typical prompts
    // are bare noun-phrases like "Tweet zur Verkehrswende" without an explicit
    // creation verb.
    //
    // Der PM-Arm ist mit dem Verdikt weg. Er lautete „wantsPm ?
    // pressemitteilung_examples : social_post" plus `secondaryIntent:
    // 'examples'` für gemischte Aufforderungen („Tweet UND PM zu X"). Gemessen
    // erreichte er genau EINEN ausgelieferten Agenten: `alwaysSearchesExamples`
    // steht nur auf `gruenerator-ricarda-lang` (Tweets, `enabledTools:
    // ['examples']`, Sammlung `ricarda_lang_tweets`) — die LV-PR-Agenten, die
    // `pressemitteilung_examples` in `enabledTools` führen, setzen das Flag
    // nicht. Das Feld ist auch nirgends einstellbar (kein UI, keine Spalte).
    // Eine PM-Aufforderung an den Tweet-Agenten fällt jetzt in die normale
    // Klassifikation und schreibt mit dem Rezept `presse`, statt LV-PMs gegen
    // eine Tweet-Sammlung zu suchen.
    if (agentWantsExamples && userContent.length > 0) {
      if (SOCIAL_NOUN_PATTERN.test(userContent)) {
        // Das Verdikt hiess `social_post` und ist mit ihm gefallen. Was der
        // Block WOLLTE, steht in seinem eigenen Namen: `alwaysSearchesExamples`
        // — der Turn soll auf echten Posts der Kanäle gegründet sein, und
        // genau das tut `examples`. Die Kombischeibe (Karte, Sharepic-Hälfte,
        // eigene Rubrik) war nie das, wonach das Flag fragte.
        //
        // Die Textsorte trägt jetzt das Rezept: `examples` ist ein
        // Einzeldurchlauf, und die Rezeptwahl läuft über `rezept_laden` im
        // Loop (oder per @-Erwähnung) statt über das Plattformwort, aus dem
        // hier vorher `platform` gelesen wurde.
        log.info(
          `[Classifier] Content-creation agent (${state.agentConfig.identifier}) → examples (Social-Auftrag)`
        );
        return {
          intent: 'examples',
          secondaryIntent: null,
          searchSources: [],
          searchQuery: extractSearchTopic(userContent) || userContent,
          detectedFilters: null,
          reasoning: `Agent ${state.agentConfig.identifier} requires example grounding for content creation`,
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
    }

    // Sharepic agent is single-purpose: selecting it means the user wants a
    // sharepic. Bare topic prompts ("zur Verkehrswende") carry no sharepic
    // keyword, so the heuristic would route them to `direct` and never reach
    // the sharepic intent handler. Force the `sharepic` intent here — except for
    // obvious meta/help questions about the assistant itself, which should
    // still get a normal answer. Image attachments already returned `direct`
    // above (vision), so they never reach this branch.
    const isSharepicAgent = state.agentConfig.identifier === 'gruenerator-sharepic';
    const looksLikeMetaQuestion =
      /^\s*(wie|was|wer|warum|wieso|hilfe|help)\b/i.test(userContent) &&
      /\b(du|dich|dir|funktionier\w*|kannst|machst|bist)\b/i.test(userContent);
    if (isSharepicAgent && userContent.length >= 10 && !looksLikeMetaQuestion) {
      log.info(
        `[Classifier] Sharepic agent (${state.agentConfig.identifier}) active → forcing sharepic intent`
      );
      return {
        intent: 'sharepic',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'Sharepic agent selected — routing to sharepic generation',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }

    // Bundestag agent is a dedicated DIP research assistant: selecting it means
    // the user wants Bundestag document/speech research. enabledTools only gates
    // which tools are allowed, it does not force the intent, so bare topic
    // prompts otherwise fall through to `direct` and never reach the bundestag
    // search branch. Force it here — except obvious meta/help questions. de-AT
    // never reaches this (agent is de-DE only; downgrade guard above also covers it).
    // Its recipe `@bundestagsrecherche` stands in front of the agent since
    // 11/2026 (#6122) and forces the same, found by owner rather than by name.
    // It is a method recipe, so it rides in `methodSkillMentions`, not in
    // `activeSkillMention` (`partitionTurnRecipes`).
    const isBundestagAgent =
      state.agentConfig.identifier === 'gruenerator-bundestag' ||
      [state.activeSkillMention, ...(state.methodSkillMentions ?? [])].some(
        (mention) => mention != null && resolveSkillMention(mention) === 'gruenerator-bundestag'
      );
    if (
      isBundestagAgent &&
      state.userLocale !== 'de-AT' &&
      userContent.length >= 10 &&
      !looksLikeMetaQuestion
    ) {
      log.info(
        `[Classifier] Bundestag research (agent ${state.agentConfig.identifier}, Rezept ${state.agentConfig.identifier === 'gruenerator-bundestag' ? '-' : 'bundestagsrecherche'}) → forcing bundestag intent`
      );
      return {
        intent: 'bundestag',
        searchSources: [],
        searchQuery: extractSearchTopic(userContent) || userContent,
        detectedFilters: null,
        reasoning: 'Bundestag agent selected — routing to DIP research',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }

    // EXPERIMENTAL per-server MCP prose routing: when the user names one of their
    // connected external services alongside an action ("erstelle eine Brevo-
    // Kampagne"), scope the tool-loop to that server — without needing an explicit
    // @-mention. Conservative by construction: only connected servers are known,
    // and only a name + action verb fires (see matchMcpServerByName). Runs before
    // the social-post block so "Brevo-Kampagne" isn't misrouted to social_post.
    // Gate the DB/cache lookup behind the cheap action-verb regex so the
    // overwhelmingly common no-action message never touches the servers table.
    const mcpUserId = state.agentConfig?.userId;
    if (mcpUserId && userContent.length >= 8 && MCP_ACTION_PATTERN.test(userContent)) {
      const servers = await McpServerRegistry.getClassifierContext(mcpUserId).catch(
        (err: unknown) => {
          // Was a bare noop: a registry outage made every connector invisible,
          // so "erstelle eine Brevo-Kampagne" quietly became a chat answer.
          log.warn(`[Classifier] MCP registry lookup failed: ${err}`);
          return [];
        }
      );
      const scopedServerId = matchMcpServerByName(userContent, servers);
      if (scopedServerId) {
        // `agentic` + Scope statt des stillgelegten `mcp` (#4043): Schleife,
        // Montage und Werkzeug-Hinweis hängen am Scope.
        log.info('[Classifier] MCP prose routing → agentic + scope', { scope: scopedServerId });
        return {
          intent: 'agentic',
          mcpServerScope: scopedServerId,
          searchSources: [],
          searchQuery: null,
          detectedFilters: null,
          reasoning: 'Connected MCP service named with an action — routing to tool loop',
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
    }

    // Social post creation — for ALL users, not just content-creation agents.
    // Requires a bare noun-phrase shape ("Instagram-Post zu Tempo 30",
    // ^-anchored, so valid even before a long paste) or a creation verb NEAR a
    // social noun in a short message — "schreibe eine Produktvorstellung …
    // [Paste erwähnt Instagram]" must not pair the instruction's verb with a
    // noun inside pasted material. Questions and example-browsing never create.
    // A sharepic-only ask ("Sharepic für Instagram" — sharepic word, no post
    // noun) is deferred to the sharepic route. PM prompts keep their own routes
    // (handled above for agents, LLM tier otherwise).
    const isLongPaste = userContent.length > NOUN_TRIGGER_MAX_LENGTH;
    // Quoted spans are reported speech; a negated noun ("mach keinen Post daraus")
    // must not create.
    const ucStripped = stripQuotedSpans(userContent);
    const looksLikeSocialCreation =
      SOCIAL_NOUN_PATTERN.test(ucStripped) &&
      !PM_NOUN_PATTERN.test(ucStripped) &&
      !SOCIAL_META_QUESTION_PATTERN.test(ucStripped) &&
      !looksLikeMetaQuestion &&
      !isNegatedArtifactRequest(ucStripped, SOCIAL_NOUN_PATTERN) &&
      (SOCIAL_BARE_NOUN_PATTERN.test(ucStripped) ||
        (!isLongPaste && nounNearCreateVerb(ucStripped, SOCIAL_NOUN_PATTERN)));
    if (looksLikeSocialCreation && userContent.length >= 10) {
      if (hasExplicitSharepicWord(userContent) && !POST_NOUN_PATTERN.test(userContent)) {
        // "Sharepic für Instagram" — a sharepic ask that merely names a
        // platform. Defer to the sharepic route.
        //
        // Der zweite Halbsatz von früher („Post mit Sharepic" bleibt hier, weil
        // social_post die Sharepic-Hälfte selbst trägt) ist mit dem Verdikt weg:
        // ein Post-Auftrag ist jetzt ein Schreibauftrag, kein Artefakt-Auftrag.
        // „Post MIT Sharepic" nennt das Post-Nomen und fällt deshalb weiter in
        // den Zweig darunter — es wird zum Text, und das Sharepic bestellt man
        // im nächsten Turn (oder direkt mit „Sharepic zu …").
        log.info('[Classifier] Sharepic-only ask with a platform hint — deferring');
      } else {
        // Das Gitter bleibt, das Verdikt wechselt. Ein Social-Post ist eine
        // TEXTSORTE, keine Artefaktart: `produktion` ist der Einzeldurchlauf,
        // auf dem das Rezept per @-Erwähnung kommt; im Loop wählt das Modell
        // es über `rezept_laden` (korpusgestützt, mit AT-Gabelung, mit
        // angelerntem Stil und mit LV-Vorzug). Die
        // eingebaute Rubrik des alten Zweigs widersprach den Rezepten messbar.
        //
        // Warum der Block überhaupt stehenbleibt, statt die Heuristik machen zu
        // lassen: er ist der Grund, warum ein Schreibauftrag nicht als
        // Beispiel-Stöberei (`examples`, deren Verbliste `schreib` enthält) und
        // nicht als Schleifen-Turn endet. Nur das Etikett war falsch.
        log.info('[Classifier] Social post creation → produktion (Rezept schreibt)');
        return {
          intent: 'produktion',
          searchSources: [],
          searchQuery: extractSearchTopic(userContent) || userContent,
          detectedFilters: null,
          reasoning: 'Social post creation — Rezept auf dem Einzeldurchlauf',
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
    }

    // ── TIER 2.7: Follow-up on one of the thread's artifacts ───────────────
    // chat_threads.last_tool_context is the only carrier a vague follow-up has
    // (mentions are stripped on send). Placed AFTER every explicit-anchor branch
    // (open editor surfaces, @-mentions, attachments) so it can never preempt
    // them; the deterministic tiers otherwise ignore lastToolContext and only the
    // Tier-4 LLM prose hint uses it. Belt-and-braces conditions below too.
    //
    // `tc` is the thread's NEWEST artifact unless the thread holds several and
    // the resolver picked an older one — see pickThreadArtifact.
    const tc = await pickThreadArtifact(state, userContent, editTarget);
    if (tc && userContent.length > 0) {
      // "Kürze die Begründung auf die Hälfte" after a chat-created doc: the
      // modify verbs match, but every doc branch above was gated on an anchor a
      // chat-created doc doesn't have.
      if (
        tc.kind === 'document' &&
        tc.ref &&
        !hasCurrentDocument &&
        !hasDocMentions &&
        !hasAnyDocuments &&
        !hasBoards &&
        docModifyPattern.test(userContent) &&
        // Und nur mit Adressat: `tc` ist Dauerzustand, das Verb allein kein
        // Auftrag an ein altes Dokument (#3941, siehe docFollowUpAddressed).
        docFollowUpAddressed(state, 'document', userContent, tc) &&
        // "Gib den Stand als JSON aus, keine Dokumentaktion" matches the modify
        // verbs and used to update the thread's last document anyway — this tier
        // is purely positive-patterned and had no negation check.
        !forbidsPersistentAction(userContent, ARTIFACT_NOUN_BY_KIND.document) &&
        // "Erstelle eine aktualisierte Zusammenfassung in zwei Stichpunkten"
        // orders a CHAT answer — the modify verb belongs to the summary, not
        // the artifact. Sticks only when the document itself is named.
        !asksForChatDeliverable(userContent, ARTIFACT_NOUN_BY_KIND.document)
      ) {
        // Gezielte Änderungen gehen an read_document/edit_document_text im
        // Loop — modify_doc schrieb für „kürz die Begründung" das ganze
        // Dokument neu in den Chat, samt Bestätigungskarte. Es bleibt der Weg
        // für ein ausdrückliches Neuschreiben.
        if (!FULL_REWRITE_ASK.test(userContent)) {
          recordDecision('classifier.tier', 'tier2.7_doc_targeted_edit');
          return {
            intent: 'agentic',
            docMentionIds: [tc.ref],
            searchSources: [],
            searchQuery: null,
            detectedFilters: null,
            reasoning: 'lastToolContext(document) + gezielte Änderung → edit_document_text im Loop',
            artifactEditOrder: true,
            hasTemporal: temporal.hasTemporal,
            complexity,
            classificationTimeMs: Date.now() - startTime,
          };
        }
        log.info('[Classifier] Follow-up doc rewrite via lastToolContext → modify_doc', {
          ref: tc.ref,
        });
        return {
          intent: 'modify_doc',
          docMentionIds: [tc.ref],
          searchSources: [],
          searchQuery: null,
          detectedFilters: null,
          reasoning: 'lastToolContext(document) + modification keywords → modify_doc on last doc',
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
      // "Mach die erste Zeile fett" after a chat-created sheet: without this
      // branch the follow-up fell through to GenerationScope, whose intent
      // space is creation-only — it silently created a second, unrelated
      // sheet instead of editing the one just made.
      if (
        tc.kind === 'sheet' &&
        tc.ref &&
        !hasCurrentDocument &&
        !hasSheetMentions &&
        // A spreadsheet file in the thread does not block: with a CSV AND a
        // chat-made sheet, an edit order goes to the editable sheet, not into
        // a new copy of the file (decision 08.11.2026). Calculation questions
        // carry no modify verb and stay with the file.
        (!hasAnyDocuments || state.hasTabularAttachment === true) &&
        !hasBoards &&
        docModifyPattern.test(userContent) &&
        docFollowUpAddressed(state, 'sheet', userContent, tc) &&
        !forbidsPersistentAction(userContent, ARTIFACT_NOUN_BY_KIND.sheet) &&
        // Same escape as the doc branch: a summary/bullet-point order without
        // the word "Tabelle" wants the answer in chat, not 7 sheet ops
        // (QA 08/2026: the two Stichpunkte never appeared).
        !asksForChatDeliverable(userContent, ARTIFACT_NOUN_BY_KIND.sheet)
      ) {
        log.info('[Classifier] Follow-up sheet edit via lastToolContext → edit_sheet', {
          ref: tc.ref,
        });
        return {
          intent: 'edit_sheet',
          sheetEditId: tc.ref,
          searchSources: [],
          searchQuery: null,
          detectedFilters: null,
          reasoning: 'lastToolContext(sheet) + modification keywords → edit_sheet on last sheet',
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
      // "Nochmal, aber abends mit warmem Licht" after image generation — unlocks
      // the router's last-image rehydration (gated on intent === 'image_edit').
      //
      // `isImageEditInstruction` ist der dritte Fall und war die Lücke: die
      // vergleichende Anweisung mit benanntem Bildteil („Mach den Hintergrund
      // dunkler"). Sie trägt weder ein Bearbeiten-Verb noch eine Neu-Formel, lag
      // deshalb bis zur Löschung der LLM-Stufe bei dieser und fiel danach ins
      // Residual — Prosa auf einen Auftrag, für den ein Bild bereitlag.
      //
      // Und nur mit Adressat — das Bild kam im Turn davor, oder der Auftrag nennt
      // eins. `last_tool_context` bleibt „image", bis das nächste Artefakt kommt,
      // und `isImageRegenRequest` feuert auf „nochmal"/„anders": Turns später
      // wurde „Erklär das nochmal" zur Bildbearbeitung (Beta-Audit 30.09.2026).
      //
      // Ein Turn, der ein anderes Artefakt nennt, will das Bild DARIN, nicht ein
      // anderes Bild: „nimm dieses bild und pack es in ein Sharepic" ging an
      // FLUX zurück (live 06.11.2026), ebenso Dokument und Präsentation. Er
      // fällt durch zum Weg dieses Artefakts, der das erzeugte Bild mitnimmt
      // (`takesThreadImage`).
      if (
        tc.kind === 'image' &&
        !hasImageAttachments &&
        !namesNonImageArtifact(userContent) &&
        addressesThreadImage(userContent, state.lastTurnEditables?.includes('image') === true) &&
        (hasImageEditVerb(userContent) ||
          isImageRegenRequest(userContent) ||
          isImageEditInstruction(userContent)) &&
        !forbidsPersistentAction(userContent, ARTIFACT_NOUN_BY_KIND.image)
      ) {
        if (threadHasStoredPhoto) return editInLoop('follow_up');
        log.info('[Classifier] Follow-up image edit via lastToolContext → image_edit');
        return {
          intent: 'image_edit',
          searchSources: [],
          searchQuery: null,
          detectedFilters: null,
          reasoning: 'lastToolContext(image) + edit/regenerate phrasing → image_edit',
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
      // "Mach den Text größer" / "Anderer Hintergrund bitte" after a sharepic.
      //
      // This turn already had TWO corrections stacked on top of the LLM tier,
      // which is the tell that the tier was never deciding anything: the LLM
      // answers `image_edit` (its own reasoning names the *Sharepic*), the
      // post-LLM patch below rewrites that to `sharepic`, and the router's
      // refinement block then overrides the intent a third time and forces the
      // tool regardless of what the classifier said. 27k characters, three
      // corrections, one predetermined outcome.
      //
      // Narrow on ONE count now: with an image ATTACHED, image_edit is simply
      // right. `isSharepicEditInstruction` is the STRICTER of the two edit
      // heuristics (verb AND noun) — it is a subset of the router's
      // `isSharepicRefinement`, so anything this branch forwards is something the
      // refinement block accepts.
      //
      // The second exclusion is gone with the LLM tier: naming an image
      // ("mach das Foto heller") used to step aside so the big prompt could pick
      // image_edit. Without an attachment that verdict leads nowhere — the image
      // node answers "bitte häng ein Bild an" — while the picture the user means
      // is the sharepic's own background, which the sharepic edit path CAN change.
      // The explicit phrasings still reach image_edit: Tier 1 above claims
      // "bearbeite das Bild" (edit verb + image noun) before this branch runs.
      // Wie die Edit-Weiche im Router (`earlyHandlerStage`): nur der Auftrag
      // zählt, und mit mitgebrachtem Stoff nur, wenn er das Sharepic meint —
      // sonst kürzt „kürzer bitte" unter einem Newsletter das Sharepic (#3918).
      //
      // `tc` stammt aus `last_tool_context`, und das überschreibt erst das
      // nächste Artefakt — nach beliebig vielen Frage-Turns steht dort noch
      // „sharepic". Deshalb derselbe Adressat wie im Router (Beta-Audit
      // 30.09.2026); die offene Karte sieht nur der Router.
      if (
        tc.kind === 'sharepic' &&
        !hasImageAttachments &&
        isSharepicEditInstruction(orderText(userContent)) &&
        orderMayMeanArtifact(userContent, namesSharepicTarget) &&
        sharepicEditAddressed(orderText(userContent), {
          cardOpen: false,
          lastTurnSharepic: state.lastTurnEditables?.includes('sharepic') === true,
        })
      ) {
        log.info('[Classifier] Follow-up sharepic edit via thread artifact → sharepic');
        recordDecision('classifier.tier', 'tier2.7_sharepic_followup', {
          inputs: { artifactKind: tc.kind },
        });
        return {
          intent: 'sharepic',
          searchSources: [],
          searchQuery: null,
          detectedFilters: null,
          reasoning: 'threadArtifact(sharepic) + edit instruction → sharepic refinement',
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
      // "denk dir ein muster aus" / "los, erstellen" / "wo ist das?" after an MCP
      // turn: without this the vague follow-up went to the LLM which picked
      // `direct` — the connector was never called (observed live). Re-scope to the
      // last connector via tc.ref so the explicit-scope mount runs (retry-on-
      // missing + note). Fires on an MCP-action verb, an
      // anaphoric marker, OR a short IMPERATIVE continuation (a "do it" message
      // that is NOT a new knowledge question, a first-person comment, or
      // chitchat). Never hijacks a request to create one of our own artifacts.
      const mcpWordCount = userContent.trim().split(/\s+/).filter(Boolean).length;
      const isImperativeContinuation =
        mcpWordCount <= 12 &&
        !NON_CONTINUATION_START.test(userContent) &&
        !MCP_CHITCHAT_ONLY.test(userContent);
      if (
        tc.kind === 'mcp' &&
        tc.ref &&
        !OWN_ARTIFACT_NOUN.test(userContent) &&
        (MCP_ACTION_PATTERN.test(userContent) ||
          MCP_CONTINUATION_REFERENTIAL.test(userContent) ||
          isImperativeContinuation)
      ) {
        log.info('[Classifier] Follow-up via lastToolContext(mcp) → agentic + scope', {
          scope: tc.ref,
        });
        recordDecision('classifier.tier', 'tier2.7_mcp_followup', {
          inputs: { mcpScope: tc.ref },
        });
        // `agentic` + Scope statt des stillgelegten `mcp` (#4043), wie oben.
        return {
          intent: 'agentic',
          mcpServerScope: tc.ref,
          searchSources: [],
          searchQuery: null,
          detectedFilters: null,
          reasoning: 'lastToolContext(mcp) + continuation phrasing → re-scope to last connector',
          hasTemporal: temporal.hasTemporal,
          complexity,
          classificationTimeMs: Date.now() - startTime,
        };
      }
    }

    // ── TIER 2.9: Grünerator help question ("wie erstelle ich ein Sharepic?") ──
    // MUST run before Tier 3: the heuristics see "erstelle … sharepic" and
    // classify the turn as a GENERATION intent, so the assistant would build a
    // sharepic for a user who only asked how sharepics work.
    // `looksLikeDocsHelpQuestion` is deliberately high-precision (see
    // classifierParsing) — what it misses still reaches the LLM tier, which
    // knows the `hilfe` intent too.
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

    // ── TIER 3: Heuristic pre-check ──
    // Ein „ja" auf das Vorlagen-Angebot der Antwort davor ist die Designfrage
    // selbst (`examples`, wie „welche Vorlage passt?") — erst dort erzwingt der
    // Loop den Werkzeugaufruf. Vor dem Kurznachrichten-Zweig, denn „ja gern"
    // ist kürzer als zehn Zeichen und liefe sonst als `direct` ohne Werkzeuge.
    const lastAssistantText = extractMessageText(
      messages.filter((m) => m.role === 'assistant').pop()?.content
    );
    const classifyHeuristically = () =>
      acceptsVorlagenOffer(userContent, lastAssistantText)
        ? {
            intent: 'examples' as const,
            searchQuery: null,
            reasoning: 'Accepts the offer to show Sharepic-Vorlagen',
            confidence: 0.8,
          }
        : heuristicClassify(userContent, {
            hasTabularAttachment: state.hasTabularAttachment ?? false,
            hasSheetFile: state.hasSheetFile ?? false,
            sitesEntitled: state.sitesEntitled === true,
          });

    // Ein Prosa-Verdikt (ausser dem Gruss) geht an den Loop, nie an eine Antwort
    // ohne Werkzeug: Kurznachrichten („heller", „kürzer", „und Bayern?") sind das,
    // was der Thread sagt, und nur der Loop sieht den Thread samt seinen
    // Werkzeugen (`edit_image`, `edit_sharepic`, Suche). Live 05.11.2026: „die
    // Mühle an den Rand …" lief ohne Werkzeug, und die Antwort erzählte eine
    // Anpassung, die nie stattfand. Ein angehängtes Foto bleibt beim
    // Einzeldurchlauf (`isPixelTurn`, im Router).

    // Short messages: heuristics decide the verdict; prose goes to the loop.
    if (userContent.length < 10) {
      const result = classifyHeuristically();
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

    // Try heuristics first - check confidence
    const heuristic = classifyHeuristically();

    // Both penalties were written to "force the LLM tier". That tier is gone
    // (the dispositions series deleted Tier 4), so what they do NOW is hold the
    // turn back from the Tier-3 early return below and let it walk the rest of
    // the ladder — 3.4, the loop demotion, the generation scope, the residual.
    // That is still a defensible effect, and it is the only one, so the names
    // and the log lines say it. Nothing about the behaviour changes here; what
    // changes is that reading the log no longer suggests a call that never
    // happens (a live log full of "forcing LLM (0.80 → 0.50)" immediately
    // followed by "LLM skipped" cost real debugging time on 02.08.2026).
    const isSearchIntent = !NON_SEARCH_INTENTS.has(heuristic.intent);
    const needsDecomposition = isSearchIntent && looksMultiTopic(userContent);

    // A short message inside a running conversation carries no signal of its own,
    // so a confident NON-prose verdict (artifact, gated) is held back from the
    // Tier-3 early return. This penalty is all that is left of `isVagueFollowup`:
    // it no longer feeds `selfContained` (deleted) and decides nothing about prose
    // — every prose verdict goes to the loop regardless. Dropping it flipped three
    // artifact and one gated census verdict, which this change must not do.
    const isVagueFollowup = conversationContext && userContent.split(/\s+/).length <= 8;
    const effectiveConfidence =
      heuristic.confidence - (needsDecomposition ? 0.3 : 0) - (isVagueFollowup ? 0.25 : 0);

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

    // Ein Dauerauftrag geht in die Schleife, nicht auf einen Intent: der Pin
    // auf `recurring_tasks` zwingt den Turn hinein (`turnPlan`) und kündigt das
    // Werkzeug an (`buildPinnedToolNote`), so wie `@umfragen` es über die
    // Erwähnung tut — nur dass hier der Detektor pinnt. Der Loop-Planer füllt
    // Takt und Zustellung selbst, und das Anlegen ist eine Karte; bis 09/2026
    // schrieb der Intent `create_recurring_task` ohne Bestätigung in die DB.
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

    // Eine Frage an die eigenen Notebooks, ohne gewähltes Notebook (das trägt
    // Tier 2 mit `notebook_quellen`). Ohne Pin lief „Was steht in meinem
    // Notebook zur Kommunalwahl?" als `direct@0.5` ohne Zwang in den Loop, und
    // der Planer griff 3 von 3 Mal zuerst zu `find_content` — dem Werkzeug, das
    // Notebooks laut eigener Beschreibung nicht erreicht (#5137).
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
    const demotable =
      (isAgenticLoopEnabled() && DEMOTABLE_HEURISTIC_INTENTS.has(heuristic.intent)) ||
      proseGoesToLoop(heuristic.intent) ||
      // Schleife aus: wie bisher nur der abruf-förmige Turn (→ `search` im Auffang).
      (NO_RETRIEVAL_VERDICTS.has(heuristic.intent) && looksLikeToolableQuestion(userContent));

    const demoteToLoop = (tier: 'tier3.5_loop_demotion') => {
      log.info(
        `[Classifier] Loop demotion (${tier}): heuristic ${heuristic.intent}@${effectiveConfidence.toFixed(2)} (< ${HEURISTIC_CONFIDENCE_THRESHOLD}, demotable) → agentic`
      );
      recordDecision('classifier.tier', tier, {
        inputs: {
          heuristicIntent: heuristic.intent,
          confidence: heuristic.confidence,
          effectiveConfidence,
          demotable,
        },
      });
      const demoted: Partial<ChatGraphState> = {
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
      return demoted;
    };

    if (demotable) return demoteToLoop('tier3.5_loop_demotion');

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
    // A PROHIBITION never reaches the resolver. `isNegatedArtifactRequest` already
    // KNOWS the answer, and letting a model re-decide it would trade a
    // deterministic guarantee for a probable one — on the one turn shape where
    // being wrong means minting the artifact the user forbade. Falling through
    // to Tier 4 also keeps the router's persistent-action gate in the path: it
    // only ever sees ARTIFACT intents, so an early `produktion` here would quietly
    // retire the gate instead of satisfying it.
    let generationUndecided = false;
    if (
      GENERATION_SIGNAL.test(userContent) &&
      !isNegatedArtifactRequest(userContent, GENERATION_SIGNAL)
    ) {
      const generation = await resolveGenerationScope({ userContent, conversationContext });
      generationUndecided = generation === null;
      if (generation !== null) {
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
    const residualIntent: SearchIntent =
      proseGoesToLoop(heuristic.intent) || (generationUndecided && isAgenticLoopEnabled())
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

/**
 * Compact topic hint from the open document so the query optimizer can resolve
 * anaphora like "dieses Dokument" to a concrete subject. Heuristic only (no LLM)
 * — the classifier path is latency-sensitive. Caps the excerpt so it stays a
 * hint, not a full document dump.
 */
function extractDocumentTopicHint(
  currentDocument: NonNullable<ChatGraphState['currentDocument']>
): string {
  const excerpt = currentDocument.markdown
    .replace(/```[\s\S]*?```/g, ' ') // fenced code blocks
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links/images → label text
    .replace(/[#>*_`~|-]/g, ' ') // markdown punctuation
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
  const title = currentDocument.title?.trim();
  if (title) return `"${title}" — ${excerpt}`;
  return excerpt || 'das geöffnete Dokument';
}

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

/**
 * Compact topical hint for the query optimizer so anaphoric pronouns
 * ("dazu", "dies", "darüber", "dieses Dokument") can resolve to a concrete
 * subject. Skips `documentChat` — that anchor lives in its own classifier
 * branch above.
 */
function formatTopicalContext(state: ChatGraphState): string | null {
  const lines = getActiveAnchors(state).flatMap((a): string[] => {
    switch (a.kind) {
      case 'currentDocument':
        return state.currentDocument
          ? [
              `- Aktuell geöffnetes Dokument — Inhalt: "${extractDocumentTopicHint(state.currentDocument)}"`,
            ]
          : [];
      case 'documentMention':
        return [`- Referenzierte Dokumente: ${a.titles.map((t) => `"${t}"`).join(', ')}`];
      case 'board':
        return ['- Ein Board ist referenziert (siehe Boardkontext im Gespräch).'];
      case 'attachment':
        return ['- Hochgeladene Datei(en) liegen vor.'];
      case 'paste':
        return ['- Die Person hat Text in ihre Nachricht eingefügt.'];
      case 'image':
        return [`- Bilder angehängt: ${a.names.join(', ')}`];
      case 'documentChat':
        return [];
    }
  });

  if (lines.length === 0) return null;
  return `Themenkontext (zur Auflösung von "dazu", "dies" etc.):\n${lines.join('\n')}`;
}

/**
 * Which of the thread's artifacts this turn is about.
 *
 * With at most one artifact the answer is `lastToolContext` and no model is
 * involved — that is the overwhelmingly common case and it stays free. The
 * resolver exists for the one shape a single slot cannot express: a thread that
 * made a document AND a sharepic, where `last_tool_context` remembers only the
 * newest and "kürze die Begründung auf die Hälfte" has no door back to the
 * document. `getLastSharepicVariant` reading a single message was the same class
 * of bug one level down.
 *
 * Two gates keep the call rare and cheap. The message must look like an edit
 * instruction at all — otherwise the answer is "keines" by construction and the
 * model adds nothing. And `null` (no pick, failure, timeout) falls back to
 * today's behaviour rather than to "no artifact": this function may only ever
 * REDIRECT a follow-up, never suppress one.
 */
async function pickThreadArtifact(
  state: ChatGraphState,
  userContent: string,
  editTarget: EditTargetPick
): Promise<ChatGraphState['lastToolContext']> {
  const fallback = state.lastToolContext ?? null;
  const artifacts = state.threadArtifacts ?? [];
  if (artifacts.length < 2 || userContent.length === 0) return fallback;

  const looksReferential =
    DOC_MODIFY_PATTERN.test(userContent) ||
    hasImageEditVerb(userContent) ||
    isImageRegenRequest(userContent) ||
    isSharepicEditInstruction(userContent);
  if (!looksReferential) return fallback;

  const index = await resolveEditTarget({ userContent, artifacts });
  const picked = index == null ? null : (artifacts[index] ?? null);
  editTarget.picked = picked;
  return picked ?? fallback;
}

/**
 * Helper for the "refine the query, then search" blocks: @notebook and the
 * attachment + default-notebook path, and — through `classifyPickedMaterial`,
 * which hands the turn to the loop — @dokumentchat, @document, @wolke, @connect
 * and notebook sources.
 *
 * Everything that must hold for ALL forced-search turns belongs in HERE, not at
 * the call sites — a field set at one of the six is a field missing from five,
 * and the header used to count three, so the omission reads as complete.
 */
async function classifyWithForcedSearch(opts: {
  reason: string;
  docCount: number;
  userContent: string;
  conversationContext: string | null;
  topicalContext: string | null;
  temporal: { hasTemporal: boolean };
  complexity: 'simple' | 'moderate' | 'complex';
  startTime: number;
  gatherSources?: GatherSource[];
}): Promise<Partial<ChatGraphState>> {
  const {
    reason,
    docCount,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    startTime,
    gatherSources,
  } = opts;

  log.info(
    `[Classifier] ${reason} detected (${docCount} item(s)), refining the query with the LLM${topicalContext ? ' + topical context' : ''}`
  );

  // The intent is already decided (forced to `search` below); the only open
  // question is WHAT to search for. That used to go through CLASSIFIER_PROMPT —
  // 27.6k characters of tool taxonomy to produce a search string, whose intent
  // verdict was then discarded by the hardcoded `intent: 'search'`.
  //
  // Of the six fields the old call kept, two are load-bearing here and both
  // survive: `searchQuery` and `subQueries` come from the resolver,
  // `detectedFilters` from the deterministic heuristic the catch branch already
  // used — except the content type, which the resolver names when it sees one
  // (`forcedSearchFilters`). `documentSubtype` and `targetGroupName` are read only by document-
  // CREATION and share paths, which a forced-search turn never reaches.
  //
  // `documentSubtype` was briefly set here, so that a search turn could tell
  // respondNode which Textsorte it owed. It is gone again because the noun it
  // detects answers "did the user SAY this word", not "did the user ORDER it" —
  // and on these six paths the retrieval phrasing is the common one: "was steht
  // in der Pressemitteilung", "fasse den Antrag zusammen". A note built on that
  // tells the model to WRITE the thing it was asked to FIND. The ordered form
  // now hangs on the recipe instead (`getOrderedTextFormNote` in respondNode),
  // which carries its own negation/meta/transformation guards.
  //
  // `secondaryIntent` is the one real behaviour change: it is now always null
  // here, so these turns stop being kicked out of the agentic loop by
  // `decideRunAgentic`'s secondary kill-switch. A document/notebook turn now
  // reaches the loop, where the model can actually call the retrieval tools.
  const refined = await refineSearchQuery({ userContent, conversationContext, topicalContext });
  const optimizedQuery = refined?.query || extractSearchTopic(userContent) || userContent;

  log.info(
    `[Classifier] ${reason}: query "${userContent.slice(0, 50)}" → "${optimizedQuery}"${
      refined ? '' : ' (heuristic fallback)'
    }`
  );

  return {
    intent: 'search',
    searchSources: [],
    searchQuery: optimizedQuery,
    subQueries: refined?.subQueries ?? null,
    detectedFilters: forcedSearchFilters(userContent, refined?.contentType ?? null),
    reasoning: refined
      ? `${reason} forces search intent; query refined`
      : `${reason} forces search intent (refine unavailable, heuristic fallback)`,
    hasTemporal: temporal.hasTemporal,
    complexity,
    classificationTimeMs: Date.now() - startTime,
    ...(gatherSources ? { gatherSources } : {}),
  };
}

/**
 * Material the person picked (@dokumentchat, @document, Wolke, Connect, a
 * notebook source from the reader) is not an intent. The unified loop reads it
 * itself (`resolveTurnMaterial`: up-front seed plus reader tools) and the model
 * decides what the turn wants, with every tool the turn would have without the
 * pick. Until 06.11.2026 these picks forced `search`, which mounts no creation
 * tool. The refined query stays: it is what the up-front seed searches with.
 * With the loop off, `agentic` has no single pass, so the pick keeps `search`.
 */
async function classifyPickedMaterial(
  opts: Parameters<typeof classifyWithForcedSearch>[0] & {
    /** False for a pick of photos only: there is no text to read up front. */
    hasText?: boolean;
  }
): Promise<Partial<ChatGraphState>> {
  const { hasText = true, ...forced } = opts;
  const routed = await classifyWithForcedSearch(forced);
  if (!isAgenticLoopEnabled()) return routed;
  return {
    ...routed,
    intent: 'agentic',
    readsPickedMaterial: hasText,
    reasoning: `${opts.reason}: picked material → loop (${routed.reasoning ?? ''})`,
  };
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
