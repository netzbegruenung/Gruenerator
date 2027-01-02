/**
 * Womit der Turn arbeitet: die Montage des Werkzeugkatalogs samt allem, was
 * sich daran anhängt — verbundene MCP-Dienste, verwaltete Connectoren,
 * selbstladende Rezepte, die Wiedergabe früherer Werkzeugschritte, die aus
 * früheren Turns übernommenen Quellen und der Wrapper, der Karten, Wächter und
 * Zeitgrenzen einzieht.
 *
 * Alles hier ist EINE Frage — „was steht diesem Turn zur Verfügung?" — und
 * jede Antwort darauf beeinflusst die nächste: die Rezept-Sichtbarkeit hängt am
 * Zustand, die Wiedergabe an den Katalognamen, die Karten-Titel an den
 * MCP-Labels. Getrennt aufgeschrieben stand die Reihenfolge nirgends.
 *
 * Die Lader werden injiziert (`CatalogDeps`), damit die Montage ohne DB, ohne
 * Netz und ohne echte MCP-Server prüfbar ist.
 */
import { skillRole } from '@gruenerator/shared/agents';
import { isAllowed } from '@gruenerator/shared/products';

import {
  agentNotebookDocIds,
  searchScopedDocuments,
} from '../../../../agents/langgraph/ChatGraph/nodes/agentNotebookScope.js';
import { contentTypesOf } from '../../../../agents/langgraph/ChatGraph/nodes/classifierFilters.js';
import { lastUserText } from '../../../../agents/langgraph/ChatGraph/nodes/classifierHeuristics.js';
import { executeMultiDocFanout } from '../../../../agents/langgraph/ChatGraph/nodes/searchNode.js';
import { CURRENT_PRODUCT } from '../../../../config/product.js';
import { namedProjectDocs } from '../../../../services/groups/projectCollabDocs.js';
import { McpServerRegistry } from '../../../../services/mcp/McpServerRegistry.js';
import { SITE_RECIPE_TOOL } from '../../../../services/skills/siteRecipes.js';
import { createLogger } from '../../../../utils/logger.js';
import { makeAskHumanTool } from '../../agents/askHumanTool.js';
import { preferredLvRecipeMention } from '../../agents/lvRecipePreference.js';
import { loadMcpCatalog as loadMcpCatalogReal, type McpCatalog } from '../../agents/mcpCatalog.js';
import { MCP_TOOL_SEARCH } from '../../agents/mcpToolSearch.js';
import { CRAWL_SNIPPET_CHARS, pageLabel, readNamedPages } from '../../agents/namedPages.js';
import {
  boundSystemNotebook,
  boundUserNotebook,
  chosenUserNotebook,
} from '../../agents/notebookSourceTools.js';
import { ARTIFACT_READ_CHARS } from '../../agents/personalDataTools.js';
import {
  buildRecipeCatalog as buildRecipeCatalogReal,
  catalogDescription,
  isUserRecipeRef,
  recommendedToolsFor,
  resolveRecipe as resolveRecipeReal,
  type RecipeCatalogEntry,
} from '../../agents/recipeCatalog.js';
import { makeRecipeTool } from '../../agents/recipeTools.js';
import { buildChatToolCatalog as buildChatToolCatalogReal } from '../../agents/toolCatalog.js';
import { readArtifactContent } from '../artifactReader.js';
import { isTabularAttachment } from '../attachmentProcessingService.js';
import { extractTextContent } from '../messageHelpers.js';
import { isPdfWithTableCsv, withoutTableRows } from '../pdfTableCsv.js';
import { sendChatWarning, type SSEWriter } from '../sseHelpers.js';
import {
  getRecentThreadSources,
  getRecentToolSteps,
  getThreadLastMcpServer,
  setThreadLastMcpServer,
  type ThreadToolHistory,
} from '../threadPersistenceService.js';
import { isWolkePhoto } from '../wolkePhoto.js';

import { carriedProjectRecipes, loopAgentDefaultRecipe } from './agentDefaultRecipe.js';
import { type AskHumanGate } from './askHumanGate.js';
import {
  ATTACHED_DOC_SNIPPET_CHARS,
  ATTACHED_DOCS_TOOL,
  attachedDocsQuery,
  resolveTurnMaterial,
  retrieveAttachedDocuments,
} from './attachedDocuments.js';
import { type ClientToolGate } from './clientToolGate.js';
import { withCurrentCardState } from './confirmCardReplay.js';
import { isLoopAskHumanEnabled, isMcpReplayEnabled, isToolScopeEnforced } from './flags.js';
import { createToolLoopGuards } from './loopGuards.js';
import { ACTION_DIGEST_TOOLS, buildToolObservationReplay } from './mcpReplay.js';
import { createRecipeRegistry, recipeKey, type RecipeRegistry } from './recipeRegistry.js';
import { type SourceRegistry } from './sourceRegistry.js';
import { type ToolApprovalGate } from './toolApprovalGate.js';
import { toolCallTimeoutMs } from './toolCallTimeouts.js';
import { orderToolRecord } from './toolOrder.js';
import { toolResultBudget } from './toolResultBudgets.js';
import {
  createToolScope,
  DEFERRABLE_GROUPS,
  METHOD_RECIPE_TOOL,
  type ToolScope,
} from './toolScope.js';
import { NEAR_DUPLICATE_EXEMPT_TOOLS, type PersistedStep, type ToolLabel } from './types.js';
import { wrapToolsForLoop, type ToolHooks } from './wrapTools.js';

import type {
  ChatGraphState,
  PriorLookup,
  SearchResult,
} from '../../../../agents/langgraph/ChatGraph/types.js';
import type { ToolActivity } from './toolActivity.js';
import type { ToolImages } from './toolImages.js';
import type { ModelMessage, ToolSet } from 'ai';
import type { Request } from 'express';

const log = createLogger('catalogAssembly');

/** Tools counted against the per-turn search budget (loopGuards). */
export const SEARCH_FAMILY_TOOLS: ReadonlySet<string> = new Set([
  'gruenerator_search',
  'web_search',
  'gruenerator_examples_search',
  'gruenerator_pressemitteilung_examples',
  'gruenerator_wahlpruefstein_examples',
  'scrape_url',
]);

/** How many persisted steps `buildToolReplay` looks at before filtering. */
const REPLAY_SCAN_STEPS = 50;

/**
 * Tools whose steps are NOT replayed at all, not even as a digest.
 *
 * `vertonen`: the audio file renders from the compute card's persisted metadata.
 * Replayed as a tool message it would tell the model a file exists this turn —
 * and the model would announce a download nobody just made.
 * `memory`: a replayed save would tell the model it already remembered — and the
 * person reading the replayed card would see a save that did not happen this turn.
 */
const NON_REPLAYABLE_ACTION_TOOLS: ReadonlySet<string> = new Set(['memory', 'vertonen']);

/**
 * Every side-effecting or generative tool: the digest set (`ACTION_DIGEST_TOOLS`,
 * replayed as a compact outcome line) plus the never-replayed ones. This is the
 * "did something" list that `isLookupTool` and `threadFetchedInformation` use to
 * tell "made" from "looked up" — an action step is not research, replayed or not.
 */
const ACTION_TOOLS: ReadonlySet<string> = new Set([
  ...ACTION_DIGEST_TOOLS,
  ...NON_REPLAYABLE_ACTION_TOOLS,
]);

/**
 * Tools that are EINMALIGES GERÜST: informational, but only for the turn that
 * produced the text. Replaying them is pure loss.
 *
 * The examples corpora hand the model six FULL press releases (`body` is the
 * reconstructed document, not a snippet) so it can imitate their register. That
 * job is done the moment the draft exists — a follow-up ("kürze das", "prüfe
 * kritisch") works on the DRAFT, and the templates behind it are no longer
 * needed. The artefact the follow-up does need is the assistant's own text,
 * which travels in the ordinary message history.
 *
 * Deliberately a second set rather than a widening of the action list above:
 * these tools have no side effect and no rehydration path, so the reason to
 * skip them is different and must not be read as "informational tools may be
 * dropped when they get big". Every other informational tool still replays.
 *
 * Measured 23.08.2026 on a four-turn press-release thread: the replay of
 * `gruenerator_pressemitteilung_examples` serialised to 78.044 characters and
 * hit the 500-char action cap — the model received the opening fragment of
 * example #1 as invalid JSON and never saw the other five. Neither the full
 * payload nor that fragment is worth carrying.
 */
const ONE_SHOT_SCAFFOLD_TOOLS: ReadonlySet<string> = new Set([
  'gruenerator_examples_search',
  'gruenerator_pressemitteilung_examples',
]);

/** The loaders the assembly reaches out through. Injected so the mounting order
 *  is testable without a database, a network or a real MCP server. */
export interface CatalogDeps {
  buildChatToolCatalog: typeof buildChatToolCatalogReal;
  loadMcpCatalog: typeof loadMcpCatalogReal;
  buildRecipeCatalog: typeof buildRecipeCatalogReal;
  resolveRecipe: typeof resolveRecipeReal;
  /** True when the sticky server id is another person's row. */
  isForeignMcpServer: (userId: string, ref: string) => Promise<boolean>;
}

const defaultDeps: CatalogDeps = {
  buildChatToolCatalog: buildChatToolCatalogReal,
  loadMcpCatalog: loadMcpCatalogReal,
  buildRecipeCatalog: buildRecipeCatalogReal,
  resolveRecipe: resolveRecipeReal,
  isForeignMcpServer: (userId, ref) => McpServerRegistry.isForeignServer(userId, ref),
};

