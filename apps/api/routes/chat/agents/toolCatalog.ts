/**
 * Builds the tool catalog the agentic chat loop exposes to the model.
 *
 * Phase 1: a focused slice of the internal search family — document search, web
 * search, and the social/press example tools (`createSearchTools`, finally used
 * by the chat path and not only the board agent). The `research` tool is
 * deliberately excluded: it emits its own inline `[1][2]` markers and citation
 * list, which would collide with the loop's registry-based `[N]` numbering — it
 * stays on the single-pass deep-research path until a Phase 2 citation merge.
 *
 * Document/web search tools are decorated to register their raw results in the
 * per-turn source registry and hand the model a numbered snippet block
 * (`sources`) INSTEAD of the raw results. The model grounds and cites `[N]` from
 * `sources`; the full results live in the registry (for `done.citations` and the
 * persisted searchResults). Returning the lean shape also keeps the sizable
 * `sources` block from being sliced by the loop's safety-net truncation.
 *
 * `scrape_url` is a further catalog tool (defined here, not from
 * createSearchTools): a mid-loop capability to read a named/found page into the
 * same source registry. It does NOT move the pasted-URL `scrape_url` INTENT into
 * the loop — that deterministic fast path stays; this just lets a search/web
 * turn also crawl a page ("suche X und lies den ersten Treffer").
 *
 * Phase 2b: when a `loop` context is supplied (the live agentic path, absent in
 * unit tests) the DOMAIN tools are mounted too — `summary`, `bundestag`,
 * `abgeordnetenwatch`, `umfragen` (see `domainTools.ts`). They mount broadly
 * (not gated on the classified intent) so the model can pick them even when the
 * classifier routed to plain `search`; a general per-turn selector is Phase 3n.
 *
 * Loop-level concerns (guards, SSE cards, timeouts, truncation, step recording)
 * are layered on separately by `wrapToolsForLoop`.
 */
import { friendForAgent, LANDESVERBAENDE, resolveSkillMention } from '@gruenerator/shared/agents';
import { isIntentAllowedForLocale } from '@gruenerator/shared/chat-intents';
import { tool, type Tool, type ToolSet } from 'ai';
import { z } from 'zod';

import { lastUserText } from '../../../agents/langgraph/ChatGraph/nodes/classifierHeuristics.js';
import { looksLikeRecurringOrder } from '../../../agents/langgraph/ChatGraph/nodes/classifierSignals.js';
import { forbidsNewResearch } from '../../../agents/langgraph/ChatGraph/nodes/fastPathGuards.js';
import { env } from '../../../config/env.js';
import { CURRENT_PRODUCT } from '../../../config/product.js';
import { isBrowserAgentConfigured } from '../../../services/browserAgent/runToken.js';
import { buildProductKnowledgeBlock } from '../../../services/chat/productKnowledge.js';
import { crawlAndDistill } from '../../../services/search/index.js';
import { getDeepLService } from '../../../services/translation/DeepLService.js';
import { createLogger } from '../../../utils/logger.js';
import { productText } from '../../../utils/productText.js';
import { validateUrlForFetch } from '../../../utils/validation/urlSecurity.js';
import {
  ATTACHED_DOC_SNIPPET_CHARS,
  ATTACHED_DOCS_TOOL,
  retrievableAttachedSources,
  retrieveAttachedDocuments,
  SLICE_DEFAULT_CHARS,
  SLICE_REGISTER_CHARS,
} from '../services/agenticLoop/attachedDocuments.js';
import {
  readAttachedSlice,
  runAttachedDocumentMode,
} from '../services/agenticLoop/attachedDocumentTools.js';
import { isLoopRerankEnabled } from '../services/agenticLoop/flags.js';
import { isEditorSurface } from '../services/agenticLoop/routing.js';
import { editToolNameFor } from '../services/agenticLoop/types.js';
import {
  mentionsRecipes,
  mentionsRecurringTasks,
  mentionsUserAgents,
} from '../services/agenturaContext.js';
import { artifactKind, type ArtifactKindId } from '../services/artifactKindRegistry.js';
import {
  attachedCloudShareLinks,
  mentionsCloudStorage,
} from '../services/cloudConnectionContext.js';
import { IMAGE_TOOL, imageVisibility } from '../services/imageVisibility.js';
import { hasReachableForm } from '../services/pdfFormAvailability.js';
import { isReisekostenTurn } from '../services/reisekostenAvailability.js';
import { turnImagesOf } from '../services/turnImages.js';