export interface AssembledCatalog {
  /** The unwrapped catalog. Kept because the guarantees invoke tools directly. */
  tools: ToolSet;
  /** The connector the turn is scoped to (the person's own server or a managed
   *  one), or null when none was mounted. The caller owns closing it. */
  mcpCatalog: McpCatalog | null;
  /** The connector the PREVIOUS turn used whose sticky scope this turn had to
   *  drop (server removed, disabled or switched off) — null otherwise. The
   *  history still shows its tool-backed answers; without a note the model
   *  continues that pattern with no tool and invents the data (#5602). */
  staleConnectorName: string | null;
  recipeCatalog: RecipeCatalogEntry[];
  recipeRegistry: RecipeRegistry;
  /** Tool-card labels of the mounted connector. */
  toolLabels: Map<string, ToolLabel>;
  /** How long the (un-budgeted) MCP mount took, so a slow connector shows up in
   *  the end-of-turn line instead of looking like an unexplained hang. */
  mcpMountMs: number;
  /**
   * Welche der montierten Werkzeuge je Schritt MITGESCHICKT werden. Der Katalog
   * oben bleibt vollständig — siehe toolScope.ts, warum das zwei Dinge sind.
   */
  toolScope: ToolScope;
}

export async function assembleToolCatalog(
  params: {
    state: ChatGraphState;
    sourceRegistry: SourceRegistry;
    sse: SSEWriter;
    req?: Request;
    /** Ends a connector's open question together with the turn. */
    turnSignal?: AbortSignal;
    /** Headless-Läufe (#3221): keinen Konnektor montieren, auch nicht den
     *  des Scopes. */
    disableMcp?: boolean;
    /** Suchfamilie auf die Picker-Auswahl eines gebundenen Agenten beschränken
     *  (siehe `buildChatToolCatalog.searchToolKeys`). */
    searchToolKeys?: readonly string[];
    threadId: string | null;
    /** Frühere Werkzeugschritte des Threads: eine Gruppe, die dort schon
     *  gebraucht wurde, bleibt offen (siehe `createToolScope`). */
    toolHistory?: ThreadToolHistory | null;
    /** Die Schritte eines pausierten Zuges, den dieser fortsetzt (Rückfrage,
     *  Freigabe): seine geladenen Rezepte gelten weiter. */
    resumedSteps?: readonly PersistedStep[];
  },
  deps: CatalogDeps = defaultDeps
): Promise<AssembledCatalog> {
  const {
    state,
    sourceRegistry,
    sse,
    req,
    turnSignal,
    disableMcp,
    searchToolKeys,
    threadId,
    toolHistory,
    resumedSteps,
  } = params;
  const agentConfig = state.agentConfig;

  // Vor dem Werkzeugkatalog angelegt, obwohl `rezept_laden` erst weiter unten
  // hängt: die PM-Beispielsuche liest die Ebene des geladenen Rezepts, um
  // ihren Landesverbands-Ausschnitt zuzuschneiden, und muss die Registry daher
  // schon beim Bauen des Katalogs kennen. Der Zugriff selbst passiert erst zur
  // Aufrufzeit — bis dahin ist die Registry gefüllt.
  const recipeRegistry = createRecipeRegistry();

  const { tools } = deps.buildChatToolCatalog({
    agentConfig,
    sourceRegistry,
    recipeRegistry,
    loop: { sse, state, ...(req && { req }), threadId },
    ...(searchToolKeys?.length ? { searchToolKeys } : {}),
  });

  // A connector mounts only when the turn is SCOPED to one: an @mention, its
  // name in the text (classifier prose routing) or — for a follow-up — this
  // thread's sticky server. One rule for the person's own servers and the
  // managed ones (Bahn, Wetter, tagesschau, …); nothing fans out. The intent
  // does not decide: an @mention is stripped from the message on send, so a
  // demoted `agentic` follow-up ("denk dir was aus") carries no textual trace
  // of the server — chat_threads.last_mcp_server_id is the only carrier.
  // Other intents never mount one: a web or notebook turn is not a connector
  // task, even in a thread that used one before.
  //
  // The `mcp` intent is retired (#4043): a connector turn arrives as `agentic`
  // + mcpServerScope. `mcp` is still READ here because a tool-approval pause
  // persists the classified state (toolApprovalStateStore) and a turn paused
  // before the deploy resumes with it. Its unscoped form used to get a "which
  // service?" note; it now runs as any other `agentic` turn.
  const userId = agentConfig.userId;
  const mcpMountStart = Date.now();
  let mcpCatalog: McpCatalog | null = null;
  let staleConnectorName: string | null = null;
  if (!disableMcp && userId && (state.intent === 'mcp' || state.intent === 'agentic')) {
    const explicitScope = state.mcpServerScope ?? null;
    // The chat with a friend has one fixed connector from its settings; only a
    // mention comes before it. The sticky server does not: a friend has ONE
    // permanent thread, so a single mention would otherwise replace the setting
    // for good. It is the person's own by construction (`ownsConnector` on save).
    const friendConnector = !explicitScope ? (state.friendContext?.connectorId ?? null) : null;
    let scope =
      explicitScope ??
      friendConnector ??
      (threadId ? await getThreadLastMcpServer(threadId, userId) : null);
    // The sticky slot is per person (#5675), so it normally holds the sender's
    // own server. A slot written before that — one per thread, by whoever used
    // a connector last — may still name another member's: it is neither
    // mounted nor reported as "gone" on this sender's turn.
    if (!explicitScope && !friendConnector && scope) {
      try {
        if (await deps.isForeignMcpServer(userId, scope)) {
          log.info('[StickyRefs] skipped foreign ref', { kind: 'mcp' });
          scope = null;
        }
      } catch (err) {
        // An unverifiable owner is not a verified one: skip the sticky server.
        log.warn(`[catalogAssembly] sticky MCP owner check failed; skipping: ${err}`);
        scope = null;
      }
    }
    if (scope) {
      // One loader for every connector — a known one (Bahn, Wetter, …) is a
      // row like any other, and a legacy `system-<key>` scope resolves to it.
      mcpCatalog = await deps.loadMcpCatalog({
        userId,
        scope,
        threadId,
        sse,
        sourceRegistry,
        ...(turnSignal && { turnSignal }),
      });
      // A STALE sticky scope (server since deleted) must NOT fake the
      // "mentioned service is disconnected" notice — that honesty signal is
      // only for an EXPLICIT mention; a thread that used a connector long ago
      // would otherwise announce a disconnect on an unrelated question. Only
      // when the turn right before this one used it does the prompt learn it
      // is gone (`staleConnectorName`).
      // The friend's fixed connector mounts on every turn, so an outage counts
      // the same: nobody mentioned it.
      if (
        !explicitScope &&
        (mcpCatalog.scopedServerMissing || (friendConnector && mcpCatalog.scopedServerUnreachable))
      ) {
        await mcpCatalog.close();
        mcpCatalog = null;
        staleConnectorName = lastTurnConnectorName(toolHistory);
      }
    }
    if (mcpCatalog) {
      const grants = mcpCatalog.toolGrants ?? [];
      // Remember the server actually used, so the next unscoped turn re-scopes.
      // A server waiting on a grant counts too: the card promises its tools
      // "ab der nächsten Nachricht", and a fully withheld server mounts no
      // labels this turn.
      // The friend's fixed connector is a setting, not a use: made sticky, it
      // would outlive a change of that setting.
      if (
        threadId &&
        scope &&
        !friendConnector &&
        (mcpCatalog.labels.size > 0 || grants.length > 0)
      ) {
        // Fire-and-forget must not reject: an unhandled rejection here ends the
        // API process, not just this turn.
        // The resolved row id, not the scope: a pinned connector still sends
        // the legacy alias, and the thread should not keep carrying it.
        const sticky = mcpCatalog.resolvedServerId ?? scope;
        void setThreadLastMcpServer(threadId, userId, sticky).catch((err: unknown) => {
          log.warn(`[catalogAssembly] could not persist sticky MCP scope: ${err}`);
        });
      }
      // A server whose tool definitions drifted since approval had its tools
      // withheld. Say so — otherwise it just looks broken or idle, and the
      // user never learns there is something to re-check. Current clients
      // render the grant card and drop this warning; it stays for binaries
      // that predate the card.
      for (const explanation of mcpCatalog.driftedServers ?? []) {
        sendChatWarning(sse, 'mcp_tools_drifted', explanation);
      }
      for (const grant of grants) sse.send('mcp_tool_grant', grant);
      Object.assign(tools, mcpCatalog.tools);
    }
  }
  const mcpMountMs = Date.now() - mcpMountStart;

  // Das Standard-Rezept des Agenten kommt vorab in die Registry (unten,
  // `loopAgentDefaultRecipe`). Wählt das Modell über `rezept_laden` ein anderes
  // Rezept, ersetzt es das vorgeladene (`preloaded`), statt sich danebenzulegen.
  const isMounted = (tool: string): boolean => tool in tools;
  // A site recipe without its tool is a promise without means (`SITE_RECIPE_TOOL`).
  const lacksSiteTool = (mention: string): boolean => {
    const needed = SITE_RECIPE_TOOL[mention];
    return needed !== undefined && !isMounted(needed);
  };

  // Das ausdrücklich gewählte Rezept (@-Erwähnung, gepinnte Zeile) trägt die
  // Registry wie jedes andere — EIN Injektionsweg, nicht mehr nebenher im
  // Systemprompt (`respondNode`, Loop-Pfad). Vor dem Katalog, damit dieser es
  // auslässt und die Kappe seinen Platz kennt. Gilt auch im Rollen-Chat: eine
  // Bestellung überstimmt keine Persona (`resolveEffectiveRecipeMention`).
  let pinnedKey: string | null = null;
  // What the recipes the person chose work with: visible from the start, or a
  // chosen recipe names tools that wait behind a loader (`keepVisible` below).
  const chosenRecipeTools: string[] = [];
  if (state.activeSkillMention || state.activeRecipeId) {
    const resolved = await deps.resolveRecipe({
      mention: state.activeSkillMention ?? null,
      recipeId: state.activeRecipeId ?? null,
      userId: userId ?? null,
      visualBlocks: state.visualBlocks ?? [],
    });
    if (resolved && !lacksSiteTool(resolved.mention)) {
      const mention = resolved.mention;
      const pinned = { mention, id: resolved.id };
      const recommendedTools = recommendedToolsFor(mention, isMounted);
      chosenRecipeTools.push(...recommendedTools);
      recipeRegistry.register({
        ...pinned,
        title: catalogDescription(resolved.title, 120),
        body: resolved.body,
        source: resolved.source,
        recommendedTools,
        rolle: skillRole(mention),
        pinned: true,
      });
      pinnedKey = recipeKey(pinned);
      log.info(`[Rezept] gepinnt=${mention} quelle=${resolved.source}`);
    } else {
      log.warn(
        `[Rezept] gewähltes Rezept nicht verfügbar: ${state.activeSkillMention ?? state.activeRecipeId}`
      );
    }
  }

  // Das Standard-Rezept des Agenten trägt im Loop allein die Registry;
  // `respondNode` lässt es aus dem Systemprompt weg. Wann es gilt, entscheidet
  // für beide `loopAgentDefaultRecipe`.
  const agentDefault = loopAgentDefaultRecipe(state);
  if (agentDefault) {
    const resolved = await deps.resolveRecipe({
      mention: agentDefault.mention,
      recipeId: agentDefault.recipeId,
      userId: userId ?? null,
      visualBlocks: state.visualBlocks ?? [],
    });
    if (resolved) {
      recipeRegistry.register({
        id: resolved.id,
        mention: resolved.mention,
        title: resolved.title,
        body: resolved.body,
        source: resolved.source,
        recommendedTools: recommendedToolsFor(resolved.mention, isMounted),
        preloaded: true,
      });
      log.info(`[Rezept] vorab geladen=${resolved.mention} (Agent-Default)`);
    } else {
      log.warn(
        `[Rezept] Agent-Default nicht verfügbar: ${agentDefault.mention ?? agentDefault.recipeId}`
      );
    }
  }

  // Folgeauftrag im Projekt: das Projekt-Rezept des vorigen Turns vorab, wie
  // ein Agent-Default (`preloaded`) — wählt das Modell eine andere Textsorte,
  // weicht es. Ein Agent-Default geht vor.
  if (!agentDefault) {
    for (const ref of carriedProjectRecipes(state, toolHistory?.lastTurnRecipes() ?? [])) {
      const byId = isUserRecipeRef(ref);
      const resolved = await deps.resolveRecipe({
        mention: byId ? null : ref,
        recipeId: byId ? ref : null,
        userId: userId ?? null,
        visualBlocks: state.visualBlocks ?? [],
      });
      if (!resolved || (byId ? resolved.id !== ref : resolved.mention !== ref)) continue;
      recipeRegistry.register({
        id: resolved.id,
        mention: resolved.mention,
        title: catalogDescription(resolved.title, 120),
        body: resolved.body,
        source: resolved.source,
        recommendedTools: recommendedToolsFor(resolved.mention, isMounted),
        preloaded: true,
      });
      log.info(`[Rezept] vorab geladen=${resolved.mention} (Projekt, voriger Turn)`);
    }
  }

  // Methoden-Rezepte des Turns (`@bundestag` → Bundestag-Recherche, oder
  // ausdrücklich gewählt): vorab in die Registry, als `methode`. Sie belegen den
  // Textsorten-Platz nicht — `rezept_laden` unten bleibt deshalb montiert, und
  // eine gewählte Textsorte steht weiter im Systemprompt (`buildSystemMessage`).
  // Der Single-Pass-Pfad lädt dieselbe Liste im Prompt; hier nicht doppelt,
  // weil der Loop-Prompt mit `loop: true` gebaut wird und die Methoden dort
  // auslässt.
  for (const mention of state.methodSkillMentions ?? []) {
    const resolved = await deps.resolveRecipe({
      mention,
      userId: userId ?? null,
      visualBlocks: state.visualBlocks ?? [],
    });
    if (!resolved || lacksSiteTool(mention)) {
      log.warn(`[Rezept] Methode nicht verfügbar: ${mention}`);
      continue;
    }
    const recommendedTools = recommendedToolsFor(mention, isMounted);
    chosenRecipeTools.push(...recommendedTools);
    const outcome = recipeRegistry.register({
      id: resolved.id,
      mention,
      title: resolved.title,
      body: resolved.body,
      source: resolved.source,
      recommendedTools,
      preloaded: true,
      rolle: 'methode',
    });
    log.info(`[Rezept] Methode vorab geladen=${mention} (${outcome})`);
  }

  // Eine Fortsetzung (Rückfrage, Freigabe) ist ein frischer Zug mit leerer
  // Registry; das `rezept_laden` des pausierten Zuges kommt nur als
  // Schritt-Auszug zurück, ohne Rumpf. Ohne Neuladen schrieb die Fortsetzung
  // ohne die Vorgaben — live 08.11.2026 nach „Lücke lassen" ein „Wir prüfen
  // derzeit …" statt des Platzhalters, den das Rezept verlangt (#5479).
  // Registriert wie `rezept_laden` selbst: als Wahl des Modells (nicht
  // `preloaded`), damit eine gewählte Textsorte den Agent-Default wieder
  // verdrängt, und mit ihrer Rolle, damit eine Methode keine Textsorte wird.
  for (const step of resumedSteps ?? []) {
    if (
      (step.toolName !== 'rezept_laden' && step.toolName !== METHOD_RECIPE_TOOL) ||
      step.result['geladen'] !== true
    )
      continue;
    // `rezept` ist der KATALOG-Schlüssel (bei einem gespeicherten fremden Rezept
    // `presse-1a2b3c`), nicht die Mention; die echte Mention und die Zeilen-id
    // stehen daneben. Ältere Ergebnisse tragen nur `rezept`.
    const shownKey = step.result['rezept'];
    if (typeof shownKey !== 'string') continue;
    const mentionField = step.result['mention'];
    const mention = typeof mentionField === 'string' ? mentionField : shownKey;
    const idField = step.result['rezeptId'];
    const recipeId = typeof idField === 'string' ? idField : null;
    if (recipeRegistry.has(recipeKey({ id: recipeId, mention }))) continue;
    const resolved = await deps.resolveRecipe({
      mention,
      recipeId,
      userId: userId ?? null,
      visualBlocks: state.visualBlocks ?? [],
    });
    // Eine nicht mehr sichtbare Zeile fällt in `resolveRecipeBody` auf die Mention
    // zurück — hier gilt genau diese Zeile oder nichts.
    if (!resolved || (recipeId && resolved.id !== recipeId)) continue;
    recipeRegistry.register({
      id: resolved.id,
      mention,
      title: catalogDescription(resolved.title, 120),
      body: resolved.body,
      source: resolved.source,
      recommendedTools: recommendedToolsFor(mention, isMounted),
      rolle: skillRole(mention),
    });
    log.info(`[Rezept] aus dem pausierten Zug wieder geladen=${mention}`);
  }

  // Self-loading recipes. Mounted async like the MCP catalogs (the user's
  // learned text forms need a DB read). Eine ausdrückliche Wahl sperrt das
  // Werkzeug nicht mehr: sie liegt gepinnt in der Registry, das Modell darf bis
  // zur Kappe weitere Rezepte dazuladen (Textsorte plus Methode, zweite
  // Textsorte), und der Katalog lässt das gewählte aus. Nur ein Thread-Prompt
  // sperrt:
  //   - `customSystemPrompt`: a thread-level prompt replaces the whole
  //     persona; self-loading a recipe into it would fight the user. A
  //     CATALOGUE role's baustein is the exception (`roleBausteinActive`):
  //     that persona is server-authored, and a "Presse & Social-Media" role
  //     wants the presse recipe rather than being locked out of all of them.
  let recipeCatalog: RecipeCatalogEntry[] = [];
  if (
    (!state.customSystemPrompt || state.roleBausteinActive) &&
    state.enabledTools?.['rezept_laden'] !== false
  ) {
    recipeCatalog = await deps.buildRecipeCatalog({
      userLocale: state.userLocale,
      userId: userId ?? null,
      roles: state.userRoles,
      visualBlocks: state.visualBlocks ?? [],
      projectRecipeRefs: state.projectRecipeIds ?? [],
      projectRecipesExclusive: state.projectRecipesExclusive ?? false,
    });
    recipeCatalog = recipeCatalog
      .filter((entry) => pinnedKey === null || recipeKey(entry) !== pinnedKey)
      // Das Rezept wirbt für jede Terminfindung; mit eigenen Terminumfragen gehört die
      // nicht mehr zu nuudel. Wer `@nuudel` wählt, bekommt es weiter (gepinnt).
      .filter((entry) => !(state.schedulePollsEntitled && entry.mention === 'nuudel'))
      .filter((entry) => !lacksSiteTool(entry.mention))
      .flatMap((entry) => {
        if (!entry.recommendedTools) return [entry];
        const recommendedTools = entry.recommendedTools.filter(isMounted);
        // Ein Methoden-Rezept, das nur über seine Werkzeuge wirkt (Antragsgrün-
        // Seite, nuudel-Umfrage), ist ohne eines davon ein Versprechen ohne
        // Mittel: das Modell lud `antragsgruen-seite` und meldete „Seite
        // angelegt", ohne dass `antragsgruen_seite_anlegen` montiert war (#5804).
        if (recommendedTools.length === 0 && skillRole(entry.mention) === 'methode') return [];
        return [{ ...entry, recommendedTools }];
      });
    const projectRecipeRefs = new Set(state.projectRecipeIds ?? []);
    if (recipeCatalog.length > 0) {
      tools.rezept_laden = makeRecipeTool({
        isMounted,
        catalog: recipeCatalog,
        registry: recipeRegistry,
        userId: userId ?? null,
        visualBlocks: state.visualBlocks ?? [],
        // Wählt das Modell die generische Zeile (`presse`, `instagram`),
        // obwohl der Agent ein LV-PR-Agent ist oder die Person gerade als
        // Landesgeschäftsstelle schreibt (aktive Rolle), lädt das Tool deterministisch dessen
        // Variante — die kleinen Loop-Modelle greifen sonst zuverlässig zur
        // generischen Vorlage, obwohl die LV-Zeile im Katalog steht.
        // Im Projekt nie weg von einem Projekt-Rezept, und mit „Nur Projekt-
        // Rezepte" nur hin zu einem (`prioritizeProjectRecipes`).
        preferLv: (mention) => {
          if (projectRecipeRefs.has(mention)) return null;
          const variant = preferredLvRecipeMention({
            mention,
            agentIdentifier: agentConfig.identifier ?? null,
            activeRole: state.activeRole ?? null,
            projectLandesverband: state.projectLandesverband ?? null,
            userLocale: state.userLocale ?? null,
          });
          return variant && state.projectRecipesExclusive && !projectRecipeRefs.has(variant)
            ? null
            : variant;
        },
      });
    }
  }

  // `ask_human`: die Rückfrage aus dem Loop (#3220). Nur mit Thread — eine
  // Klärung, die der Client nicht fortsetzen kann, ist schlechter als keine
  // (dasselbe Gate wie `clarificationStage`). Der Aufruf wird in `wrapTools`
  // abgefangen, nie ausgeführt.
  if (threadId != null && isLoopAskHumanEnabled()) {
    tools.ask_human = makeAskHumanTool();
  }

  // Nach allem Montieren: was das Produkt nicht führt, gibt es in diesem Turn
  // nicht. Ausgenommen sind die Werkzeuge des Konnektors, den die Person selbst
  // verbunden und angesprochen hat, und die Lader unten.
  if (CURRENT_PRODUCT.chatTools !== null) {
    for (const name of Object.keys(tools)) {
      if (mcpCatalog && Object.hasOwn(mcpCatalog.tools, name)) continue;
      if (!isAllowed(CURRENT_PRODUCT.chatTools, name)) delete tools[name];
    }
  }

  // NACH allem Montieren: der Umfang schneidet gegen die
  // Namen, die dieser Turn wirklich hat. Die Lader werden anschliessend als
  // ganz normale Werkzeuge montiert — wie `rezept_laden`, damit sie Karten,
  // Wächter und Zeitgrenzen aus `wrapToolsForLoop` genauso bekommen. Im
  // Schattenbetrieb gibt es keine Lader.
  const toolScope = createToolScope({
    toolNames: Object.keys(tools),
    userText: state.lastUserTextNoMentions ?? lastUserText(state),
    pinnedTool: state.mentionPinnedTool ?? null,
    priorToolNames: priorToolNames(toolHistory),
    previousUserText: previousUserText(state.messages ?? []),
    // Ein Agent mit eigenem Notebook liest es mit `notebook_quellen` — der
    // Prompt sagt ihm das (`buildToolUsageBlock`), also darf das Werkzeug nicht
    // hinter „meine Inhalte" warten. Dasselbe gilt für das im Chat gewählte
    // eigene Notebook: ein bloßes Thema trifft den Hinweis der Gruppe nicht (#7151).
    keepVisible: [
      ...chosenRecipeTools,
      ...((chosenUserNotebook(state) ?? boundSystemNotebook(state) ?? boundUserNotebook(state)) !=
      null
        ? ['notebook_quellen']
        : []),
      // Im Projekt-Chat nennt der Prompt die Docs des Projekts und verweist auf
      // `read_artifact`; `groups` sucht gezielt im Projekt und legt Texte an.
      // Beide dürfen nicht hinter „meine Inhalte" warten — „Fasse das Protokoll
      // zusammen" trifft dessen Hinweis nicht.
      ...(state.project ? ['read_artifact', 'groups'] : []),
      // Führt das Projekt ein Aufgaben-Board, nennt der Prompt dessen Karten und
      // verweist für Änderungen auf `boards_tasks` — „Setz die Plakate auf
      // erledigt" trifft den Hinweis von „meine Inhalte" nicht.
      ...(state.projectTaskBoard?.board ? ['boards_tasks'] : []),
      // Der Chat mit einem Friend soll aus den Inhalten der Person schöpfen; sein
      // Prompt nennt ihre Karten. „Was könnte ich posten?" trifft den Hinweis von
      // „meine Inhalte" nicht.
      ...(state.friendContext ? ['boards_tasks', 'groups', 'find_content', 'read_artifact'] : []),
      // In der KI-Seitenleiste des Sites-Editors ist jeder Turn eine Website-Bitte:
      // die Website-Werkzeuge warten dort nicht hinter dem Lader.
      ...(state.siteScope
        ? [
            'sites_lesen',
            'site_bearbeiten',
            'site_neu_aufbauen',
            'site_veroeffentlichen',
            'blog_lesen',
            'blog_artikel_schreiben',
            'blog_artikel_veroeffentlichen',
            'blog_artikel_loeschen',
            'chatbot_lesen',
            'chatbot_einrichten',
            'chatbot_entfernen',
          ]
        : []),
    ],
    enforce: isToolScopeEnforced(),
  });
  Object.assign(tools, toolScope.loaderTools());

  // Stable provider-prefix order: see toolOrder.ts. Last, so every mounting
  // step above (conditional, MCP, loaders) is already in the record.
  const orderedTools = orderToolRecord(tools, new Set(Object.keys(mcpCatalog?.tools ?? {})));

  const toolLabels = new Map(mcpCatalog?.labels ?? []);

  return {
    tools: orderedTools,
    mcpCatalog,
    staleConnectorName,
    recipeCatalog,
    recipeRegistry,
    toolLabels,
    mcpMountMs,
    toolScope,
  };
}

/** Der Dienst, den der Zug direkt davor benutzt hat — nie werfen. */
function lastTurnConnectorName(toolHistory: ThreadToolHistory | null | undefined): string | null {
  try {
    return toolHistory?.lastTurnToolSteps().find((s) => s.serverName)?.serverName ?? null;
  } catch {
    return null;
  }
}

/** Die Nachricht der Person im Turn vor dem aktuellen (für `createToolScope`). */
function previousUserText(messages: readonly ModelMessage[]): string | null {
  let seen = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role !== 'user') continue;
    if (++seen === 2) return extractTextContent(messages[i].content);
  }
  return null;
}

/** Die vorhandene Projektion lesen, nie werfen. */
export function priorToolNames(toolHistory: ThreadToolHistory | null | undefined): string[] {
  if (!toolHistory) return [];
  try {
    // Ohne Verbindungs-Schritte: ihr Anschluss hat einen eigenen Weg (`tier2.7_mcp_followup`),
    // und MCP-Namen liegen in keiner zurückstellbaren Gruppe — `createToolScope` bleibt unberührt.
    return toolHistory
      .toolSteps()
      .filter((s) => !s.serverName)
      .map((s) => s.toolName);
  } catch {
    return [];
  }
}

/** The per-turn tool guards. Here rather than at the call site because the
 *  search family they budget is defined here too. */