import {
  makeAntragsgruenAgendaTool,
  makeAntragsgruenReadTool,
  makeAntragsgruenMotionTool,
  makeAntragsgruenSiteTool,
  siteCreationConfigured,
} from './antragsgruenSiteTools.js';
import {
  makeAntragsgruenAuswertenTool,
  makeAntragsgruenLesenTool,
  makeAntragsgruenTool,
} from './antragsgruenTools.js';
import { makeAppointmentTools } from './appointmentTools.js';
import { makeAtlassianTool } from './atlassianTools.js';
import { makeBriefingLesenTool } from './briefingLesenTool.js';
import { makeWebsiteErkundenTool } from './browserAgentTool.js';
import { makeCloudFilesTool } from './cloudFileTools.js';
import { isComputerUseTurn, makeBrowserActionTool } from './computerUseClientTool.js';
import { makeEditDocumentTextTool, makeReadDocumentTool } from './documentLoopTools.js';
import {
  makeAbgeordnetenwatchTool,
  makeBundestagTool,
  makeParlamentLesenTool,
  makeBundestagRedenTool,
  makeCreateBoardTool,
  makeCreateDocTool,
  makeCreateExplainableTool,
  makeCreatePdfTool,
  makeCreateSharepicTool,
  makeDocsSearchTool,
  makeEditImageTool,
  makeImageTool,
  makeSummaryTool,
  makeUmfragenTool,
} from './domainTools.js';
import { makeEditArtifactTool } from './editorTools.js';
import { makeEditExplainableTool, makeReadExplainableTool } from './explainableLoopTools.js';
import { makeFriendSettingsTool } from './friendSettingsTool.js';
import { makeGroupsTool } from './groupTools.js';
import { makeBildAnsehenTool } from './imageTools.js';
import { makeLandtagTool, makeNationalratTool } from './landtagTool.js';
import { makeMeetingTools } from './meetingTools.js';
import { makeMemoryTool } from './memoryTools.js';
import {
  CRAWL_SNIPPET_CHARS,
  canReadNamedPages,
  normalisiereUrl,
  pageLabel,
  readNamedPages,
} from './namedPages.js';
import { boundSystemNotebook, makeNotebookSourcesTool } from './notebookSourceTools.js';
import { makeNotebooksTool } from './notebookTools.js';
import {
  makeNuudelCreateTool,
  makeNuudelDeleteTool,
  makeNuudelEditTool,
  makeNuudelReadTool,
  nuudelConfigured,
} from './nuudelTools.js';
import { makeReadPdfFormTool, makeFillPdfFormTool } from './pdfFormTools.js';
import {
  makeBoardsTasksTool,
  makeDocumentsTool,
  makeReadArtifactTool,
  makeFindContentTool,
  makeSearchThreadsTool,
  makeMediaTool,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { makeEditPresentationTool, makeReadPresentationTool } from './presentationLoopTools.js';
import { makeRechnenTool } from './rechnenTool.js';
import { makeRecurringTasksTool } from './recurringTaskTools.js';
import { makeReisekostenLesenTool, makeReisekostenTool } from './reisekostenTools.js';
import { makePollCalendarTool, makeSchedulePollTools } from './schedulePollTools.js';
import { agentAllowsWebSearch, createSearchTools } from './searchTools.js';
import { makeCheckSharepicTool } from './sharepicCheckTool.js';
import { makeEditSharepicTool, makeReadSharepicTool } from './sharepicLoopTools.js';
import { hasThreadSheet, makeEditSheetTool, makeReadSheetTool } from './sheetLoopTools.js';
import {
  makeBlogDeleteTool,
  makeBlogPublishTool,
  makeBlogReadTool,
  makeBlogWriteTool,
} from './siteBlogTools.js';
import {
  makeChatbotReadTool,
  makeChatbotRemoveTool,
  makeChatbotSetTool,
} from './siteChatbotTools.js';
import {
  makeSiteCreateTool,
  makeSiteEditTool,
  makeSiteFormCreateTool,
  makeSitePublishTool,
  makeSiteRebuildTool,
  makeSiteSketchTool,
  makeSitesReadTool,
} from './siteTools.js';
import { makeSocialPostsTool } from './socialPostsTool.js';
import {
  isTabelleAuswertenMountable,
  makeTabelleAuswertenTool,
  tabelleRunsInClient,
} from './tabelleAuswertenTool.js';
import { makeRecipesTool } from './textFormTools.js';
import { threadHasArtifact } from './threadArtifactTarget.js';
import { werkzeugFehler } from './toolFailure.js';
import { makeTranslateTool } from './translationTools.js';
import { makeUserAgentsTool } from './userAgentTools.js';
import { makeVertonenTool } from './voiceTools.js';
import { makeSuggestVorlagenTool, vorlagenForTurn } from './vorlagenTools.js';

import type { ChatGraphState, SearchResult } from '../../../agents/langgraph/ChatGraph/types.js';
import type { RecipeRegistry } from '../services/agenticLoop/recipeRegistry.js';
import type { SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';
import type { SSEWriter } from '../services/sseHelpers.js';
import type { AgentConfig } from './types.js';
import type { Request } from 'express';

const log = createLogger('toolCatalog');

/**
 * Explicit image phrasing gate for demoted `agentic` turns. Without it, ANY
 * "erstelle …"-request whose real tool is missing from the catalog gets funneled
 * into generate_image by the gather prompt's creation push (seen live: a Tally
 * form request rendered as a FLUX image). Confidently classified `image` turns
 * bypass this — the classifier already vetted the phrasing.
 *
 * Diese Liste ist die Zwillingsschwester von `IMAGE_GEN_NOUN_SRC` im
 * Klassifikator, und sie war auseinandergelaufen: `poster` steht dort, hier
 * fehlte es. Folge war kein Fehlverhalten an der sicheren Stelle, sondern genau
 * dort, wo das Gitter gebraucht wird — „Erstell ein Poster" traf die zuversicht-
 * liche Regel und bekam sein Bild, „Gestalte mir ein Poster" wurde demotiert und
 * lief in einen Loop OHNE Bildwerkzeug: Prosa auf einen Bildauftrag. `plakat`
 * kannte keine der beiden Listen; es steht nur hier, weil ein Plakat mit Text
 * ebensogut ein Sharepic sein kann — diese Entscheidung gehört dem Planner, und
 * die trifft er nur, wenn das Werkzeug überhaupt hängt.
 */
const IMAGE_REQUEST_PATTERN =
  /\b(bild(er)?|foto|illustration|grafik|motiv|zeichnung|zeichne|male|visualisier\w*|image|sujet|poster|plakat)\b/i;

/** Tools exposed to the Phase-1 agentic loop. `research` used to be excluded
 *  here as a second, more expensive search door; it no longer exists — the
 *  loop reaches every tier through `web_search`'s `tiefe` parameter. */
const CATALOG_TOOLS = new Set([
  'gruenerator_search',
  'web_search',
  'gruenerator_examples_search',
  'gruenerator_pressemitteilung_examples',
  'gruenerator_wahlpruefstein_examples',
]);

/**
 * The recipes whose turns get `gruenerator_wahlpruefstein_examples`: the
 * generic `wahlpruefstein` and every Landesverband variant
 * (`wahlpruefstein-<lv>`) — found by owner, not by name, so a new LV needs no
 * entry here.
 */
const WAHLPRUEFSTEIN_OWNERS: ReadonlySet<string> = new Set([
  'gruenerator-wahlpruefsteine',
  ...LANDESVERBAENDE.map((lv) => lv.wahlpruefsteinAgentId),
]);

function isWahlpruefsteinRecipe(mention: string | null | undefined): boolean {
  const owner = mention ? resolveSkillMention(mention) : null;
  return owner !== null && WAHLPRUEFSTEIN_OWNERS.has(owner);
}

/** Tools whose results feed the citation registry and get the lean `sources` shape. */
const SOURCE_HARVEST_TOOLS = new Set(['gruenerator_search', 'web_search']);

/**
 * Which record keys gate each search-family tool on the LOOP path — the tool
 * stays away if ANY of them is switched off. The single pass has honoured these
 * keys all along (`searchBranch.ts`, under the intent name), while this catalog
 * mounted the corpora for every turn — so an agent without "Grünerator-Wissen"
 * lost it on single-pass turns and kept it on loop turns, which is the same
 * tool answering to two different rules (#3307).
 *
 * Two keys reach the press examples because two different things write them:
 * `examples` is the agent picker's entry, `pressemitteilung_examples` is the
 * composer toggle and the classifier intent of the same name (`ToolKey` in
 * packages/chat/src/stores/chatStore.ts). Asking only the first would let a
 * composer opt-out close the corpus on single-pass turns and not on loop turns.
 *
 * `web_search` is deliberately absent: its door is the agent's own array, one
 * capability behind two key names, and it closes above via
 * `agentAllowsWebSearch`.
 */
const CATALOG_TOOL_PICKER_KEYS: Readonly<Record<string, readonly string[]>> = {
  gruenerator_search: ['search'],
  gruenerator_examples_search: ['examples'],
  gruenerator_pressemitteilung_examples: ['examples', 'pressemitteilung_examples'],
  gruenerator_wahlpruefstein_examples: ['examples'],
};

/**
 * Chunk limit for `expand_attachment`'s vectorized-doc path — well above the
 * fan-out's per-source share (searchNode.ts, FANOUT_MIN_CHUNKS_PER_SOURCE),
 * since this is a deliberate "give me more of this one file" call, not an
 * even split across many sources competing for the same budget.
 */
const EXPAND_ATTACHMENT_CHUNK_LIMIT = 20;

/**
 * Registration cap for a full inline attachment text handed back via
 * `expand_attachment`. Same reasoning as `CRAWL_SNIPPET_CHARS`: a deliberate
 * reread of a named file deserves more room than an ordinary search snippet.
 */
const EXPAND_ATTACHMENT_SNIPPET_CHARS = 12_000;

/**
 * Crawl budget for `tiefenrecherche` — the ONE tier that reads pages.
 *
 * Until this existed the loop never crawled: `directSearchExecutors` does not
 * contain the word, so even a turn the user explicitly asked to research deeply
 * was written from Linkup snippets, while the single-pass path handed the same
 * question distilled full pages. That made the dominant path the thinner one on
 * exactly the turns that paid for depth.
 *
 * Only on `tiefenrecherche` because only there is the latency licensed: the tier
 * is reachable solely through `resolveSearchTier`, i.e. from the user's own
 * words (`explicitDeepRequest`), and its progress label already promises
 * 15–20 s. On `standard`/`gruendlich` — every ordinary turn — nothing changes.
 *
 * 3 URLs at 4k each is what fits: the tier returns 20 results, and 3×4k + 17×1500
 * is the number `SOURCE_BLOCK_CHARS` was raised to cover. Crawling more would
 * only trigger the registry's shared shrink and take the extra text back out.
 */
const DEEP_CRAWL_URLS = 3;
const DEEP_CRAWL_TARGET_CHARS = 4_000;
/** How far down the hit list to look for three crawlable URLs. */
const DEEP_CRAWL_SCAN_LIMIT = 8;
/** Below `scrape_url`'s 8 s: there the page IS the request, here it is an
 *  enrichment inside a loop that already has a wall-clock budget. */
const DEEP_CRAWL_TIMEOUT_MS = 5_000;

type ExecuteFn = (input: unknown, options: { toolCallId: string }) => Promise<unknown>;

type LoopContext = { sse: SSEWriter; state: ChatGraphState };

/**
 * Read the top hits of a `tiefenrecherche` search and keep the part that answers
 * the question.
 *
 * Gated on the tier the executor reports having SPENT, never on the `tiefe`
 * argument: that argument is the model's request, and `resolveSearchTier` clamps
 * it against what the user actually consented to. Reading it here instead would
 * put the crawl one hallucinated token away.
 *
 * URLs are SSRF-validated even though they come from the search engine rather
 * than from the model. A page that ranks for a query is still third-party text
 * chosen by a third party, and this is a server-side fetch — the same reason
 * `scrape_url` validates. (The single-pass crawl path does not yet; that is a
 * gap there, not a licence here.)
 *
 * Never throws: a crawl that fails, times out or is blocked returns the snippets
 * untouched, which is exactly the behaviour this replaces.
 */
async function crawlDeepHits(
  mapped: SearchResult[],
  result: unknown
): Promise<{ results: SearchResult[]; crawledCount: number }> {
  const meta = (result ?? {}) as { tier?: unknown; query?: unknown };
  if (meta.tier !== 'tiefenrecherche') return { results: mapped, crawledCount: 0 };

  const query = typeof meta.query === 'string' ? meta.query : '';
  // The page the engine already read on this tier, by URL — the crawler then
  // only distills it instead of fetching it again.
  const prefetched = new Map<string, string>();
  const rawResults = (result as { results?: unknown }).results;
  if (Array.isArray(rawResults)) {
    for (const r of rawResults as Array<{ url?: unknown; fullContent?: unknown }>) {
      if (typeof r.url === 'string' && typeof r.fullContent === 'string') {
        prefetched.set(r.url, r.fullContent);
      }
    }
  }
  // Seeds carry only what the crawler needs. Deliberately NOT the whole
  // `SearchResult`: the crawl result is merged back field by field below, and
  // spreading it wholesale would drag `fullContent` — the raw page — into the
  // registry and from there into `chat_messages.tool_results`.
  const seeds: Array<{
    url: string;
    title: string;
    content: string;
    relevance: number;
    fullContent?: string;
  }> = [];
  // Bounded scan: validation is a DNS round trip each, and `tiefenrecherche`
  // hands us 20 hits. Without the bound a run of blocked hosts would turn the
  // search into 20 serial lookups before the first page is even fetched.
  for (const r of mapped.slice(0, DEEP_CRAWL_SCAN_LIMIT)) {
    if (seeds.length >= DEEP_CRAWL_URLS) break;
    if (typeof r.url !== 'string' || !r.url) continue;
    const check = await validateUrlForFetch(r.url);
    if (!check.isValid || !check.url) {
      log.warn(`[toolCatalog] deep crawl skipped ${r.url}: ${check.error ?? 'invalid'}`);
      continue;
    }
    const page = prefetched.get(r.url);
    seeds.push({
      url: r.url,
      title: r.title,
      content: r.content,
      relevance: r.relevance ?? 0,
      ...(page ? { fullContent: page } : {}),
    });
  }
  if (seeds.length === 0) return { results: mapped, crawledCount: 0 };

  try {
    const crawled = await crawlAndDistill(seeds, query, {
      maxUrls: DEEP_CRAWL_URLS,
      timeout: DEEP_CRAWL_TIMEOUT_MS,
      // `query-focused`, unlike `scrape_url`: nobody named these pages, they are
      // search hits standing in for an answer. Selecting against the question is
      // the whole reason to read them rather than trust the snippet.
      mode: 'query-focused',
      targetChars: DEEP_CRAWL_TARGET_CHARS,
      condense: true,
    });
    const byUrl = new Map(crawled.filter((r) => r.crawled && r.content).map((r) => [r.url, r]));
    if (byUrl.size === 0) return { results: mapped, crawledCount: 0 };
    log.info(
      `[toolCatalog] deep crawl: ${byUrl.size}/${seeds.length} Seiten gelesen für "${query.slice(0, 50)}"`
    );
    return {
      results: mapped.map((r) => {
        const hit = typeof r.url === 'string' ? byUrl.get(r.url) : undefined;
        if (!hit?.content) return r;
        return {
          ...r,
          content: hit.content,
          crawled: true,
          ...(hit.distilled != null ? { distilled: hit.distilled } : {}),
          ...(hit.distilledChunks ? { distilledChunks: hit.distilledChunks } : {}),
          ...(hit.sourceChars != null ? { sourceChars: hit.sourceChars } : {}),
        };
      }),
      crawledCount: byUrl.size,
    };
  } catch (err) {
    log.warn(
      `[toolCatalog] deep crawl failed, keeping snippets: ${err instanceof Error ? err.message : String(err)}`
    );
    return { results: mapped, crawledCount: 0 };
  }
}

export interface ChatToolCatalog {
  tools: ToolSet;
  toolNames: string[];
}

export function buildChatToolCatalog(params: {
  agentConfig: AgentConfig;
  sourceRegistry: SourceRegistry;
  /**
   * Die Rezepte, die der Loop in diesem Turn selbst lädt. Nur die PM-Suche
   * liest sie, und nur deren Landesverbands-Ebene: das Rezept entscheidet, ob
   * Partei- oder Fraktionsvorlagen die Erdung stellen. Fehlt sie (Tests, der
   * Board-Agent), bleibt der volle Ausschnitt des Agenten stehen.
   */
  recipeRegistry?: Pick<RecipeRegistry, 'mentions'>;
  /**
   * Live-loop context. Present only on the agentic path; enables the domain
   * tools (summary/bundestag/abgeordnetenwatch) which run existing ChatGraph
   * nodes. Absent in unit tests → search family only.
   */
  loop?: { sse: SSEWriter; state: ChatGraphState; req?: Request; threadId?: string | null };
  /**
   * Beschränkt die Suchfamilie auf die Picker-Auswahl eines gebundenen Agenten
   * (`enabledToolKeys` in `createSearchTools`) — der headless Pfad (#3221)
   * erbt damit die `restrictToAgentTools`-Semantik des alten Recurring-Kerns.
   * Fehlt ⇒ Verhalten unverändert.
   */
  searchToolKeys?: readonly string[];
  /**
   * Nur diese Werkzeuge montieren — Endfilter über den fertigen Katalog (der
   * Sprachport fährt nur seine Auswahl, siehe `voicePort.ts`). Fehlt ⇒
   * Verhalten unverändert.
   */
  toolAllowlist?: readonly string[];
}): ChatToolCatalog {
  const { agentConfig, sourceRegistry, recipeRegistry, loop } = params;

  // "Ohne neue Recherche" is enforced by ABSENCE, not by asking nicely: the
  // search family is simply not built for this turn. Everything else — the
  // artifact tools, the personal-data reads, MCP — stays, because a ban on
  // looking things UP is not a ban on doing the work. See `forbidsNewResearch`.
  const researchBanned = loop
    ? forbidsNewResearch(loop.state.lastUserTextNoMentions ?? lastUserText(loop.state))
    : false;
  if (researchBanned) {
    log.info('[toolCatalog] user forbade new research — search tools not mounted this turn');
  }

  // Welche Rezepte diesen Turn gelten — die ausdrücklich gewählte Kennung
  // plus alles, was der Loop selbst nachlädt. Als Thunk, weil das zweite
  // erst nach dem Bau dieses Katalogs passiert.
  const activeRecipeMentions = (): readonly (string | null | undefined)[] => [
    loop?.state.activeSkillMention,
    ...(recipeRegistry?.mentions ?? []),
  ];

  // No `direct_response` — the loop simply answers without a tool call when no
  // tool is needed (toolChoice stays 'auto').
  const base = createSearchTools(agentConfig, {
    // Unconditional, not a conditional spread: WHICH collections this turn may
    // search now hangs on the locale, so "no loop state" has to resolve to an
    // explicit `null` (→ the German default) rather than to an absent property.
    userLocale: loop?.state.userLocale ?? null,
    // The notebook the turn is scoped to becomes the search default — an
    // @mention first, else the agent's bound notebooks (same priority as
    // `resolveExamplesLvScope`). Without it an LV agent searched `deutschland`.
    ...(loop != null && {
      scopedCollections: loop.state.notebookCollectionIds?.length
        ? loop.state.notebookCollectionIds
        : (loop.state.defaultNotebookCollectionIds ?? []),
    }),
    // Whether the model may actually spend the deep engine when it asks for
    // `tiefe: 'tiefenrecherche'`. Comes from the user's own words, not from the
    // model's judgement — see resolveSearchTier.
    ...(loop?.state.explicitDeepRequest === true && { explicitDeepRequest: true }),
    // What a narrowing `seiten` argument is checked against. The mention-free
    // form, for the same reason the sharepic licence reads it: a mention LABEL
    // ("@[Recherche](tool:web_search)") is not something the user typed about a
    // site. Absent outside the loop → the check is skipped, not inverted.
    ...(loop != null && {
      userText: loop.state.lastUserTextNoMentions ?? lastUserText(loop.state),
    }),
    activeRecipeMentions,
    // Chunk-Rerank vor der Gruppierung. Nur im Loop — der Einzelpfad rerankt
    // danach in `rerankNode`, der Board-Agent gar nicht — und nur mit
    // gesetztem Schalter: Default AUS bis zum Doppelmesslauf (#3120).
    ...(loop != null && isLoopRerankEnabled() && { rerankSearchChunks: true }),
    ...(params.searchToolKeys?.length ? { enabledToolKeys: params.searchToolKeys } : {}),
  });

  // Agents bound to their own corpus (the Landesverband agents and their
  // notebooks) declare no web capability. Their system prompt says so, but a
  // prompt is not a gate: the catalog mounted `web_search` for every agent, so
  // the model could — and did — search the open web anyway. Only the web door
  // closes here; `gruenerator_search` and the example corpora stay mounted.
  const webAllowed = agentAllowsWebSearch(agentConfig);
  if (!webAllowed) {
    delete base.web_search;
    log.info(
      `[toolCatalog] agent ${agentConfig.identifier} has no web capability — web_search/scrape_url not mounted`
    );
  }

  // Die Wahlprüfstein-Beispiele braucht nur ein Turn, auf dem das Rezept gilt —
  // gewählt oder als Default des Agenten. Sonst zahlte ihre Beschreibung auf
  // jeden werkzeugtragenden Aufruf ein (toolScopeBudget.vitest.ts).
  const wahlpruefsteinTurn =
    isWahlpruefsteinRecipe(loop?.state.activeSkillMention) ||
    isWahlpruefsteinRecipe(agentConfig.defaultRecipeMention);
  if (!wahlpruefsteinTurn) delete base.gruenerator_wahlpruefstein_examples;

  const tools: ToolSet = {};
  for (const [name, def] of Object.entries(base)) {
    if (!CATALOG_TOOLS.has(name) || researchBanned) continue;
    const pickerKeys = CATALOG_TOOL_PICKER_KEYS[name];
    if (pickerKeys?.some((key) => loop?.state.enabledTools?.[key] === false)) continue;

    if (!SOURCE_HARVEST_TOOLS.has(name)) {
      // Examples tools: surfaced to the model + UI as-is (they render via the
      // examples card and don't produce `[N]` citations).
      tools[name] = def;
      continue;
    }

    const original = (def as { execute?: ExecuteFn }).execute;
    if (typeof original !== 'function') {
      tools[name] = def;
      continue;
    }
    const decorated: ExecuteFn = async (input, options) => {
      const result = await original(input, options);
      // A note the tool put on its own result — web_search's discarded site
      // scope — is about this very search. The lean shapes below dropped it, so
      // on every search that found something the model still believed the
      // scope had applied.
      const hinweis =
        result &&
        typeof result === 'object' &&
        typeof (result as { hinweis?: unknown }).hinweis === 'string'
          ? { hinweis: (result as { hinweis: string }).hinweis }
          : {};
      const raw =
        result &&
        typeof result === 'object' &&
        Array.isArray((result as { results?: unknown }).results)
          ? ((result as { results: Record<string, unknown>[] }).results ?? [])
          : [];
      if (raw.length === 0) return result;
      // CRITICAL: executeDirectSearch/executeDirectWebSearch items carry their
      // text in `excerpt` (docs) / `snippet` (web) — NOT `content`. The source
      // registry keys on `content`, so without this normalisation every result
      // was skipped as "empty", the model was handed `{ resultCount: 0 }`, and
      // it answered from its own knowledge with no [N] citations.
      const mapped: SearchResult[] = raw.map((r, i) => ({
        source: String(r.source ?? r.domain ?? 'web'),
        title: String(r.title ?? r.source ?? r.url ?? 'Quelle'),
        content: String(r.excerpt ?? r.snippet ?? r.content ?? ''),
        ...(typeof r.url === 'string' ? { url: r.url } : {}),
        // The engine's own ranking, made explicit. `selectAndCrawlTopUrls` picks
        // its crawl targets by `relevance`, and a web hit arrives without a
        // numeric one — so every candidate would tie at 0 and which three pages
        // get read would fall out of sort stability instead of out of the ranking
        // we paid for. (The document search does carry a `relevance`, but as the
        // string 'high'/'medium' — hence the type check rather than a `??`.)
        relevance: typeof r.relevance === 'number' ? r.relevance : 1 - i / raw.length,
        // The web executor normalises `publishedDate` precisely because
        // freshness matters most for web hits — and this mapper used to drop it
        // one hop later, so the writing model saw every source as undated. It
        // then reported a 2023 snippet's "ist Bundesminister" as the current
        // state of affairs. The date is grounding, not just ranking input.
        ...(typeof r.publishedDate === 'string' ? { publishedDate: r.publishedDate } : {}),
        // Which collection a document hit came from — the citation derives the
        // document reader's target from it, so a title the model links as
        // `[Titel](quelle:N)` opens the document instead of leaving the app.
        ...(typeof r.collectionId === 'string' ? { collectionId: r.collectionId } : {}),
        // Notebook source priority — the register line shows it as [maßgeblich]/[nachrangig].
        ...(r.priority === 'high' || r.priority === 'low' ? { priority: r.priority } : {}),
      }));
      const enriched = await crawlDeepHits(mapped, result);
      const sources = sourceRegistry.register(
        enriched.results,
        // One cap for the whole batch, sized for the crawled pages. Harmless for
        // the uncrawled hits alongside them: the cap is a ceiling, and a 1500-char
        // snippet does not grow by being allowed to.
        enriched.crawledCount > 0 ? { snippetChars: DEEP_CRAWL_TARGET_CHARS } : undefined
      );
      if (!sources) return { resultCount: 0, sources: '', ...hinweis };
      // Lean model-facing shape: the numbered `sources` block is the grounding
      // (the raw content lives in the registry → done.citations). Dropping the
      // heavy `results[]` here keeps `sources` intact under result truncation
      // and halves the tokens the model pays per search.
      return {
        resultCount: enriched.results.length,
        sources,
        ...hinweis,
      };
    };
    tools[name] = { ...def, execute: decorated } as ToolSet[string];
  }

  // scrape_url is defined here (not from createSearchTools): a capability the
  // loop model can call to read a page it found or the user named, feeding the
  // content into the source registry like any other search result. URLs are
  // SSRF-validated (CLAUDE.md) before crawling.
  //
  // It belongs to the search family for the ban: reading a page the model picked
  // is new research by any honest reading, and leaving this one door open is
  // exactly how a blocked search reappears as a crawl.
  // Same gate as `web_search` above: for an agent without web capability a
  // crawl is the other door to the same open web.
  // Im Loop dieselbe Freigabe wie das Einlesen benannter Seiten als Dokument
  // (`canReadNamedPages`) — sonst könnte einer der beiden Wege ins Netz gehen,
  // den der andere verschlossen hat.
  if (loop ? canReadNamedPages(agentConfig, loop.state) : webAllowed) {
    tools.scrape_url = tool({
      description: `Liest den Text einer oder mehrerer Webseiten.

NUTZE WENN:
- Der*die Nutzer*in eine URL genannt/eingefügt hat und deren Inhalt gebraucht wird
- Du nach einer Websuche eine konkrete Trefferseite lesen willst

Übergib die vollständigen URLs (inkl. https://). Der Inhalt wird als zitierbare Quelle [N] verfügbar. Lange Seiten kommen nur zum Teil an — die Quellenzeile sagt dann, wie viele Zeichen fehlen. Eine Seite, die schon als Webseite unter den angehängten Dokumenten steht, liest du vollständig mit \`${ATTACHED_DOCS_TOOL}\`.`,
      inputSchema: z.object({
        urls: z.array(z.string()).min(1).max(3).describe('Vollständige URLs inkl. Protokoll'),
      }),
      execute: async ({ urls }) => {
        const { validated, rejected, results } = await readNamedPages(urls);
        const abgelehnt = rejected.map((r) => `${r.url} (${r.grund})`).join('; ');
        if (validated.length === 0) {
          return werkzeugFehler({
            art: 'ungueltige_eingabe',
            ursache: 'Keine gültige oder erlaubte URL',
            befund: abgelehnt ? `Abgelehnt: ${abgelehnt}` : null,
            naechsterSchritt: 'Prüfe die Adresse (inkl. https://)',
          });
        }
        if (results.length === 0) {
          return werkzeugFehler({
            art: 'nicht_verfuegbar',
            ursache: 'Keine der Seiten ließ sich lesen (Timeout, Blockade oder kein Textinhalt)',
            befund: `Versucht: ${validated.join(', ')}${abgelehnt ? `. Abgelehnt: ${abgelehnt}` : ''}`,
            naechsterSchritt:
              'Nenne der Person die Adresse, damit sie selbst nachsehen kann, oder suche die Inhalte per Websuche',
          });
        }
        // A crawl is an explicit "read THIS page" — the user named it or the model
        // picked it out of search hits. Registering it at the ordinary snippet cap
        // meant fetching a 20-80k-char article and showing the model its first few
        // hundred characters, so "fass diesen Artikel zusammen" was answered from
        // the headline.
        const sources = sourceRegistry.register(results, { snippetChars: CRAWL_SNIPPET_CHARS });
        // Teilerfolg nicht als vollständig ausgeben: welche Adressen fehlen und warum.
        const gelesen = new Set(results.map((r) => normalisiereUrl(r.url ?? '')));
        const nichtGelesen = validated.filter((u) => !gelesen.has(normalisiereUrl(u)));
        if (nichtGelesen.length === 0 && rejected.length === 0) {
          return { resultCount: results.length, sources };
        }
        const teilweise = werkzeugFehler({
          art: 'teilweise',
          ursache: `Nur ${results.length} von ${urls.length} Seiten gelesen`,
          befund: [
            nichtGelesen.length
              ? `Nicht lesbar (Timeout, Blockade oder kein Text): ${nichtGelesen.join(', ')}`
              : '',
            abgelehnt ? `Abgelehnt: ${abgelehnt}` : '',
          ]
            .filter(Boolean)
            .join('. '),
          naechsterSchritt: 'Antworte nur aus den gelesenen Seiten und sag, welche fehlen',
        });
        // Kein `error`-Feld: das Lesen hat ja Inhalt geliefert, es zählt nicht als Fehlschlag.
        return {
          resultCount: results.length,
          sources,
          fehlerArt: teilweise.fehlerArt,
          hinweis: teilweise.error,
          naechsterSchritt: teilweise.naechsterSchritt,
        };
      },
    });
  }

  // website_erkunden: a real browser that OPERATES a page (click, search,
  // screenshots) — the interactive sibling of scrape_url, under the same two
  // gates (research ban, web capability). Mounted only where the browser
  // service is deployed AND the API holds its own run-token secret; without
  // either the model endpoint answers 503 and a run could not take a step.
  if (
    loop &&
    !researchBanned &&
    webAllowed &&
    env.BROWSER_AGENT_URL &&
    isBrowserAgentConfigured()
  ) {
    tools.website_erkunden = makeWebsiteErkundenTool({
      sse: loop.sse,
      state: loop.state,
      userId: agentConfig.userId ?? null,
    });
  }

  // expand_attachment: recovers from the fair-split budget in
  // limitMaterialTexts (respondNode.ts) and the fan-out's per-source chunk
  // cap (executeMultiDocFanout, searchNode.ts) by pulling more content for ONE
  // named attachment on demand — see docs/chat-context-memory-paths.md,
  // "Mehrdokument-Fan-out" (M4).
  //
  // Scope note: only resolves attachments carried over from a PRIOR turn
  // (`state.threadAttachments`, which has a stable id + optional documentId
  // per file). A file uploaded THIS turn has no such stable, name-addressable
  // record once contextEnrichmentService.ts has routed and discarded its
  // local `processedMeta` — closing that gap needs a state-schema addition,
  // out of scope here.
  //
  // Mounted only when `threadAttachments` holds a file it can load — one with a
  // `documentId` or `extractedText`, the two branches of `execute` below. Without
  // one every call ends in an error ("Keine Datei", or "keinen nachladbaren
  // Text" for an image-only thread). Mounted on every loop turn it was a dead
  // tool in the request (~270 tokens) and one more distractor for the planner.
  const expandableAttachment = (loop?.state.threadAttachments ?? []).some(
    (a) => a.documentId != null || !!a.extractedText
  );
  if (loop && !researchBanned && expandableAttachment) {
    tools.expand_attachment = tool({
      description: `Lädt mehr Inhalt aus einer Datei nach, die in einem früheren Turn dieses Gesprächs hochgeladen wurde, wenn der bisher gezeigte Auszug für die Aufgabe (z. B. einen Vergleich mehrerer Dateien) nicht ausreicht.

NUTZE WENN:
- Eine Auslassungs-Meldung oder ein "(Ausschnitt, weitere Inhalte über Suche verfügbar)"-Hinweis eine Datei nennt, die du für die Antwort brauchst
- Ein Dateivergleich mit dem bisher gezeigten Auszug erkennbar unvollständig wäre

Übergib den exakten Dateinamen. Funktioniert nur für Anhänge aus früheren Turns dieses Gesprächs — für Dateien aus DIESER Nachricht gibt es ${ATTACHED_DOCS_TOOL}.`,
      inputSchema: z.object({
        attachmentName: z
          .string()
          .describe('Exakter Dateiname des Anhangs aus einem früheren Turn'),
      }),
      execute: async ({ attachmentName }) => {
        const attachment = (loop.state.threadAttachments ?? []).find(
          (a) => a.name.toLowerCase() === attachmentName.toLowerCase()
        );
        if (!attachment) {
          return {
            error:
              `Keine Datei namens "${attachmentName}" aus einem früheren Turn gefunden. ` +
              `Für Dateien, die in DIESER Nachricht hochgeladen wurden, gibt es ${ATTACHED_DOCS_TOOL}.`,
          };
        }

        // Vectorized (large) doc: pull a much bigger sample than the fan-out's
        // per-source share via a fresh, uncapped-relative-to-fanout query.
        if (attachment.documentId) {
          const attachmentDocumentId = attachment.documentId;
          const documentSearchService = (
            await import('../../../services/document-services/DocumentSearchService/index.js')
          ).getQdrantDocumentService();
          const query = loop.state.lastUserTextNoMentions ?? lastUserText(loop.state);
          const response = await documentSearchService.search({
            query,
            userId: agentConfig.userId,
            options: { limit: EXPAND_ATTACHMENT_CHUNK_LIMIT, mode: 'hybrid', threshold: 0.15 },
            filters: { documentIds: [attachmentDocumentId] },
          });
          const results: SearchResult[] = (response.results || []).map((r) => ({
            source: `attachment:${attachment.id}`,
            title: r.title || attachment.name,
            content: r.relevant_content || '',
            ...(r.source_url ? { url: r.source_url } : {}),
            relevance: r.similarity_score ?? 0.5,
            // Derselbe Schlüssel wie im Fan-out (`searchNode.ts:889`). Ohne ihn
            // fällt dieses Werkzeug auf den Inhalts-Schlüssel zurück und legt
            // für die schon mitgeführte Datei einen ZWEITEN Quellenplatz an —
            // also genau die Verdopplung, gegen die der Schlüssel gebaut ist,
            // nur über den Nachlade-Pfad.
            documentId: r.document_id || attachmentDocumentId,
          }));
          if (results.length === 0) {
            return { error: `Konnte keine weiteren Inhalte aus "${attachmentName}" laden.` };
          }
          const sources = sourceRegistry.register(results);
          if (!sources) return { error: `Konnte "${attachmentName}" nicht nachladen.` };
          return { resultCount: results.length, sources };
        }

        // Inline (small) doc: the full text already lives on threadAttachments,
        // untruncated — truncation only happens in the rendered prompt, not here.
        if (attachment.extractedText) {
          const results: SearchResult[] = [
            {
              source: `attachment:${attachment.id}`,
              title: attachment.name,
              content: attachment.extractedText,
            },
          ];
          const sources = sourceRegistry.register(results, {
            snippetChars: EXPAND_ATTACHMENT_SNIPPET_CHARS,
          });
          if (!sources) return { error: `Konnte "${attachmentName}" nicht nachladen.` };
          return { resultCount: 1, sources };
        }

        return { error: `"${attachmentName}" enthält keinen nachladbaren Text.` };
      },
    });
  }

  // The loop's only way to see this turn's images (#3841). Not part of the
  // research ban: reading what the person attached is not new research. Mounted
  // on the same answer that makes the system prompt name it.
  // EINE Liste je Turn: ihr Download-Cache gilt für bild_ansehen und edit_image
  // zusammen, sonst lädt ein Turn, der erst ansieht und dann bearbeitet, das
  // Wolke-Foto zweimal.
  const turnImages = loop ? turnImagesOf(loop.state) : [];
  if (loop && imageVisibility(loop.state, { loop: true }) === 'tool') {
    tools[IMAGE_TOOL] = makeBildAnsehenTool({
      images: turnImages,
      sourceRegistry,
    });
  }

  // Domain tools (loop path only). Mounted BROADLY, not gated on the exact
  // classified intent: the loop's whole point is that the MODEL picks the tool,
  // and the classifier routinely sends Bundestag/politician questions to plain
  // `search` (observed live: "Heizungsgesetz der Grünen Bundestagsfraktion" →
  // intent=search). Intent-gating hid the specialised tool so the model fell
  // back to generic search. The catalog stays small enough for Mistral (~9
  // tools); a per-turn selector is Phase 3n.
  if (loop) {
    const { sse, state } = loop;
    const attachedSources = retrievableAttachedSources(state);

    // `summarize` is the exception to "mounted broadly", and it is gated on
    // STATE, not on wording: it can only add something when the material is NOT
    // already in the prompt. A pasted or small attachment is there in full —
    // the writer can summarise it itself, and mounted anyway `summarize` was
    // the planner's pick for any ask about it (live 29.09.2026: „rechtschreibung
    // korrigieren" on a pasted newsletter, forced search, came back as a
    // summary). A vectorized document is not in the prompt, so it keeps
    // `summarize` beside `dokumente_lesen` as its only full-text path; the
    // `summary` intent brings its own material (documents or the thread).
    // A whole-document turn that fits has the full text in the writer's prompt
    // (wholeDocument.ts) — `summarize` would only re-read it. Live 06.11.2026,
    // once the planner saw a stub instead of the text (#5399), it picked
    // `summarize` anyway: 22 s of map-reduce over a document the writer had.
    if (
      (state.intent === 'summary' || attachedSources.length > 0) &&
      state.wholeDocument?.fits !== true
    ) {
      tools.summarize = makeSummaryTool({ sse, state });
    }

    // dokumente_lesen: gezielte Frage an die Dokumente, die an DIESEN Turn
    // hängen. Gegated an den Dokumenten selbst, nicht an einer Konfiguration
    // daneben — LobeHub montiert sein Gegenstück nur, wenn der Agent zufällig
    // eine Wissensdatenbank konfiguriert hat, und dann kann das Modell eine
    // gerade hochgeladene Datei nicht mehr befragen. Genau die Bauform, die uns
    // den Ausfall vom 23.08.2026 eingebracht hat.
    //
    // Der Vorab-Seed (seedAttachedDocuments) hat die Passagen zur häufigsten
    // Frage schon geholt; dieses Werkzeug ist das Nachfassen, wenn er
    // danebengriff.
    if (attachedSources.length > 0) {
      const mehrere = attachedSources.length > 1;
      // Eine benannte Webseite liegt hier als Dokument (`namedPageDocuments`).
      // Ohne den Zusatz suchte das Modell sie nicht unter „angehängten Dateien"
      // — und „kommunal.de" liest sich wie ein Dateiname.
      const nenne = (s: (typeof attachedSources)[number]) =>
        s.webpage ? `„${s.label}" (Webseite)` : `„${s.label}"`;
      const mitSeiten = attachedSources.some((s) => s.webpage);
      tools[ATTACHED_DOCS_TOOL] = tool({
        description: `Durchsucht die Dokumente, die in diesem Gespräch angehängt${mitSeiten ? ' oder als Webseite gelesen' : ''} sind (${attachedSources.map(nenne).join(', ')}), oder liest sie abschnittsweise im Volltext.

NUTZE WENN eine Frage sich auf eine angehängte Datei bezieht und die bereits gezeigten Passagen nicht ausreichen.

- Für eine gezielte Frage: \`query\` mit einem präzisen Suchbegriff.
- Wenn die Frage keinen brauchbaren Suchbegriff hergibt (z. B. „was steht am Anfang", „lies weiter"): \`abschnitt\` mit \`von\` als Zeichenposition — die Antwort sagt dir, wo du weiterlesen kannst.
- Auch wenn die Frage Vollständigkeit verlangt („alle …", „wie viele …", jede Zeile einer Tabelle, eine ganze Liste): \`abschnitt\`, nicht \`query\` — die Passagensuche ordnet nach Relevanz und liefert nur die besten Treffer, nie alle.
- „Seite N": \`seite\`.
- „wie oft / alle Stellen mit Wort X": \`wortsuche\` statt \`abschnitt\` — zählt vollständig, mit Seite je Fundstelle.
- „wer/was wie oft" (Autor*innen, Kategorien, Anteile): \`zaehlen\` — zählt über den GANZEN Text, welcher Wert wie oft nach einem festen Text steht, z. B. \`nach: "von "\` für Autorenzeilen (gezählt wird am Zeilenanfang; \`zeilenanfang: false\` zählt auch mitten im Satz). Die Anteile in Prozent stehen im Ergebnis — übernimm sie, statt sie nachzurechnen. Zähle nie selbst über gezeigte Passagen: die sind nie das Ganze.
- „steht das so drin / stimmt das Zitat": \`zitat\` mit dem Wortlaut.${mehrere ? '\n- `dateiname` grenzt auf eine der Dateien ein.' : ''}

Genau ein Modus je Aufruf.

NICHT für eine Zusammenfassung des ganzen Dokuments — dafür gibt es \`summarize\`, das den vollständigen Text verarbeitet statt einzelner Passagen.${tools.expand_attachment ? ' Für Anhänge aus FRÜHEREN Turns dieses Gesprächs, deren Auszug nicht reicht: `expand_attachment`.' : ''}`,
        inputSchema: z.object({
          query: z.string().optional().describe('Präziser Suchbegriff für die Passagensuche'),
          dateiname: z
            .string()
            .optional()
            .describe('Exakter Name einer der angehängten Dateien, um darauf einzugrenzen'),
          abschnitt: z
            .object({
              von: z.number().describe('Zeichenposition, ab der gelesen wird (0 = Anfang)'),
              zeichen: z
                .number()
                .optional()
                .describe(`Wie viele Zeichen (Standard ${SLICE_DEFAULT_CHARS})`),
            })
            .optional()
            .describe('Volltext abschnittsweise lesen statt suchen'),
          seite: z.number().int().min(1).optional().describe('Seitenzahl lesen'),
          wortsuche: z
            .object({
              phrase: z.string().describe('Wort oder Wortfolge'),
              grossKlein: z.boolean().optional().describe('Groß/klein beachten'),
            })
            .optional()
            .describe('Alle Vorkommen zählen'),
          zitat: z.string().optional().describe('Wortlaut, der im Dokument stehen soll'),
          zaehlen: z
            .object({
              nach: z
                .string()
                .describe(
                  'Fester Text, nach dem der gezählte Wert steht, z. B. "von " oder "Kategorie: "'
                ),
              zeilenanfang: z
                .boolean()
                .optional()
                .describe(
                  'Standard: true — nur am Zeilenanfang (Autorenzeilen, Felder). false zählt auch mitten im Satz.'
                ),
              grossKlein: z.boolean().optional().describe('Groß/klein beachten'),
            })
            .optional()
            .describe('Häufigkeiten: welcher Wert steht wie oft nach diesem Text (Rest der Zeile)'),
        }),
        execute: async ({ query, dateiname, abschnitt, seite, wortsuche, zitat, zaehlen }) => {
          const modes = [query, abschnitt, seite, wortsuche, zitat, zaehlen].filter(
            (m) => m != null
          );
          if (modes.length > 1) {
            return {
              error:
                'Genau ein Modus je Aufruf: query, abschnitt, seite, wortsuche, zitat oder zaehlen — für mehrere Fragen mehrere Aufrufe.',
            };
          }
          // Das Modell übernimmt die Nennung gern samt Zusatz („kommunal.de
          // (Webseite)") oder nennt eine Seite bei ihrer Adresse — live
          // 26.11.2026 „https://kommunal.de/", und der Fehlschlag sperrte über
          // den Duplikat-Wächter jeden weiteren Versuch. Eine Adresse wird
          // deshalb zu dem Namen, den die Seite als Anhang trägt (`pageLabel`).
          const ohneZusatz = dateiname
            ?.replace(/\s*\(webseite\)\s*$/i, '')
            .replace(/^[„"]|[“"]$/g, '')
            .trim();
          const gesucht = (
            ohneZusatz && /^https?:\/\//i.test(ohneZusatz) ? pageLabel(ohneZusatz) : ohneZusatz
          )?.toLowerCase();
          const scoped = gesucht
            ? attachedSources.filter((s) => s.label.toLowerCase() === gesucht)
            : attachedSources;
          if (scoped.length === 0) {
            return {
              error:
                `Keine angehängte Datei namens "${dateiname}". Verfügbar: ` +
                attachedSources.map((s) => s.label).join(', '),
            };
          }

          if (seite != null || wortsuche != null || zitat != null || zaehlen != null) {
            return runAttachedDocumentMode(
              { seite, wortsuche, zitat, zaehlen },
              { userId: state.agentConfig.userId ?? null, sources: scoped, sourceRegistry }
            );
          }

          // Weder Suchbegriff noch Abschnitt: bei genau einer Datei ist der
          // Anfang die ehrlichere Antwort als eine Ähnlichkeitssuche nach der
          // Frage selbst — die trifft bei „worum geht es hier" nur Zufälliges.
          const readSlice = abschnitt != null || (!query && scoped.length === 1);
          const results = readSlice
            ? await readAttachedSlice({
                userId: state.agentConfig.userId ?? null,
                sources: scoped,
                from: abschnitt?.von ?? 0,
                chars: abschnitt?.zeichen,
              })
            : await retrieveAttachedDocuments(state, query ?? '', { sources: scoped });

          if (results.length === 0) {
            return {
              error: readSlice
                ? 'Kein Text an dieser Stelle — das Dokument ist wohl kürzer.'
                : `Keine passende Passage gefunden. Mit abschnitt.von=0 lässt sich der Text von vorn lesen.`,
            };
          }
          // Eine ausdrückliche Nachlese verdient mehr Platz als ein Suchtreffer
          // — dieselbe Begründung wie an expand_attachment. Der Deckel kommt aus
          // `attachedDocuments`, wo auch die Scheibengrenze davon abgeleitet
          // ist: die beiden Zahlen dürfen nicht auseinanderlaufen, sonst
          // verliert die Scheibe ihr Ende.
          //
          // Auch die Passagensuche liegt über dem Standardmass, und zwar auf
          // demselben Wert wie der Vorab-Abruf: beide fragen dieselben Anhänge
          // mit derselben Bauform ab, und ein Deckel, der sich zwischen Seed und
          // Werkzeug unterscheidet, macht dasselbe Ergebnis je nach Aufrufer
          // unterschiedlich lang.
          const sources = readSlice
            ? sourceRegistry.register(results, { snippetChars: SLICE_REGISTER_CHARS })
            : sourceRegistry.register(results, { snippetChars: ATTACHED_DOC_SNIPPET_CHARS });
          if (!sources) return { error: 'Konnte die angehängten Dokumente nicht lesen.' };
          return { resultCount: results.length, sources };
        },
      });
    }
    // Broad mounting stops at the border. The classifier already degrades
    // `bundestag`/`abgeordnetenwatch` to `web` for de-AT users — but that only
    // rewrote `state.intent`, while this catalog handed the model the tools
    // anyway. So an Austrian turn still cost a tool call that ended in the
    // executor's "nur für Deutschland" decline. Gating here is what makes the
    // downgrade actually take effect on the loop path.
    if (isIntentAllowedForLocale('bundestag', state.userLocale)) {
      tools.bundestag = makeBundestagTool({ state, sourceRegistry });
      // Zwilling von `bundestag` (liest dessen Refs): gleiche Sperre, fällt mit ihm weg.
      tools.parlament_lesen = makeParlamentLesenTool({ state, sourceRegistry });
      // Reden im Plenum (Bundestag-MCP): dieselbe Sperre, derselbe Agent-Schlüssel `bundestag`.
      tools.bundestag_reden = makeBundestagRedenTool({ state, sourceRegistry });
      // Die Landtage (Berlin; weitere je Registry-Eintrag): gleiche Sperre, gleicher Agent-Schlüssel `bundestag`.
      tools.landtag = makeLandtagTool({ state, sourceRegistry });
    } else if (state.userLocale === 'de-AT') {
      // Österreich: der Nationalrat als Einstieg, gelesen über denselben `parlament_lesen`
      // (dessen `quelle` kennt dann nur 'nationalrat').
      tools.nationalrat = makeNationalratTool({ state, sourceRegistry });
      tools.parlament_lesen = makeParlamentLesenTool({ state, sourceRegistry });
    }
    // Antragsgrün (GRÜNE NRW): montiert wie die Parlamente, aber hinter der Gruppe
    // `antragsgruen` (`toolScope.ts`) — sichtbar erst auf @antragsgruennrw, ein
    // Stichwort oder eine frühere Nutzung im Thread.
    if (isIntentAllowedForLocale('antragsgruen', state.userLocale)) {
      tools.antragsgruen = makeAntragsgruenTool({ state, sourceRegistry });
      tools.antragsgruen_lesen = makeAntragsgruenLesenTool({ state, sourceRegistry });
      tools.antragsgruen_auswerten = makeAntragsgruenAuswertenTool({ state, sourceRegistry });
    }
    if (isIntentAllowedForLocale('abgeordnetenwatch', state.userLocale)) {
      tools.abgeordnetenwatch = makeAbgeordnetenwatchTool({ state, sourceRegistry });
    }
    // `umfragen` is not LOCALE-gated: PolitPro covers the Austrian parliaments,
    // and the tool resolves them from `state.userLocale`. It is gated on the
    // picker key behind it ("Umfragen"), which reached nothing at all before
    // #3307 — the checkbox existed and the tool mounted anyway.
    if (state.enabledTools?.['meinungsbild'] !== false) {
      tools.umfragen = makeUmfragenTool({ sourceRegistry, state });
    }
    // Das Briefing (/briefing): Lage des Tages aus dem Monitor. Nicht LOCALE-gated —
    // der Monitor führt beide Regionen, das Werkzeug liest `state.userLocale` selbst.
    // Keine Gruppe in `toolScope.ts`: „Was ist heute los?" trägt kein Stichwort,
    // an dem ein Tor sicher öffnen könnte.
    tools.briefing_lesen = makeBriefingLesenTool({ sourceRegistry, state });
    // Grünerator Friends: die Posts der Grünen nach Datum. Nur im Thread des
    // Social-Media-Friends — dort ist es das Kernwerkzeug, überall sonst kostete
    // es nur ein Schema. Die Routen des Friends sind admin-gegated; wer den
    // Agent per `agentId` anderswo erzwingt, liest öffentliche Posts, mehr nicht.
    if (friendForAgent(state.agentConfig?.identifier)?.id === 'social') {
      tools.social_posts_lesen = makeSocialPostsTool({ sourceRegistry, state });
    }
    // Nur im Thread eines Friends; geteilte, temporäre und kopflose Turns haben keinen.
    if (state.friendContext) {
      tools.friend_einstellungen = makeFriendSettingsTool({
        state,
        sse: loop.sse,
        threadId: loop.threadId ?? null,
      });
    }
    // Documentation search (`hilfe`). Mounted broadly like the other domain
    // tools — the classifier routinely labels an operating question `direct` or
    // `search`, and gating on intent would hide the tool exactly then. In-process
    // BM25, so an unnecessary mount costs nothing but a description.
    if (state.enabledTools?.['hilfe'] !== false) {
      tools.gruenerator_docs_search = makeDocsSearchTool({ sourceRegistry });
    }
    // Ob `cloud_files` diesen Turn montiert wird — VOR dem product_knowledge-
    // Block berechnet, weil es dort einen zweiten Verbraucher hat: der Wolke-
    // Verweis im Tool-Ergebnis darf nie auf ein Werkzeug zeigen, das dieser
    // Turn gar nicht trägt. Die Tore selbst sind am Mount weiter unten erklärt.
    const wolkeInText = mentionsCloudStorage(state.lastUserTextNoMentions ?? lastUserText(state));
    const cloudFilesMounted =
      state.enabledTools?.['cloud_files'] !== false &&
      ((state.cloudConnectionCount ?? 0) > 0 ||
        (state.wolkeFiles?.length ?? 0) > 0 ||
        attachedCloudShareLinks(state.attachedWebpageUrls).length > 0 ||
        wolkeInText);
    // Product self-knowledge: what Grünerator itself offers (Grüneratoren,
    // Werkzeuge, Begriffe, MCP-Server, Wissenssammlungen). Mounted on EVERY
    // loop turn: the loop prompt names the product vocabulary
    // (buildGlossaryVocabularyNote) and the model decides whether to look a
    // term up. It used to be mounted only when the meta regex missed, to
    // avoid the block landing twice — but a regex is not what should decide
    // here (live 27.10.2026: „Was ist Panda?" went to web_search). The block
    // only lands twice if the model calls the tool on a turn that already
    // carries it, and the connected-servers read runs only on MCP questions.
    if (state.enabledTools?.['product_knowledge'] !== false) {
      tools.product_knowledge = tool({
        description: CURRENT_PRODUCT.partyMembership
          ? `Beantwortet Fragen über den Grünerator selbst: verfügbare Grüneratoren (Assistenten), Werkzeuge, eigene Begriffe (Modellstufen Klein/Mittel/Ultra/Panda, Explainable, Podcast, Öko-Modus, Marktplatz, Papierkorb, Konto, App …), MCP-Server/Anbindungen und durchsuchbare Wissenssammlungen.

NUTZE WENN nach Funktionen, Begriffen, Fähigkeiten oder Anbindungen des Grünerators gefragt wird ("was kannst du", "was ist Panda", "welche MCP-Server kennst du"). Schritt-für-Schritt-Anleitungen zur Bedienung ("wie erstelle ich ein Sharepic", "wo finde ich …") liefert gruenerator_docs_search. NICHT für politische Inhalte oder Recherche — und NICHT für die persönlichen Wolke-/Nextcloud-, OneDrive- oder Google-Drive-Verbindungen oder -Dateien der Person: welche Ablagen verbunden sind, beantwortet 'cloud_files' (list_connections).`
          : `Beantwortet Fragen über ${CURRENT_PRODUCT.name} selbst: Funktionen, Werkzeuge und Begriffe. NUTZE WENN nach Funktionen oder Fähigkeiten gefragt wird ("was kannst du", "wie erstelle ich ein Dokument"). NICHT für inhaltliche Fragen, Recherche oder die verbundenen Cloud-Ordner der Person.`,
        inputSchema: z.object({
          topic: z
            .string()
            .describe('Fokus der Frage, z.B. "mcp", "sharepic"; leer für den Überblick')
            .default(''),
        }),
        execute: async ({ topic }) => {
          const knowledge = await buildProductKnowledgeBlock({
            locale: state.userLocale,
            userId: state.agentConfig?.userId ?? null,
            question: `${topic} ${lastUserText(state)}`.trim(),
          });
          // Zweites Netz zum Beschreibungs-Steering: greift der Planer trotzdem
          // zuerst hierher (Live-Ausfall 29.08.2026, „welche wolke links sind
          // verbunden“), trägt das Ergebnis den Verweis, und der nächste
          // Schritt kann sich fangen. Nur wenn der Turn die Wolke selbst
          // nennt: ein Konto MIT Verbindung montiert cloud_files auf JEDEM
          // Turn, und eine fachfremde Produktantwort darf keinen
          // Wolke-Fußnotensatz bekommen (Review-Befund auf #3062).
          return {
            knowledge:
              cloudFilesMounted && wolkeInText
                ? productText`${knowledge}\n\nHinweis: Welche Wolke-/Nextcloud-Freigaben, OneDrive- oder Google-Drive-Konten die Person verbunden hat, steht hier nicht — das beantwortet das Werkzeug cloud_files (action "list_connections").`
                : knowledge,
          };
        },
      });
    }
    // Editor sidebars (docs/sheets/presentations/boards/sharepic studio) EDIT
    // the open artifact — they must never spawn a NEW one (image OR create fat
    // tool). Gated server-side (the frontend not setting the tools:false is not
    // enough).
    // The Sites editor's AI sidebar (`siteScope`) is such a surface too: it edits the
    // open site through the site tools.
    // The site creator likewise: what it makes is the Website, through site_anlegen.
    const editorSurface =
      isEditorSurface(state.enabledTools) || state.siteScope != null || state.siteCreate === true;

    // Tool-based editor edit: the MODEL decides and writes the instruction,
    // instead of the client round-trip to the bespoke /api/{sheets,…}/:id/ai
    // endpoint (plan-and-send surfaces) or the classifier's `edit_current_doc`
    // verdict (the doc dispatch). Mounted only when the router resolved a
    // surface for this turn (state.editToolSurface set); a turn the
    // kill-switches held back has NO edit path and says so (artifactNotes).
    // appliedOpsLog is per-turn.
    if (state.editToolSurface) {
      const editTool = makeEditArtifactTool({ sse, state, sourceRegistry, appliedOpsLog: [] });
      if (editTool) tools[editToolNameFor(state)] = editTool;
    }

    // Chat sharepic: lesen und überarbeiten statt eine Änderung zu behaupten.
    // Der Studio-Editor hat sein eigenes Werkzeug (edit_current_sharepic).
    const hasChatSharepic =
      state.currentSharepic != null ||
      state.lastTurnEditables?.includes('sharepic') === true ||
      state.threadArtifacts?.some((a) => a.kind === 'sharepic') === true;
    if (
      loop.threadId &&
      hasChatSharepic &&
      !editorSurface &&
      state.enabledTools?.['sharepic'] !== false
    ) {
      const sharepicCtx = { sse, state, threadId: loop.threadId };
      if (state.enabledTools?.['read_sharepic'] !== false) {
        tools.read_sharepic = makeReadSharepicTool(sharepicCtx);
      }
      if (state.enabledTools?.['edit_sharepic'] !== false) {
        tools.edit_sharepic = makeEditSharepicTool(sharepicCtx);
      }
      // Prüfen heisst: der Zug pausiert, der Browser rendert (clientToolGate) —
      // nur mit einer Oberfläche, die das kann (Web, nicht Mobile/Voice).
      if (state.clientCanRenderSharepic && state.enabledTools?.['check_sharepic'] !== false) {
        tools.check_sharepic = makeCheckSharepicTool();
      }
      // Neben dem Überarbeiten auch das Neuerstellen, ohne Zwang: ob „dann
      // erstelle ein neues" ein neues meint, liest der Planer aus dem Gespräch.
      // Ohne das Werkzeug blieb ihm nur edit_sharepic (Alfter, 09.11.2026, #5511).
      // Ein bestellter Verbund unten überschreibt den Eintrag mit demselben Werkzeug.
      tools.sharepic = makeCreateSharepicTool({
        ...sharepicCtx,
        researchBanned,
      });
    }

    // Chat-Tabelle: lesen und ändern statt eine Änderung zu behaupten (#4457).
    // Ist die Tabelle im Panel offen, ändert edit_document sie direkt.
    if (
      loop.threadId &&
      hasThreadSheet(state) &&
      !editorSurface &&
      state.editToolSurface !== 'sheet'
    ) {
      const sheetCtx = { state, threadId: loop.threadId };
      if (state.enabledTools?.['read_sheet'] !== false) {
        tools.read_sheet = makeReadSheetTool(sheetCtx);
      }
      if (state.enabledTools?.['edit_sheet'] !== false) {
        tools.edit_sheet = makeEditSheetTool(sheetCtx);
      }
    }

    // Chat-Präsentation (#4456): bis hierhin gab es keinen Weg, sie aus dem
    // Chat zu ändern. Ist sie im Panel offen, ändert edit_document sie direkt.
    if (
      loop.threadId &&
      threadHasArtifact(state, 'presentation') &&
      !editorSurface &&
      state.editToolSurface !== 'presentation'
    ) {
      const presentationCtx = { state, threadId: loop.threadId, sse: loop.sse };
      if (state.enabledTools?.['read_presentation'] !== false) {
        tools.read_presentation = makeReadPresentationTool(presentationCtx);
      }
      if (state.enabledTools?.['edit_presentation'] !== false) {
        tools.edit_presentation = makeEditPresentationTool(presentationCtx);
      }
    }

    // Chat-Explainable (#4459): lesen und Text ändern statt um Einfügen zu bitten.
    if (loop.threadId && threadHasArtifact(state, 'explainable') && !editorSurface) {
      const explainableCtx = { state, threadId: loop.threadId };
      if (state.enabledTools?.['read_explainable'] !== false) {
        tools.read_explainable = makeReadExplainableTool(explainableCtx);
      }
      if (state.enabledTools?.['edit_explainable'] !== false) {
        tools.edit_explainable = makeEditExplainableTool(explainableCtx);
      }
    }

    // Chat-Dokument: gezielte Ersetzungen statt Volltext samt Karte (modify_doc).
    // Ist es im Panel offen, ändert edit_document es direkt.
    if (
      loop.threadId &&
      threadHasArtifact(state, 'document') &&
      !editorSurface &&
      state.editToolSurface !== 'doc'
    ) {
      const documentCtx = { state, threadId: loop.threadId, sse: loop.sse };
      if (state.enabledTools?.['read_document'] !== false) {
        tools.read_document = makeReadDocumentTool(documentCtx);
      }
      if (state.enabledTools?.['edit_document_text'] !== false) {
        tools.edit_document_text = makeEditDocumentTextTool(documentCtx);
      }
    }

    // Personal-data resource tools: the user's OWN documents, boards, tasks,
    // groups, media and notebooks (read + light management). Always mounted (the
    // model picks them), each gated by enabledTools so an agent can opt out.
    // Mutations reuse the confirm_action flow / write-access checks (see
    // personalDataTools.ts); reads only touch user-scoped services.
    const personalCtx: PersonalToolCtx = {
      state,
      sse,
      threadId: loop.threadId ?? null,
      sourceRegistry,
    };
    // "Eigene Inhalte" (`user_content`) is the picker key that covers the
    // user's own texts and documents; the per-tool keys are the finer grain the
    // loop's other callers switch on. Both are asked, because only the picker
    // key is something an agent could actually uncheck — and it gated nothing
    // until #3307, so an agent told not to read the user's content read it.
    const userContentAllowed = state.enabledTools?.['user_content'] !== false;
    if (userContentAllowed && state.enabledTools?.['find_content'] !== false) {
      tools.find_content = makeFindContentTool(personalCtx);
    }
    if (state.enabledTools?.['search_threads'] !== false) {
      tools.search_threads = makeSearchThreadsTool(personalCtx);
    }
    if (userContentAllowed && state.enabledTools?.['documents'] !== false) {
      tools.documents = makeDocumentsTool(personalCtx);
      // Gated together with `documents` on purpose: they are the pointer and
      // the content of the same thing. A catalog that can LIST artifacts but
      // never OPEN one is what left "vergleiche das PDF und die Präsentation"
      // answerable only by invention.
      tools.read_artifact = makeReadArtifactTool(personalCtx);
    }
    if (state.enabledTools?.['boards_tasks'] !== false) {
      tools.boards_tasks = makeBoardsTasksTool(personalCtx);
    }
    if (state.enabledTools?.['groups'] !== false) {
      tools.groups = makeGroupsTool(personalCtx);
    }
    // Hinter der Gruppe `antragsgruen` (`toolScope.ts`); ohne Zugangsdaten des
    // Grünerator-Kontos bei antragsgruen.de gibt es nichts anzulegen.
    if (isIntentAllowedForLocale('antragsgruen', state.userLocale) && siteCreationConfigured()) {
      tools.antragsgruen_seite_anlegen = makeAntragsgruenSiteTool(personalCtx);
      tools.antragsgruen_antrag_stellen = makeAntragsgruenMotionTool(personalCtx);
      tools.antragsgruen_tagesordnung = makeAntragsgruenAgendaTool(personalCtx);
      tools.antragsgruen_seite_lesen = makeAntragsgruenReadTool(personalCtx);
    }
    // Hinter der Gruppe `nuudel` (`toolScope.ts`); Anlegen, Bearbeiten und
    // Löschen fragen über das Freigabe-Gate (`INTERNAL_APPROVAL_REQUIRED_TOOLS`).
    if (nuudelConfigured()) {
      tools.nuudel_umfrage_anlegen = makeNuudelCreateTool(personalCtx);
      tools.nuudel_umfrage_lesen = makeNuudelReadTool(personalCtx);
      tools.nuudel_umfrage_bearbeiten = makeNuudelEditTool(personalCtx);
      tools.nuudel_umfrage_loeschen = makeNuudelDeleteTool(personalCtx);
    }
    // Hinter der Gruppe `terminumfragen`; Antworten, Teilen, Festlegen und Löschen fragen über das Gate.
    if (state.schedulePollsEntitled) {
      Object.assign(tools, makeSchedulePollTools(personalCtx));
      tools.terminumfrage_kalender_abgleichen = makePollCalendarTool(personalCtx);
    }
    // Hinter der Gruppe `meetings`; Aufgaben übernehmen und Teilen fragen über das Gate.
    // Kalender und Meetings sind einzeln freigeschaltet.
    if (state.calendarEntitled || state.meetingsEntitled) {
      const meetingTools = makeMeetingTools(personalCtx, { external: true });
      if (state.calendarEntitled) {
        tools.kalender_lesen = meetingTools.kalender_lesen;
        Object.assign(tools, makeAppointmentTools(personalCtx));
      }
      if (state.meetingsEntitled) {
        tools.meetings_lesen = meetingTools.meetings_lesen;
        tools.meeting_aufgaben_uebernehmen = meetingTools.meeting_aufgaben_uebernehmen;
        tools.meeting_teilen = meetingTools.meeting_teilen;
      }
    }
    // Hinter der Gruppe `sites` (`toolScope.ts`), nur mit Freischaltung, im Web und im
    // Website-Creator der App (`sitesToolsAllowed`);
    // Veröffentlichen fragt über das Freigabe-Gate (`INTERNAL_APPROVAL_REQUIRED_TOOLS`).
    // Im Sites-Editor (`siteScope`) an die offene Website gebunden: kein Anlegen einer
    // weiteren, Veröffentlichen nur für Admins der Website.
    if (state.sitesEntitled) {
      tools.sites_lesen = makeSitesReadTool(personalCtx);
      if (!state.siteScope) tools.site_anlegen = makeSiteCreateTool(personalCtx);
      // Der Website-Creator der App baut nur Websites.
      if (!state.siteScope && !state.siteCreate) {
        tools.site_form_anlegen = makeSiteFormCreateTool(personalCtx);
      }
      if (state.siteCreate) tools.site_skizze = makeSiteSketchTool();
      tools.site_bearbeiten = makeSiteEditTool(personalCtx);
      tools.site_neu_aufbauen = makeSiteRebuildTool(personalCtx);
      if (!state.siteScope || state.siteScope.role === 'admin') {
        tools.site_veroeffentlichen = makeSitePublishTool(personalCtx);
      }
      // Der Blog der Website: Schreiben bleibt privat, Veröffentlichen und Löschen fragen.
      tools.blog_lesen = makeBlogReadTool(personalCtx);
      tools.blog_artikel_schreiben = makeBlogWriteTool(personalCtx);
      if (!state.siteScope || state.siteScope.role === 'admin') {
        tools.blog_artikel_veroeffentlichen = makeBlogPublishTool(personalCtx);
        tools.blog_artikel_loeschen = makeBlogDeleteTool(personalCtx);
      }
      // Der Chatbot der Website: nur wer Chatbots nutzen darf (`chatbotsEntitled`, vorerst
      // Instanz-Admins) und nur für Admins der Website; Einrichten und Entfernen fragen.
      if (state.chatbotsEntitled && (!state.siteScope || state.siteScope.role === 'admin')) {
        tools.chatbot_lesen = makeChatbotReadTool(personalCtx);
        tools.chatbot_einrichten = makeChatbotSetTool(personalCtx);
        tools.chatbot_entfernen = makeChatbotRemoveTool(personalCtx);
      }
    }
    if (state.enabledTools?.['media'] !== false) {
      tools.media = makeMediaTool(personalCtx);
    }
    if (state.enabledTools?.['notebooks'] !== false) {
      tools.notebooks = makeNotebooksTool(personalCtx);
    }
    // Ein Agent mit eigenem System-Notebook liest es auch ohne `user_content`:
    // die Freigabe hängt am Eigentümer des Notebooks (öffentliche
    // Parteiinhalte), nicht am Werkzeug. Dann nur System-Notebooks, nur lesen.
    if (
      (userContentAllowed || boundSystemNotebook(state) != null) &&
      state.enabledTools?.['notebook_quellen'] !== false
    ) {
      tools.notebook_quellen = makeNotebookSourcesTool(personalCtx, {
        systemOnly: !userContentAllowed,
      });
    }
    // DeepL translation. Mounted broadly like the domain tools — the model
    // decides — but only when a key is configured: a tool that always answers
    // "nicht eingerichtet" would cost a schema on every turn for nothing.
    if (getDeepLService() && state.enabledTools?.['text_uebersetzen'] !== false) {
      tools.text_uebersetzen = makeTranslateTool({ state });
    }
    // The person's explicit memory. Only with the profile switch on: with it
    // off the prompt carries no GEDÄCHTNIS block either, and a tool that can
    // save into a store nobody reads would be a lie in the other direction.
    if (state.memoryEnabled && state.enabledTools?.['memory'] !== false) {
      tools.memory = makeMemoryTool(personalCtx);
    }
    // Wiederkehrende Aufgaben (Agentura). Nicht breit montiert — das Schema
    // trägt den ganzen Takt-Block und kostet auf jedem Turn. Drei Tore:
    //
    // 1. Der Pin. Tier 3.4 des Klassifikators erkennt den Dauerauftrag
    //    („erinnere mich jeden Montag …") und setzt `mentionPinnedTool`; der
    //    Pin zwingt den Turn in die Schleife und kündigt dem Modell das
    //    Werkzeug an (`buildPinnedToolNote`) — ein Pin auf ein nicht montiertes
    //    Werkzeug wäre still wirkungslos.
    // 2. Derselbe Detektor noch einmal, für den Fall, dass der Turn auf einem
    //    anderen Weg in die Schleife kam (Erwähnung, Verbund).
    // 3. Das Vokabular fürs Verwalten: „pausier die Erinnerung", „welche
    //    Aufgaben laufen bei mir".
    const agenturaText = state.lastUserTextNoMentions ?? lastUserText(state);
    // Experimentell: ohne den Schalter `scheduled_tasks_enabled` (Einstellungen)
    // montiert nichts, damit das Modell die Funktion gar nicht erst anbietet.
    if (
      state.scheduledTasksEnabled &&
      state.enabledTools?.['recurring_tasks'] !== false &&
      (state.mentionPinnedTool === 'recurring_tasks' ||
        looksLikeRecurringOrder(agenturaText) ||
        mentionsRecurringTasks(agenturaText))
    ) {
      tools.recurring_tasks = makeRecurringTasksTool(personalCtx);
    }
    // Eigene Grünerator-Agenten (Agentura). Zwei Tore: das Vokabular („bau mir
    // einen Agenten", „meine Agenten", Persona, Systemrolle) — oder der Thread
    // läuft selbst mit einem User-Agent (`agentConfig.isUserAgent`, gesetzt in
    // `agentLoader.getAgentForUser`): dort soll „ändere deine Rolle" ohne
    // Stichwort treffen. Ein Registry-Agent montiert es nicht, er ist hier
    // ohnehin unantastbar.
    if (
      state.enabledTools?.['user_agents'] !== false &&
      (state.agentConfig?.isUserAgent === true || mentionsUserAgents(agenturaText))
    ) {
      tools.user_agents = makeUserAgentsTool(personalCtx);
    }
    // Rezepte und eigene Textformen („Texte anlernen"). Nur das Vokabular:
    // ein aktives Rezept heißt „anwenden", das macht `rezept_laden` (immer
    // montiert, sobald der Katalog nicht leer ist); verwalten will, wer es
    // sagt — „welche Rezepte gibt es", „lern meinen Stil", „lösch die Textform".
    if (state.enabledTools?.['recipes'] !== false && mentionsRecipes(agenturaText)) {
      tools.recipes = makeRecipesTool(personalCtx);
    }

    // Die verbundene Wolke. Zwei Tore, in dieser Reihenfolge:
    //
    // 1. Der Verbindungszähler (`buildStreamContext`, 60-s-Cache). Wer eine
    //    Wolke hat, bekommt das Werkzeug IMMER — „Welche Ordner gibt es?" nennt
    //    die Wolke nicht, und eine erfundene Fehlanzeige („du hast keine
    //    Dateien") ist die teuerste Ausfallform, weil sie wie eine geprüfte
    //    Antwort aussieht.
    // 2. Das Vokabular, nur für Konten OHNE Verbindung — sonst könnte niemand
    //    per Chat eine anlegen. Ein Konto ohne Wolke zahlt für dieses Werkzeug
    //    also nur, wenn es selbst davon anfängt.
    //
    // Ein Wolke-Anhang in diesem Turn zählt wie das Vokabular: die Person hat
    // die Datei über den Picker gewählt, der Text sagt darüber nichts. Aus
    // demselben Grund zählt ein über `@link` angehängter Freigabe-Link —
    // dessen URL steht ebenfalls nur in den Anhangsdaten.
    if (cloudFilesMounted) {
      tools.cloud_files = makeCloudFilesTool(personalCtx);
    }

    // Jira/Confluence (read-only): mounted only for an account that has at
    // least one of them connected — no word gating, an unconnected account
    // pays nothing. The count is a 60 s cache filled in `buildStreamContext`.
    const atlassianConnections = state.atlassianConnections ?? { jira: false, confluence: false };
    if (
      state.enabledTools?.['atlassian'] !== false &&
      (atlassianConnections.jira || atlassianConnections.confluence)
    ) {
      tools.atlassian = makeAtlassianTool({
        state,
        sourceRegistry,
        connections: atlassianConnections,
      });
    }

    // PDF form tools. `hasReachableForm` carries the `isFillablePdf` verdict
    // for BOTH halves — from the DB for earlier turns, via `pdfFormCandidates`
    // (attachmentProcessing, #2835) for this one. The scope note lives at the
    // predicate, not here, so the two cannot drift.
    //
    // `pdfFillable` is the load-bearing half (until #6197 it was `hasFileData`,
    // when only forms kept their bytes; now every PDF ≤ 8 MB does). It used to be `mimeType` alone,
    // with the reasoning that threadAttachments carries no bytes and the tool
    // could report honestly if the stored form turned out not to be fillable.
    // That was true while nobody knew better at mount time — but the upload path
    // decides the very same question and records the answer: the verdict
    // of `isFillablePdf` is stored as `pdf_fillable` (attachmentProcessingService),
    // and `getThreadPdfFiles` filters on exactly that column. Mounting an EARLIER turn's PDF on mimeType therefore offered
    // two tools that COULD NOT succeed — not even the honest report, since
    // `resolvePdf` never got bytes to probe. The failure was not free: forced to
    // open with a tool call (shouldForceFirstToolCall) the planner reached for
    // `read_pdf_form` on a Datenschutzerklärung and spent a step on "Es ist kein
    // PDF-Formular angehängt" — while a PDF plainly was (live 24.08.2026,
    // thread 4517d0d9).
    //
    // Not narrowed to `pdfFormAttachments`: that would take the form away one
    // turn after it was uploaded, which is the regression this comment used to
    // guard against. The predicate itself lives in `hasReachableForm` — the
    // routing stage asks the same question and used to answer it differently.
    if (hasReachableForm(state) && state.enabledTools?.['pdf_form'] !== false) {
      const pdfCtx = { state, sse, threadId: loop.threadId ?? null };
      tools.read_pdf_form = makeReadPdfFormTool(pdfCtx);
      tools.fill_pdf_form = makeFillPdfFormTool(pdfCtx);
    }
    // Tabellen rechnen: im Browser (Pyodide), wo der Client das kann, sonst in
    // der Melious-Sandbox. Mit Thread — Pause und gespeicherte Tabelle hängen an
    // ihm. Vor dem Lauf fragt das Freigabe-Gate (INTERNAL_APPROVAL_REQUIRED_TOOLS) —
    // das ohne angemeldete Person aus ist; dann lieber gar nicht montieren.
    if (loop.threadId && isTabelleAuswertenMountable({ ...state, agentConfig })) {
      tools.tabelle_auswerten = makeTabelleAuswertenTool(
        tabelleRunsInClient(state) ? undefined : { state, sse, threadId: loop.threadId }
      );
    }
    if (loop.threadId && isComputerUseTurn(state)) {
      tools.browser_action = makeBrowserActionTool();
      // Zwei Browser im selben Zug: das Modell nähme sonst den ohne Anmeldungen.
      delete tools.website_erkunden;
    }
    // Reisekostenabrechnung (Beta). Nur in Reisekosten-Turns: das Eingabeschema
    // ist gross und zählte sonst gegen das Katalogbudget jedes Recherche-Turns.
    // Dasselbe Prädikat entscheidet im Routing, ob der Turn in den Loop geht.
    if (
      !editorSurface &&
      isReisekostenTurn(
        state.activeSkillMention,
        state.lastUserTextNoMentions ?? lastUserText(state),
        state.messages
      )
    ) {
      tools.reisekosten_abrechnung = makeReisekostenTool({ state, sse });
      tools.reisekosten_abrechnungen = makeReisekostenLesenTool({ state, sse });
    }
    // Text → audio file (Grünerator Voice engine). Never in an editor sidebar:
    // the file is a NEW artifact, and those surfaces only edit the open one.
    // The voice comes from the person's settings, the same precedence the
    // read-aloud button and /api/voice/speech/generate use.
    if (!editorSurface && state.enabledTools?.['vertonen'] !== false) {
      tools.vertonen = makeVertonenTool({
        state,
        sse,
        voiceId: loop.req?.user?.tts_voice_id ?? null,
      });
    }
    // Exaktes Rechnen und Zählen (Plan auf der Lane `compute`, Rechnung in JS).
    // Ersetzt im Loop den Einzeldurchlauf-Zweig `compute`; das Modell entscheidet,
    // wann es rechnet, auch mitten in einer Recherche.
    if (!editorSurface && state.enabledTools?.['rechnen'] !== false) {
      tools.rechnen = makeRechnenTool({ state, sse });
    }
    // Sharepic-Vorlagen zum Beitrag. Der Katalog steht in der Beschreibung
    // (~1k Tokens), deshalb nur auf Zuruf oder unter einem Social-Rezept.
    if (!editorSurface && state.enabledTools?.['vorlagen'] !== false) {
      const vorlagen = vorlagenForTurn(state, activeRecipeMentions());
      if (vorlagen) tools.vorlagen_vorschlagen = makeSuggestVorlagenTool({ sse, state, vorlagen });
    }
    // Image is expensive + rate-limited and the classifier routes it reliably,
    // so it stays intent-scoped (and gated). Editing it is `edit_image` below.
    // 'agentic' (demoted) turns mount it ONLY on explicit image phrasing
    // (IMAGE_REQUEST_PATTERN) — image phrasings the confident heuristic misses
    // land there; idempotency + forceFinish cap quota at one image per turn.
    // Never in an editor surface (that would create a new image).
    if (
      !editorSurface &&
      (state.intent === 'image' ||
        (state.intent === 'agentic' &&
          IMAGE_REQUEST_PATTERN.test(state.lastUserTextNoMentions ?? lastUserText(state)))) &&
      state.enabledTools?.['image'] !== false
    ) {
      tools.generate_image = makeImageTool({ sse, state });
    }
    // Ein Bild verändern: das zuletzt erzeugte des Threads (ohne `bild`) oder
    // ein Foto der Bildliste (mit `bild`: Anhang, Wolke oder ein früher im
    // Thread hochgeladenes Foto, `listTurnImageRefs` — die Vorlage für
    // „ein Bild von mir, wie ich …"). Ob ein Turn es meint, entscheidet der
    // Planer, nicht eine Bearbeitungs-Vokabel (live 05.11.2026: „passe die
    // grafik noch einmal an" ohne Werkzeug → erfundene Anpassung). Ein
    // ANGEHÄNGTES Foto nahm das Werkzeug früher nicht ernst genug: ohne `bild`
    // hätte es das falsche (zuletzt erzeugte) Bild genommen. Deshalb bleibt der
    // Standard an `lastToolContext` + „keine Anhänge" gebunden (siehe
    // `makeEditImageTool`), und Turn-Fotos erreicht nur die ausdrückliche Nummer.
    if (
      !editorSurface &&
      state.enabledTools?.['image_edit'] !== false &&
      ((state.lastToolContext?.kind === 'image' && (state.imageAttachments?.length ?? 0) === 0) ||
        imageVisibility(state, { loop: true }) === 'tool')
    ) {
      tools.edit_image = makeEditImageTool({
        sse,
        state,
        threadId: loop.threadId ?? null,
        turnImages,
        lastImageDefault:
          state.lastToolContext?.kind === 'image' && (state.imageAttachments?.length ?? 0) === 0,
      });
    }
    // Compound generation fat tools (Phase 3n): ONE tool per turn, chosen by the
    // generation KIND the router derived (from intent OR — for a demoted
    // `agentic` turn — the text noun). Pure "mach ein Sharepic" keeps its direct
    // dispatch + fixed text (compoundGenerationKind is null → nothing mounted).
    // The sharepic key is load-bearing (`sharepic` drives card rehydration +
    // follow-up edits); presentation/sheet/document persist via createdDocument;
    // board renders from the `done` event.
    if (state.compoundGeneration === true && loop.req && !editorSurface) {
      const req = loop.req;
      const kind = state.compoundGenerationKind;
      // The catalog key IS the registry's `loopToolName` — the same string
      // `forceCompoundGeneration` looks the tool up by, so the two cannot drift.
      if (kind != null) {
        const { loopToolName } = artifactKind(kind);
        if (state.enabledTools?.[loopToolName] !== false) {
          tools[loopToolName] = artifactTool(kind, {
            sse,
            state,
            req,
            threadId: loop.threadId ?? null,
            sourceRegistry,
            researchBanned,
          });
        }
      }
    }
    // Die Präsentation hängt auch ohne erkannte Art, aber ohne Garantie: Ob der Turn
    // eine bestellt, entscheidet das Modell. Die Art kommt aus Verb plus Substantiv
    // (`compoundGenerationKind`), und „Ich brauche eine PowerPoint…“ oder „Präsi zu
    // Radwegen“ trugen keins — sechs von 24 Aufträgen im Chat-Test bekamen eine
    // Gliederung samt „technisch nicht verfügbar“ (#5956). Keine weitere Wortliste:
    // das Werkzeug kostet einen kurzen Auftragstext im Schema, und
    // `forceCompoundGeneration` greift weiter nur bei erkannter Art. Auch neben einer
    // anderen Art: „Präsentation mit 5 Folien und dazu ein Sharepic“ bekam sonst nur
    // das Sharepic, und das Modell meldete die Präsentation als erstellt (#5957).
    // Grenze: Sobald ein Artefakt steht, nimmt `forceFinish` alle Werkzeuge weg; beide
    // entstehen nur, wenn das Modell sie im selben Schritt ruft.
    // Ein Produkt mit eigener Werkzeugliste hat keine Agents mit eigenem Zuschnitt; dort
    // hängen so alle Erstell-Werkzeuge: „Lege ein Board an“ trägt kein erkanntes Verb.
    if (loop.req && !editorSurface) {
      const kinds: readonly ArtifactKindId[] =
        CURRENT_PRODUCT.chatTools === null
          ? ['presentation']
          : ['document', 'sheet', 'presentation', 'board'];
      for (const kind of kinds) {
        const { loopToolName } = artifactKind(kind);
        if (tools[loopToolName] || state.enabledTools?.[loopToolName] === false) continue;
        tools[loopToolName] = artifactTool(kind, {
          sse,
          state,
          req: loop.req,
          threadId: loop.threadId ?? null,
          sourceRegistry,
          researchBanned,
        });
      }
    }
  }

  if (params.toolAllowlist) {
    const allowed = new Set(params.toolAllowlist);
    for (const name of Object.keys(tools)) {
      if (!allowed.has(name)) delete tools[name];
    }
  }

  return { tools, toolNames: Object.keys(tools) };
}

/**
 * The creating tool for one artifact kind — what the chat loop mounts for a
 * compound turn and the voice port (voicePort.ts) for a spoken order.
 */
export function artifactTool(
  kind: ArtifactKindId,
  ctx: {
    sse: SSEWriter;
    state: ChatGraphState;
    req: Request;
    threadId: string | null;
    sourceRegistry: SourceRegistry;
    researchBanned: boolean;
  }
): Tool {
  const { sse, state, req, threadId, sourceRegistry, researchBanned } = ctx;
  // The generation tools stay mounted under a research ban — only their
  // opening line flips from "Recherchiere ZUERST" to "arbeite mit dem, was
  // im Gespräch steht". Telling the model to search with no search tool
  // mounted is how a turn stalls or invents one.
  //
  // One factory per kind, keyed by the registry's union instead of a chain
  // of `else if`. The factories genuinely differ — the PDF tool carries the
  // letterhead/sender/edit inputs, the board tool has no card path — so what
  // is unified is the LOOKUP, not the construction. The `Record<
  // ArtifactKindId, …>` is what buys the check: a new kind in the registry
  // stops compiling here until it has a factory, where the chain would just
  // have fallen through and mounted nothing at all. A turn like that still
  // promised the artifact — `forceCompoundGeneration` then looks for a tool
  // that was never there.
  const mount: Readonly<Record<ArtifactKindId, () => Tool>> = {
    sharepic: () =>
      makeCreateSharepicTool({
        sse,
        state,
        threadId,
        researchBanned,
      }),
    presentation: () =>
      makeCreateDocTool({
        kind: 'presentation',
        sse,
        state,
        req,
        sourceRegistry,
        researchBanned,
      }),
    sheet: () =>
      makeCreateDocTool({
        kind: 'sheet',
        sse,
        state,
        req,
        sourceRegistry,
        researchBanned,
      }),
    document: () =>
      makeCreateDocTool({
        kind: 'document',
        sse,
        state,
        req,
        sourceRegistry,
        researchBanned,
      }),
    board: () => makeCreateBoardTool({ state, req, researchBanned }),
    pdf: () =>
      makeCreatePdfTool({
        sse,
        state,
        req,
        sourceRegistry,
        researchBanned,
      }),
    explainable: () =>
      makeCreateExplainableTool({
        sse,
        state,
        sourceRegistry,
        researchBanned,
      }),
  };
  return mount[kind]();
}