export function createLoopGuards(
  sourceRegistry: SourceRegistry
): ReturnType<typeof createToolLoopGuards> {
  return createToolLoopGuards({
    searchToolNames: SEARCH_FAMILY_TOOLS,
    // freshSize, NOT size: every guard here budgets THIS turn's research. Once
    // carried sources became citable they joined `size`, and a follow-up in a
    // thread with prior research would have been told it had "already found
    // enough" before running a single search.
    getSourceCount: () => sourceRegistry.freshSize,
  });
}

/**
 * Structured cross-turn replay: feed the model this thread's prior tool
 * interactions as real tool-call/result messages so a follow-up ("und morgen?",
 * "mach das nochmal", "trag das jetzt ein") remembers what was gathered. Covers
 * ALL informational tools (search, bundestag, umfragen, summarize,
 * personal-data, MCP, system sources) — skipped are side-effecting/generative
 * actions (NON_REPLAYABLE_ACTION_TOOLS; the rest of the actions replay as
 * digests) and one-shot scaffolding (ONE_SHOT_SCAFFOLD_TOOLS). Validity-gated inside
 * buildToolObservationReplay to tools mounted THIS turn. MCP steps stay behind
 * their rollout flag; search/domain replay is always on.
 *
 * Defensive: any loader/build error just skips replay — never breaks a turn.
 */
export async function buildToolReplay(params: {
  threadId: string;
  tools: ToolSet;
  toolHistory?: ThreadToolHistory | null;
  onError: (message: string) => void;
}): Promise<ModelMessage[]> {
  try {
    const catalogNames = new Set(Object.keys(params.tools));
    // Scan wide, filter, THEN let buildToolObservationReplay keep the newest six:
    // cutting to six first let non-replayable steps (memory, actions) eat the window.
    const recent = params.toolHistory
      ? params.toolHistory.toolSteps(REPLAY_SCAN_STEPS)
      : await getRecentToolSteps(params.threadId, REPLAY_SCAN_STEPS);
    const replayable = recent.filter(
      (s: PersistedStep) =>
        !NON_REPLAYABLE_ACTION_TOOLS.has(s.toolName) &&
        !ONE_SHOT_SCAFFOLD_TOOLS.has(s.toolName) &&
        (s.serverName ? isMcpReplayEnabled() : true)
    );
    return buildToolObservationReplay(
      await withCurrentCardState(replayable, params.threadId),
      catalogNames
    );
  } catch (err) {
    params.onError(`[Agentic] tool replay skipped: ${err instanceof Error ? err.message : err}`);
    return [];
  }
}

/**
 * Aufrufe, die nichts nachschlagen: das Rezept, die Rückfrage und die Lader
 * des `toolScope` (`meine_inhalte_laden` u. a.) — die öffnen nur eine Gruppe.
 * Ein gelungener Lader neben zwei gescheiterten `notebooks` hätte den Turn
 * sonst als gelungen verbucht (#3884).
 */
const NOT_A_LOOKUP: ReadonlySet<string> = new Set([
  'rezept_laden',
  METHOD_RECIPE_TOOL,
  'ask_human',
  ...DEFERRABLE_GROUPS.map((g) => g.loaderTool),
  MCP_TOOL_SEARCH,
]);

/**
 * Schlägt dieses Werkzeug etwas NACH? Die eine Stelle, an der die drei Listen
 * oben zusammenkommen — `priorTurnRetrievalFailed` stellt dieselbe Frage.
 * Verbindungs-Werkzeuge (`serverName`) entscheidet der Aufrufer, weil der
 * Name allein sie nicht verrät.
 */
export function isLookupTool(toolName: string): boolean {
  return (
    !ACTION_TOOLS.has(toolName) &&
    !ONE_SHOT_SCAFFOLD_TOOLS.has(toolName) &&
    !NOT_A_LOOKUP.has(toolName)
  );
}

/**
 * Hat der vorige Turn etwas nachzuschlagen versucht, und ist JEDER dieser
 * Aufrufe gescheitert? Dann hat er nichts zum Mitführen, und eine kurze
 * Anschlussfrage („finde es", „stimmt nicht") ist ein neuer Versuch, keine
 * Frage an die vorige Antwort (#3778: zweimal `notebooks` → „kein Zugriff",
 * danach zwei Turns ohne Werkzeug). Ein einziger gelungener Abruf reicht für
 * `false` — dann trägt der Quellen-Carry.
 *
 * Gezählt werden nur eigene Nachschlage-Werkzeuge. Aktionen, Gerüst, Rezept
 * und Rückfrage nicht: ein gelungenes `rezept_laden` neben zwei gescheiterten
 * `notebooks` hätte den Turn sonst als gelungen verbucht. Verbindungs-
 * Werkzeuge (`serverName`) auch nicht — ihr Anschluss hat einen eigenen Weg
 * (`tier2.7_mcp_followup`, auf den Server begrenzt), den dieser nicht
 * überholen darf.
 */
export function priorTurnRetrievalFailed(steps: PersistedStep[]): boolean {
  const lookups = steps.filter((s) => !s.serverName && isLookupTool(s.toolName));
  return lookups.length > 0 && lookups.every((s) => s.ok === false);
}

/**
 * Die Nachschlage-Schritte früherer Turns für den Schreiber (`threadLookups`) —
 * dieselbe Auswahl wie oben, also ohne Verbindungs-Werkzeuge: deren Ergebnisse
 * spielt `mcpReplay` ein.
 */
export function priorLookups(steps: PersistedStep[]): PriorLookup[] {
  return steps
    .filter((s) => !s.serverName && isLookupTool(s.toolName))
    .map((s) => {
      const query = s.args.query ?? s.args.url;
      const count =
        s.result.resultCount ?? (Array.isArray(s.result.results) ? s.result.results.length : null);
      return {
        toolName: s.toolName,
        query: typeof query === 'string' && query.trim() ? query.trim() : null,
        resultCount: typeof count === 'number' ? count : null,
        failed: s.ok === false,
      };
    });
}

/**
 * Was von einem Treffer bleibt, wenn `tabelle_auswerten` die Tabellen rechnet:
 * eine Tabellendatei fällt ganz weg, ein PDF mit abgeleiteter CSV (#6174) nur
 * mit seinen Tabellenzeilen. Sein Fließtext bleibt Quelle — vorher fiel das
 * ganze PDF weg, und das Modell sah von einem angehängten Dokument nichts.
 */
function withoutComputedTables(
  results: readonly SearchResult[],
  attachmentNames: readonly string[]
): SearchResult[] {
  return results.flatMap((r) => {
    if (isTabularAttachment(r.title, '')) return [];
    if (!isPdfWithTableCsv(r.title, attachmentNames)) return [r];
    const content = withoutTableRows(r.content);
    return content ? [{ ...r, content }] : [];
  });
}

/** Die Anhangsnamen dieses Turns und des Threads, für `withoutComputedTables`. */
export function attachmentNamesOf(state: ChatGraphState): string[] {
  return [
    ...(state.turnTabularTexts ?? []).map((t) => t.name),
    ...(state.threadAttachments ?? []).map((a) => a.name),
  ];
}

/**
 * Cross-turn source rehydration: seed the registry with the sources gathered in
 * the last research turn so a follow-up grounds against research that ran turns
 * ago — "trag die recherchierten Zahlen ein" (edit surfaces) and "erstelle ein
 * PDF mit den Originalquellen aus der Recherche" (generation).
 *
 * Complements the structured tool replay (buildToolObservationReplay), which
 * strips the [N] markers and only replays steps whose tool is mounted THIS
 * turn. This reads the persisted SearchResult[] directly, so the research
 * survives even when the search tool isn't in the current catalog.
 *
 * Seeded BEFORE the loop, so carried sources take the low citation numbers and
 * this turn's own results continue from there. They are citable — the
 * single-pass path (carryThreadSourcesIfNeeded) always cited them, and the
 * split made the same follow-up sourced or unsourced depending on nothing but
 * whether the turn routed through the loop.
 *
 * Weit offen, aber nicht mehr ungetort. Der Grundsatz bleibt: ein Thread, der
 * gerade etwas nachgeschlagen hat, soll es ein paar Nachrichten später noch
 * wissen — die Recherche mit dem Turn wegzuwerfen ist das, was einen
 * Folgeauftrag vergesslich macht. Bounded by getRecentThreadSources itself:
 * only the most recent assistant messages carrying sources, capped at 10,
 * snippets already trimmed.
 *
 * Die eine Ausnahme ist gemessen: über den 196-Turn-Korpus bekamen genau zwei
 * Turns hier fremde Recherche unter einen KÜRZUNGSAUFTRAG gelegt, weil der
 * Einzelpfad `needsThreadGrounding` fragte und der Loop niemanden. Ein
 * Kürzungsauftrag ist in dem Text gegründet, an dem er arbeitet — deshalb
 * entscheidet der Aufrufer über `rewritesSuppliedText`, ob er überhaupt fragt.
 */
export async function rehydrateCarriedSources(params: {
  threadId: string;
  sourceRegistry: SourceRegistry;
  toolHistory?: ThreadToolHistory | null;
  /** Wie bei `seedAttachedDocuments`: eine gerechnete Tabelle wird nicht zitiert. */
  skipTables?: boolean;
  /** Anhangsnamen des Threads — erkennt ein PDF, dessen Tabelle als CSV vorliegt. */
  attachmentNames?: readonly string[];
  onInfo: (message: string) => void;
  onError: (message: string) => void;
}): Promise<void> {
  try {
    const prior = params.toolHistory
      ? params.toolHistory.sources()
      : await getRecentThreadSources(params.threadId);
    const carried = params.skipTables
      ? withoutComputedTables(prior, params.attachmentNames ?? [])
      : prior;
    if (carried.length > 0) {
      params.sourceRegistry.seedCarried(carried);
      params.onInfo(`[Agentic] rehydrated ${carried.length} prior source(s) for grounding`);
    }
  } catch (err) {
    params.onError(
      `[Agentic] source rehydration skipped: ${err instanceof Error ? err.message : err}`
    );
  }
}

/**
 * Up-front-Seed: die angehängten Dokumente EINMAL abrufen, bevor der Planer
 * seinen ersten Zug macht.
 *
 * Warum unbedingt und nicht auf Verdacht: die Frage „braucht dieser Turn das
 * angehängte Dokument?" lag bisher beim Planer, und er hat sie falsch
 * beantwortet — live am 23.08.2026 rief er `media`/`find_content` und fasste
 * ein fremdes Konto-Dokument zusammen, während das gerade hochgeladene PDF
 * unberührt in Qdrant lag. Ein Fan-out über ein bis drei Dokumente ist billiger
 * als eine Antwort über den falschen Text.
 *
 * Zwei Kanäle, weil Planer und Schreiber getrennte Kontexte haben:
 *  - Der SCHREIBER liest die Registry über `renderAll()`. Eingetragen wird über
 *    `seedAttached()` — zitierbar und in dieser Turn-Numerierung, aber aus
 *    `freshSize` heraus, weil die Wächter damit über die Arbeit des PLANERS
 *    urteilen (Begründung an der Methode). Weder `seedCarried()` (das hiesse
 *    „frühere Recherche", was ein frisch hochgeladenes Dokument nicht ist) noch
 *    `register()` (das hiesse „der Planer hat gesucht", was er nicht hat).
 *  - Der PLANER sieht die Registry nie. Er bekommt das Ergebnis als
 *    tool-call/tool-result-Paar in denselben Replay-Strom, den
 *    `buildToolObservationReplay` für frühere Turns baut — sonst weiss er nicht,
 *    dass die Dokumente schon gelesen sind, und sucht weiter.
 *
 * Gibt die Replay-Nachrichten zurück; der Aufrufer hängt sie an
 * `toolReplayMessages`. Fehler brechen den Turn nie ab.
 */
/**
 * Was der Vorab-Abruf hinterlässt — zwei getrennte Aussagen, die nicht dasselbe
 * sind: `replay` ist das synthetische Werkzeug-Paar für den PLANER (leer, wenn
 * das Werkzeug diesen Turn nicht montiert ist), `delivered` sagt, ob überhaupt
 * Passagen in die Quellenregistry gegangen sind.
 *
 * Getrennt, weil `shouldForceFirstToolCall` die zweite Frage stellt und die
 * erste sie falsch beantwortet: ein nicht montiertes Werkzeug liefert einen
 * leeren Replay, obwohl der Schreiber seine Quellen längst hat.
 */
export interface SeededAttachedDocuments {
  replay: ModelMessage[];
  delivered: boolean;
}

const NOTHING_SEEDED: SeededAttachedDocuments = { replay: [], delivered: false };

/** Eine gewählte Cloud-Datei, aus der der Seed keinen Text bekam. */
interface UnreadableFile {
  label: string;
  /** Die Fehlermeldung des Abrufs; `null`, wenn er ohne Fehler leer blieb. */
  reason: string | null;
}

interface SeededCloudFiles extends SeededAttachedDocuments {
  unreadable: UnreadableFile[];
}

export interface SeededTurnMaterial extends SeededAttachedDocuments {
  /** Nicht zitierbare Notiz an den Schreiber; leer, wenn nichts zu sagen ist. */
  writerNote: string;
}

/** Was der Schreiber von einer angehängten Datei zu sehen bekommt. */
interface AttachedVisibility {
  label: string;
  /** Passagen aus dem Vorab-Abruf liegen als Quelle vor. */
  shown: boolean;
  /** Ihre Tabellen rechnet `tabelle_auswerten`, sie stehen nicht als Text da. */
  tablesComputed: boolean;
}

interface SeededDocuments extends SeededAttachedDocuments {
  writerNote: string;
}

export async function seedAttachedDocuments(params: {
  state: ChatGraphState;
  sourceRegistry: SourceRegistry;
  /** Namen des Werkzeugs, unter dem der Abruf dem Planer gezeigt wird — nur
   *  wenn es diesen Turn auch montiert ist, sonst zeigt der Replay auf ein
   *  Werkzeug, das es nicht gibt. */
  toolName: string;
  isMounted: boolean;
  /** `tabelle_auswerten` hängt: eine Tabelle wird gerechnet, nicht zitiert. */
  skipTables?: boolean;
  onInfo: (message: string) => void;
  onError: (message: string) => void;
}): Promise<SeededDocuments> {
  const material = resolveTurnMaterial(params.state);
  const names = attachmentNamesOf(params.state);
  const noteFor = (results: readonly SearchResult[]) =>
    attachedVisibilityNote(
      material.qdrantDocs.map((doc) => ({
        label: doc.label,
        shown: results.some((r) => r.documentSourceId === doc.id || r.title === doc.label),
        tablesComputed: params.skipTables === true && isPdfWithTableCsv(doc.label, names),
      })),
      params.isMounted ? params.toolName : null
    );
  try {
    // Ein gewähltes Notebook kommt über denselben Fan-out wie in `searchNode`:
    // der Turn läuft im Loop (seit Phase 7, gemessen 08.11.2026), und ohne den
    // Vorab-Abruf würde die Frage am Notebook vorbei beantwortet.
    const sources = [...material.qdrantDocs, ...material.notebooks];
    if (sources.length === 0) return { ...NOTHING_SEEDED, writerNote: '' };

    const query = attachedDocsQuery(params.state);
    if (!query) return { ...NOTHING_SEEDED, writerNote: noteFor([]) };

    const contentType = contentTypesOf(params.state.detectedFilters);
    const retrieved = await retrieveAttachedDocuments(params.state, query, {
      sources,
      ...(contentType && { contentType }),
    });
    // Ein Tabellenauszug als Quelle [N] stach das berechnete Ergebnis aus: der
    // Schreiber hatte es zweimal im Prompt und zitierte trotzdem die grösste
    // Buchung aus dem Auszug (live 27.10.2026, B-0142 statt B-0060).
    const results = params.skipTables ? withoutComputedTables(retrieved, names) : retrieved;
    const writerNote = noteFor(results);
    if (results.length === 0) {
      params.onInfo(
        `[Agentic] Vorab-Abruf über ${sources.length} angehängte(s) Dokument(e) ohne Treffer`
      );
      return { ...NOTHING_SEEDED, writerNote };
    }

    const block = params.sourceRegistry.seedAttached(results, ATTACHED_DOC_SNIPPET_CHARS);
    params.onInfo(
      `[Agentic] ${results.length} Passage(n) aus ${sources.length} angehängten Dokument(en) vorab abgerufen`
    );
    if (!params.isMounted) return { replay: [], delivered: true, writerNote };

    const toolCallId = `seed-attached-${params.state.agentConfig.userId ?? 'anon'}`;
    return {
      delivered: true,
      writerNote,
      replay: [
        {
          role: 'assistant',
          content: [
            {
              type: 'tool-call' as const,
              toolCallId,
              toolName: params.toolName,
              input: { query },
            },
          ],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result' as const,
              toolCallId,
              toolName: params.toolName,
              // Mit der Art, sonst sieht der Planer nicht, dass schon gefiltert
              // wurde, und sucht dieselbe Frage mit Filter noch einmal (live
              // 25.11.2026). Im Ergebnis und nicht im Aufruf: `dokumente_lesen`
              // hat kein solches Argument.
              output: {
                type: 'text' as const,
                value: contentType
                  ? `Gefiltert auf Inhaltstyp ${contentType.join('/')}.\n\n${block}`
                  : block,
              },
            },
          ],
        },
      ],
    };
  } catch (err) {
    params.onError(
      `[Agentic] Vorab-Abruf der Anhänge übersprungen: ${err instanceof Error ? err.message : err}`
    );
    return { ...NOTHING_SEEDED, writerNote: noteFor([]) };
  }
}

/**
 * Up-front-Seed für die gewählten Wolke- und Connect-Dateien des Turns —
 * dieselbe Bauform wie `seedAttachedDocuments`.
 *
 * Eine gewählte Cloud-Datei ist Material des Loop-Turns. `retrievableAttachedSources` lässt `wolke`/`connect` aber
 * bewusst aus (die Modi von `dokumente_lesen` lesen aus Qdrant), und
 * `cloud_files` kannte den gewählten Pfad nicht. Gelesen wurde die Datei
 * deshalb nie; der Planer griff zu `gruenerator_search`, und
 * die Antwort fasste fremde Programme zusammen (live 02.11.2026). Gelesen wird
 * hier über denselben Fan-out wie im Einzeldurchlauf.
 *
 * Mitgeführte Dateien (#4112) liest er auf jedem Turn mit, wie früher die
 * erzwungene Suche: ob der Turn sie braucht, entscheidet das Modell, und eine
 * Connect-Datei hat im Loop kein Lesewerkzeug. Fotos liest er nie — sie haben
 * keinen Text, den OCR fände.
 *
 * Der Planer bekommt je Wolke-Datei ein `cloud_files`-`read`-Paar, sofern das
 * Werkzeug montiert ist. Für Connect-Dateien gibt es im Loop kein
 * Lesewerkzeug; sie gehen nur an den Schreiber.
 *
 * `unreadable` meldet jede gewählte Datei ohne Text — unabhängig vom Mount,
 * denn der Planer-Replay erreicht den Schreiber nie (#5286, siehe
 * `unreadableCloudFilesNote`).
 */
export async function seedAttachedCloudFiles(params: {
  state: ChatGraphState;
  sourceRegistry: SourceRegistry;
  /** `cloud_files` ist diesen Turn montiert. */
  isMounted: boolean;
  onInfo: (message: string) => void;
  onError: (message: string) => void;
}): Promise<SeededCloudFiles> {
  const { state } = params;
  // A photo has no text to pre-read: OCR gave 3 characters in 3 s on every turn (live 06.11.2026).
  const sources = resolveTurnMaterial(state).cloudFiles.filter(
    (s) => !isWolkePhoto({ name: s.label })
  );
  if (sources.length === 0) return { ...NOTHING_SEEDED, unreadable: [] };

  // Eigener try: nur ein gescheiterter Abruf heißt „keine Datei lesbar". Wirft
  // erst die Registrierung danach, steht der Text womöglich schon im
  // Quellenblock — dann widerspräche ihm die Notiz.
  let fanout: Awaited<ReturnType<typeof executeMultiDocFanout>>;
  try {
    const query = attachedDocsQuery(state) || sources.map((s) => s.label).join(' ');
    fanout = await executeMultiDocFanout(query, sources, state.agentConfig, {});
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    params.onError(`[Agentic] Vorab-Abruf der Cloud-Dateien übersprungen: ${reason}`);
    return { ...NOTHING_SEEDED, unreadable: sources.map((src) => ({ label: src.label, reason })) };
  }

  try {
    for (const e of fanout.errors) params.onError(`[Agentic] Cloud-Datei: ${e.message}`);

    const results = sources.flatMap((s) => fanout.perSourceResults[s.id] ?? []);
    const delivered = results.length > 0;
    if (delivered) {
      params.sourceRegistry.seedAttached(results, ATTACHED_DOC_SNIPPET_CHARS);
      params.onInfo(
        `[Agentic] ${results.length} Passage(n) aus ${sources.length} Cloud-Datei(en) vorab gelesen`
      );
    }
    const unreadable: UnreadableFile[] = sources
      .filter((src) => (fanout.perSourceResults[src.id] ?? []).length === 0)
      .map((src) => ({
        label: src.label,
        reason: fanout.errors.find((e) => e.source.endsWith(src.id))?.message ?? null,
      }));
    if (!params.isMounted) return { replay: [], delivered, unreadable };

    const userId = state.agentConfig.userId ?? 'anon';
    const replay: ModelMessage[] = [];
    for (const src of sources) {
      if (src.kind !== 'wolke' || !src.wolke) continue;
      const fileResults = fanout.perSourceResults[src.id] ?? [];
      const error = fanout.errors.find((e) => e.source.endsWith(src.id));
      const value =
        fileResults.length > 0
          ? fileResults.map((r) => r.content).join('\n\n')
          : `„${src.label}" konnte nicht gelesen werden${error ? `: ${error.message}` : '.'}`;
      const toolCallId = `seed-cloud-${userId}-${replay.length / 2}`;
      replay.push(
        {
          role: 'assistant',
          content: [
            {
              type: 'tool-call' as const,
              toolCallId,
              toolName: 'cloud_files',
              input: { action: 'read', connectionId: src.wolke.shareLinkId, path: src.wolke.path },
            },
          ],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result' as const,
              toolCallId,
              toolName: 'cloud_files',
              output: { type: 'text' as const, value },
            },
          ],
        }
      );
    }
    return { replay, delivered, unreadable };
  } catch (err) {
    params.onError(
      `[Agentic] Vorab-Abruf der Cloud-Dateien übersprungen: ${err instanceof Error ? err.message : err}`
    );
    return { ...NOTHING_SEEDED, unreadable: [] };
  }
}

/**
 * Up-front-Seed für die @link-Seiten des Turns — dieselbe Bauform wie
 * `seedAttachedDocuments`, aus demselben Grund (#4896).
 *
 * Ein @link-Chip schickt seine Adresse in `webpageUrls`, nie im Text. Der
 * Einzeldurchlauf liest sie über den Intent `scrape_url`; ein Loop-Turn hält
 * `secondaryIntent` absichtlich leer (er hat das Werkzeug selbst) — aber der
 * Planer sah die Adresse nirgends und hatte damit ein Lesewerkzeug ohne Ziel.
 *
 * Gelesen wird nur, wenn `scrape_url` montiert ist: fehlt es, hat der Agent
 * kein Web oder der Satz verbietet neue Recherche, und dann darf auch der Seed
 * nicht ins Netz. Eingetragen über `seedAttached` — die Person hat die Seite
 * benannt, der Planer hat nicht recherchiert.
 */
export async function seedAttachedPages(params: {
  state: ChatGraphState;
  sourceRegistry: SourceRegistry;
  isMounted: boolean;
  onInfo: (message: string) => void;
  onError: (message: string) => void;
}): Promise<SeededAttachedDocuments> {
  if (!params.isMounted) return NOTHING_SEEDED;
  // Eine Seite, die als Dokument des Threads vorliegt (`namedPageDocuments`,
  // dieser oder ein früherer Turn), liest der Dokument-Seed — hier nicht noch
  // einmal als gekürzte Quelle.
  const documentLabels = new Set(params.state.documentSources.map((s) => s.label));
  const urls = resolveTurnMaterial(params.state).pageUrls.filter(
    (url) => !documentLabels.has(pageLabel(url))
  );
  if (urls.length === 0) return NOTHING_SEEDED;
  try {
    // Schon gelesen, wenn `ingestNamedPages` vor der Montage lief — die langen
    // Seiten sind dort Dokumente geworden, die kurzen liegen hier.
    const results = params.state.prefetchedPages ?? (await readNamedPages(urls)).results;
    if (results.length === 0) {
      params.onInfo(
        `[Agentic] Vorab-Abruf über ${urls.length} @link-Seite(n) ohne lesbaren Inhalt`
      );
      return NOTHING_SEEDED;
    }
    const block = params.sourceRegistry.seedAttached(results, CRAWL_SNIPPET_CHARS);
    params.onInfo(`[Agentic] ${results.length} von ${urls.length} @link-Seite(n) vorab gelesen`);
    const toolCallId = `seed-pages-${params.state.agentConfig.userId ?? 'anon'}`;
    return {
      delivered: true,
      replay: [
        {
          role: 'assistant',
          content: [
            {
              type: 'tool-call' as const,
              toolCallId,
              toolName: 'scrape_url',
              input: { urls },
            },
          ],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result' as const,
              toolCallId,
              toolName: 'scrape_url',
              output: { type: 'text' as const, value: block },
            },
          ],
        },
      ],
    };
  } catch (err) {
    params.onError(
      `[Agentic] Vorab-Abruf der @link-Seiten übersprungen: ${err instanceof Error ? err.message : err}`
    );
    return NOTHING_SEEDED;
  }
}

/**
 * Die eigenen Notebooks des Agenten (`defaultNotebookIds` mit Nutzer-UUIDs),
 * vorab gelesen wie im Einzeldurchlauf: eine Suche über ihre Dokumente, nur
 * wenn der Turn selbst nichts gewählt hat (`agentNotebookDocIds`).
 *
 * Ohne den Abruf sah der Loop die Notebooks nie — `gruenerator_search` kennt
 * nur System-Sammlungen, und der Prompt nannte sie nicht. Live 19.11.2026:
 * ein Bürgermail-Agent mit drei eigenen Notebooks schrieb einmal aus dem
 * System-Notebook Berlin und einmal „kein Zugriff auf interne Dokumente".
 *
 * Der Replay läuft unter `notebook_quellen` (`find`), wenn es montiert ist —
 * das Werkzeug, mit dem der Planer in denselben Notebooks weiterlesen kann.
 */
export async function seedAgentNotebooks(params: {
  state: ChatGraphState;
  sourceRegistry: SourceRegistry;
  isMounted: boolean;
  onInfo: (message: string) => void;
  onError: (message: string) => void;
}): Promise<SeededAttachedDocuments> {
  const { state } = params;
  const documentIds = agentNotebookDocIds(state);
  if (documentIds.length === 0) return NOTHING_SEEDED;
  const query = attachedDocsQuery(state);
  if (!query) return NOTHING_SEEDED;
  try {
    const results = await searchScopedDocuments({
      query,
      userId: state.agentConfig.userId,
      documentIds,
      documentNotebookIds: state.documentNotebookIds,
    });
    if (results.length === 0) {
      params.onInfo(
        `[Agentic] Vorab-Abruf über ${documentIds.length} Dokument(e) der Agent-Notebooks ohne Treffer`
      );
      return NOTHING_SEEDED;
    }
    const block = params.sourceRegistry.seedAttached(results, ATTACHED_DOC_SNIPPET_CHARS);
    params.onInfo(
      `[Agentic] ${results.length} Passage(n) aus den Notebooks des Agenten vorab abgerufen`
    );
    if (!params.isMounted) return { replay: [], delivered: true };

    const toolCallId = `seed-agent-notebooks-${state.agentConfig.userId ?? 'anon'}`;
    return {
      delivered: true,
      replay: [
        {
          role: 'assistant',
          content: [
            {
              type: 'tool-call' as const,
              toolCallId,
              toolName: 'notebook_quellen',
              input: { action: 'find', query },
            },
          ],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result' as const,
              toolCallId,
              toolName: 'notebook_quellen',
              output: { type: 'text' as const, value: block },
            },
          ],
        },
      ],
    };
  } catch (err) {
    params.onError(
      `[Agentic] Vorab-Abruf der Agent-Notebooks übersprungen: ${err instanceof Error ? err.message : err}`
    );
    return NOTHING_SEEDED;
  }
}

/**
 * Projekt-Dateien und -Docs, die die Nachricht beim Titel nennt („Lies
 * 06_protokoll_buergerbus.md ganz“), vorab ganz gelesen — wie eine @datei.
 *
 * Gemessen 22.11.2026 (#5952, 18 Turns): mit den Auszügen der Vorab-Suche im
 * Kontext riefen Gemma und „Klein“ `read_artifact` nie, Mistral Large in 2 von
 * 6 Fällen; „letzter Satz“, „wie oft“ und Vergleiche wurden aus Auszügen
 * geraten. Der Replay läuft unter `read_artifact` mit derselben Seitengröße
 * und demselben `weiter`, damit der Planer bei langen Dateien selbst
 * weiterliest. Erkannt wird nur ein Titel aus der Prompt-Liste
 * (`namedProjectDocs`), keine Wortliste; Zugriff prüft der Leser.
 */
export async function seedNamedProjectDocs(params: {
  state: ChatGraphState;
  sourceRegistry: SourceRegistry;
  isMounted: boolean;
  onInfo: (message: string) => void;
  onError: (message: string) => void;
}): Promise<SeededAttachedDocuments> {
  const { state } = params;
  const userId = state.agentConfig.userId;
  if (!state.project || !userId) return NOTHING_SEEDED;
  const named = namedProjectDocs(
    state.lastUserTextNoMentions ?? lastUserText(state),
    state.projectDocs
  );
  if (named.length === 0) return NOTHING_SEEDED;

  const replay: ModelMessage[] = [];
  let delivered = false;
  for (const doc of named) {
    try {
      const content = await readArtifactContent({ id: doc.id, kind: doc.kind, userId });
      if (!content?.trim()) continue;
      const truncated = content.length > ARTIFACT_READ_CHARS;
      const excerpt = `${content.slice(0, ARTIFACT_READ_CHARS)}${truncated ? '\n…[gekürzt]' : ''}`;
      const block = params.sourceRegistry.seedAttached(
        [{ source: 'eigene-inhalte', title: doc.title, content: excerpt, documentId: doc.id }],
        ARTIFACT_READ_CHARS
      );
      delivered = true;
      if (!params.isMounted) continue;
      const toolCallId = `seed-project-doc-${doc.id}`;
      const output = {
        kind: doc.kind,
        title: doc.title,
        content: block,
        truncated,
        gesamtZeichen: content.length,
        ...(truncated ? { weiter: { ab: ARTIFACT_READ_CHARS } } : {}),
      };
      replay.push(
        {
          role: 'assistant',
          content: [
            {
              type: 'tool-call' as const,
              toolCallId,
              toolName: 'read_artifact',
              input: { kind: doc.kind, id: doc.id },
            },
          ],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result' as const,
              toolCallId,
              toolName: 'read_artifact',
              output: { type: 'json' as const, value: output },
            },
          ],
        }
      );
    } catch (err) {
      // Nicht lesbar (wird eingelesen, Ausfall): kein Seed — der Planer kann
      // `read_artifact` selbst rufen und bekommt dann den eigenen Satz.
      params.onError(
        `[Agentic] Vorab-Lesen von „${doc.title}" übersprungen: ${err instanceof Error ? err.message : err}`
      );
    }
  }
  if (delivered) {
    params.onInfo(`[Agentic] ${named.length} beim Namen genannte Projekt-Datei(en) vorab gelesen`);
  }
  return { replay, delivered };
}

/**
 * Der eine Vorab-Abruf für das Material eines Loop-Turns (#5266): ruft die
 * Seeds je Leseweg (`resolveTurnMaterial`) und meldet EIN `delivered` an
 * `shouldForceFirstToolCall`. Bis dahin standen drei Aufrufe nebeneinander im
 * Aufrufer, und der Seiten-Seed fehlte im `delivered` — ein Turn mit bereits
 * gelesener @link-Seite bekam trotzdem einen erzwungenen Aufruf.
 *
 * Die Reihenfolge ist die Zitat-Numerierung: Dokumente, Cloud-Dateien, Seiten.
 * Ein gerechneter Tabellen-Turn (`tabelle_auswerten` montiert) zitiert keine
 * Tabellenauszüge und liest das gewählte Notebook mit (Begründung an
 * `seedAttachedDocuments`).
 */
export async function seedTurnMaterial(params: {
  state: ChatGraphState;
  sourceRegistry: SourceRegistry;
  isMounted: (toolName: string) => boolean;
  onInfo: (message: string) => void;
  onError: (message: string) => void;
}): Promise<SeededTurnMaterial> {
  const { state, sourceRegistry, isMounted, onInfo, onError } = params;
  const tabular = isMounted('tabelle_auswerten');
  const docs = await seedAttachedDocuments({
    state,
    sourceRegistry,
    toolName: ATTACHED_DOCS_TOOL,
    isMounted: isMounted(ATTACHED_DOCS_TOOL),
    skipTables: tabular,
    onInfo,
    onError,
  });
  const cloud = await seedAttachedCloudFiles({
    state,
    sourceRegistry,
    isMounted: isMounted('cloud_files'),
    onInfo,
    onError,
  });
  const pages = await seedAttachedPages({
    state,
    sourceRegistry,
    isMounted: isMounted('scrape_url'),
    onInfo,
    onError,
  });
  const agentNotebooks = await seedAgentNotebooks({
    state,
    sourceRegistry,
    isMounted: isMounted('notebook_quellen'),
    onInfo,
    onError,
  });
  const projectDocs = await seedNamedProjectDocs({
    state,
    sourceRegistry,
    isMounted: isMounted('read_artifact'),
    onInfo,
    onError,
  });
  return {
    replay: [
      ...docs.replay,
      ...cloud.replay,
      ...pages.replay,
      ...agentNotebooks.replay,
      ...projectDocs.replay,
    ],
    delivered:
      docs.delivered ||
      cloud.delivered ||
      pages.delivered ||
      agentNotebooks.delivered ||
      projectDocs.delivered,
    writerNote: docs.writerNote + unreadableCloudFilesNote(cloud.unreadable),
  };
}

/**
 * Sagt dem Schreiber für jede angehängte Datei, was er davon sieht — und dass
 * sie angehängt IST. Ein großer Anhang steht nicht im Prompt (vektorisiert), der
 * Schreiber kennt ihn nur über die Passagen des Vorab-Abrufs. Blieb der leer,
 * hatte er keine Spur der Datei und antwortete „du hast kein Dokument
 * angehängt" (Support 12/2026, PDF mit Tabelle). Gleiches Muster wie
 * `unreadableCloudFilesNote`: keine Quelle, damit niemand sie mit [N] belegt.
 */
export function attachedVisibilityNote(
  docs: readonly AttachedVisibility[],
  readTool: string | null
): string {
  if (docs.length === 0) return '';
  const lines = docs.map((d) => {
    const seen = d.shown
      ? 'du siehst nur die Passagen in den Quellen unten, nicht das ganze Dokument'
      : 'zu dieser Frage wurde darin keine passende Passage gefunden, du siehst ihren Inhalt also nicht';
    const tables = d.tablesComputed
      ? '; ihre Tabellen siehst du nicht als Text, sie werden mit tabelle_auswerten gerechnet'
      : '';
    return `- „${d.label}": ${seen}${tables}.`;
  });
  const reread = readTool
    ? ` Wenn dir etwas fehlt, lies mit ${readTool} nach (z. B. abschnitt von 0 für den Anfang).`
    : '';
  return `\n\nANGEHÄNGTE DATEIEN DIESES TURNS (sie sind angehängt — behaupte NIE, es sei keine Datei angehängt oder hochgeladen):\n${lines.join('\n')}\nSag offen, was du davon gesehen hast und was nicht, statt Inhalte zu raten oder zu erfinden.${reread}`;
}

/**
 * Sagt dem Schreiber, welche gewählte Cloud-Datei sich nicht lesen ließ (#5286).
 *
 * Ohne diese Notiz hatte er keine Spur der Datei: der Fehlertext stand nur im
 * `cloud_files`-Replay des Planers (ohne Mount gar nicht), die Registry blieb
 * leer, und der werkzeuglose Schreiber las „du hast NICHTS recherchiert". Live
 * 04.11.2026 antwortete er „Da du mir bisher keine Datei hochgeladen … hast".
 *
 * Bewusst NICHT über `sourceRegistry.seedAttached`: eine Fehlermeldung als
 * nummerierte Quelle würde der Schreiber mit `[N]` belegen.
 */
export function unreadableCloudFilesNote(files: readonly UnreadableFile[]): string {
  if (files.length === 0) return '';
  const list = files
    .map((f) => `„${f.label}"${f.reason ? ` (technischer Grund: ${f.reason})` : ''}`)
    .join(', ');
  return `\n\nANGEHÄNGTE DATEI NICHT LESBAR: Die Person hat diesem Turn ${files.length === 1 ? 'eine Datei' : 'Dateien'} aus ihrer Cloud mitgegeben, die sich nicht lesen ${files.length === 1 ? 'ließ' : 'ließen'}: ${list}. Sag genau das — die Datei ist angehängt, konnte aber nicht gelesen werden. Behaupte NICHT, es sei keine Datei angehängt oder hochgeladen, und erfinde keinen Inhalt. Den technischen Grund musst du nicht wörtlich wiedergeben. Schlag vor, die Cloud-Verbindung und den Dateipfad zu prüfen oder die Datei direkt hochzuladen. Für diese Datei gibt es keine [N]-Belege.`;
}

/**
 * Cards, guards, per-call timeouts, truncation and step recording — everything
 * cross-cutting the loop gets from `wrapToolsForLoop`, configured in one place
 * so no call site can mount a catalog without them.
 *
 * `toolCallTimeoutMs` is what keeps the generation tools (`create_*`) alive —
 * the generic 20s per-call budget was never reachable for a structured LLM call
 * over a long brief plus its repair attempt (see types.ts) — and what lets a
 * connector call run as long as the MCP client itself waits (#6456).
 */
export function wrapAssembledTools(
  tools: ToolSet,
  ctx: {
    sse: SSEWriter;
    guards: ReturnType<typeof createToolLoopGuards>;
    recordStep: (step: PersistedStep) => void;
    perCallTimeoutMs: number;
    toolLabels: Map<string, ToolLabel>;
    /** Freigabe-Gate. Nicht gesetzt ⇒ es wird nie gefragt. */
    approvalGate?: Pick<ToolApprovalGate, 'hold'>;
    /** Rückfrage-Gate für `ask_human`. Nicht gesetzt ⇒ das Tool tut nichts. */
    askGate?: Pick<AskHumanGate, 'hold'>;
    clientToolGate?: Pick<ClientToolGate, 'hold'>;
    /** Shared with the loop engine, which hands the images to the model. */
    toolImages: ToolImages;
    /** Length of the answer streamed so far — the per-tool offset. */
    getTextOffset: () => number;
    /** Beobachtungspunkt um die Werkzeugausführung — heute die Kostenrechnung
     *  des Turns. Nicht gesetzt ⇒ Verhalten unverändert. */
    hooks?: ToolHooks;
    /**
     * Geteilt mit dem Loop-Motor: dessen Stillstands-Uhr der Werkzeugphase
     * liest hier ab, ob gerade ein Aufruf läuft.
     *
     * PFLICHT, obwohl `WrapToolsContext.toolActivity` optional ist — die
     * Asymmetrie ist Absicht. Unten optional, weil ein Umschlag auch ohne Uhr
     * brauchbar bleibt; hier Pflicht, weil dies der Weg des Chats ist und ein
     * Weglassen die Uhr still auf das weitere Rückfall-Fenster stellen würde
     * (`mountedToolCeilingMs`, in der Praxis 105 s statt 45 s).
     */
    toolActivity: ToolActivity;
  }
): ToolSet {
  return wrapToolsForLoop(tools, {
    sse: ctx.sse,
    guards: ctx.guards,
    recordStep: ctx.recordStep,
    perCallTimeoutMs: ctx.perCallTimeoutMs,
    toolActivity: ctx.toolActivity,
    toolImages: ctx.toolImages,
    perCallTimeoutFor: (name: string) => toolCallTimeoutMs(name, ctx.toolLabels),
    nearDuplicateExemptTools: NEAR_DUPLICATE_EXEMPT_TOOLS,
    getTextOffset: ctx.getTextOffset,
    ...(ctx.hooks ? { hooks: ctx.hooks } : {}),
    ...(ctx.approvalGate ? { approvalGate: ctx.approvalGate } : {}),
    ...(ctx.askGate ? { askGate: ctx.askGate } : {}),
    ...(ctx.clientToolGate ? { clientToolGate: ctx.clientToolGate } : {}),
    ...(ctx.toolLabels.size > 0
      ? {
          titleFor: (name: string) => {
            const label = ctx.toolLabels.get(name);
            return label ? `${label.serverName} · ${label.toolName}…` : undefined;
          },
          serverNameFor: (name: string) => ctx.toolLabels.get(name)?.serverName,
        }
      : {}),
    resultBudgetFor: (name: string) => toolResultBudget(name, ctx.toolLabels),
  });
}
