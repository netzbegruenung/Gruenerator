/**
 * Agentic respond path (Phase 1, flag CHAT_AGENT_LOOP).
 *
 * Replaces the single-pass "classifier picks one search, responder writes prose
 * over it" flow for the search family with a real tool loop: the model holds the
 * internal search tools and calls them — sees the results — refines or calls
 * another — until it can answer, then writes the answer in the SAME streamed
 * turn. One model drives tools AND writes the reply (no second summariser LLM).
 *
 * Built on the AI SDK `streamText` substrate proven by the sharepic edit loop.
 * Cross-cutting concerns (guards, real tool cards, timeouts, truncation, step
 * recording) come from `wrapToolsForLoop`; force-finish and lenient arg repair
 * are configured here.
 */
import { type ModelMessage } from 'ai';

import { knownArtifactRefs } from '../../../../agents/langgraph/ChatGraph/nodes/artifactInventory.js';
import { forbidsNewResearch } from '../../../../agents/langgraph/ChatGraph/nodes/fastPathGuards.js';
import { promptCacheKeyForThread } from '../../../../services/ai/promptCacheKey.js';
import { withInstructionHierarchy } from '../../../../services/ai/untrustedContent.js';
import { berlinDay } from '../../../../services/briefing/time.js';
import { dayTable } from '../../../../services/calendar/dayTable.js';
import { buildGlossaryVocabularyNote } from '../../../../services/chat/productGlossary.js';
import { createLogger } from '../../../../utils/logger.js';
import { type McpCatalog, withoutHiddenMcpTools } from '../../agents/mcpCatalog.js';
import { canReadNamedPages } from '../../agents/namedPages.js';
import {
  boundSystemNotebook,
  boundUserNotebook,
  notebookForPrompt,
} from '../../agents/notebookSourceTools.js';
import { renderRecipeCatalog } from '../../agents/recipeCatalog.js';
import { offerNote } from '../artifactOffer.js';
import { withTurnPaste } from '../materialItems.js';
import { extractTextContent } from '../messageHelpers.js';
import { createRecipeAnnouncer } from '../recipesApplied.js';
import {
  mistralReasoningOption,
  resolveModel,
  type ResolvedModelTuple,
} from '../responseStreamingService.js';
import { type SSEWriter } from '../sseHelpers.js';
import { type ThreadToolHistory } from '../threadPersistenceService.js';
import { resolveAbortOutcome, WRAP_UP_NOTE } from '../turnAbortOutcome.js';
import { turnMaterialChars } from '../turnMaterial.js';

import { approvalGateEnabled } from './approvalPolicy.js';
import {
  buildPreLoopEditNotes,
  editOutcomeAfterPreamble,
  projectShareNoteText,
  turnProducedArtifact,
} from './artifactNotes.js';
import { createAskHumanGate, type AskHumanGate } from './askHumanGate.js';
import {
  assembleToolCatalog,
  buildToolReplay,
  createLoopGuards,
  attachmentNamesOf,
  rehydrateCarriedSources,
  seedTurnMaterial,
  wrapAssembledTools,
} from './catalogAssembly.js';
import { createClientToolGate, type ClientToolGate } from './clientToolGate.js';
import { LOOP_CLIENT_TOOLS } from './clientToolRegistry.js';
import { editedArtifactKinds, guardedArtifactKinds } from './editedArtifacts.js';
import { createTurnClocks, resolveBudget } from './loopBudget.js';
import { runAgenticLoop, TurnSuspendedError, type AnswerReplacement } from './loopEngine.js';
import { createEnsureOwedTools } from './loopGuarantees.js';
import { MAX_SOURCES } from './loopGuards.js';
import { resolveLoopLanes } from './loopLanes.js';
import { createAnswerEmitter } from './loopSse.js';
import { buildToolObservationReplay, spliceToolReplay } from './mcpReplay.js';
import { ingestNamedPages } from './namedPageDocuments.js';
import { buildUncoveredTermNote } from './questionTermCoverage.js';
import { type RecipeRegistry } from './recipeRegistry.js';
import { createRerankDegradedHook } from './rerankWarning.js';
import { rewritesSuppliedText } from './routing.js';
import { createSecondArtifactGate } from './secondArtifact.js';
import { createSourceRegistry } from './sourceRegistry.js';
import {
  buildConnectorNotes,
  buildPinnedToolNote,
  buildRepairSystem,
  isMcpCapabilityQuestion,
  type SynthPromptContext,
} from './synthPrompt.js';
import { createAnswerValidator, finalizeAnswerText, pdfProblemNote } from './synthVerdicts.js';
import { createToolActivity } from './toolActivity.js';
import { createToolApprovalGate, type ToolApprovalGate } from './toolApprovalGate.js';
import { loadAllowlist } from './toolApprovalRepo.js';
import { createToolCostLedger } from './toolCostLedger.js';
import { createToolImages } from './toolImages.js';
import { toolResultBudget } from './toolResultBudgets.js';
import { type ToolScope } from './toolScope.js';
import { buildToolUsageBlock, buildTurnToolRules } from './toolUsageBlock.js';
import { logTurnSummary } from './turnSummary.js';
import {
  DENIED_PREFIX,
  type PendingAskRequest,
  type PendingClientToolRequest,
  type PendingToolCall,
  type PersistedStep,
} from './types.js';
import { unexecutedWrites } from './unexecutedWrites.js';
import { composeToolHooks } from './wrapTools.js';

import type {
  ChatGraphState,
  Citation,
  SearchResult,
} from '../../../../agents/langgraph/ChatGraph/types.js';
import type { Request } from 'express';

const log = createLogger('AgenticRespond');

/**
 * Abbruch-Ausgang und Trunkierungs-Notiz liegen seit 13.08.2026 in
 * `../turnAbortOutcome.js`, weil der Single-Pass-Pfad dieselbe Antwort braucht
 * — dort fiel die Turn-Uhr bis dahin stumm aus und der Stummel wurde als
 * fertige Antwort gespeichert. Re-Export, damit Aufrufer und Tests unverändert
 * über diesen Namen importieren.
 */
export { TRUNCATION_NOTE, resolveAbortOutcome, type AbortOutcome } from '../turnAbortOutcome.js';

/**
 * The three collaborators the orchestration itself is ABOUT: which model runs,
 * what is mounted, and how the loop is driven. Injected so the decisions in
 * between — mode choice, verdict retry, budget, catalog degradation — can be
 * tested without a model, a database or a connector (same pattern as
 * `loopEngine`'s `LoopDeps`).
 */
export interface AgenticRespondDeps {
  resolveModel: typeof resolveModel;
  assembleToolCatalog: typeof assembleToolCatalog;
  runAgenticLoop: typeof runAgenticLoop;
}

const defaultDeps: AgenticRespondDeps = { resolveModel, assembleToolCatalog, runAgenticLoop };

type ToolExecute = (
  input: unknown,
  options: { toolCallId: string; abortSignal?: AbortSignal }
) => Promise<unknown>;

export interface AgenticResponseOutcome {
  fullText: string;
  steps: PersistedStep[];
  citations: Citation[];
  sources: SearchResult[];
  modelName: string;
  /** Gesetzt ⇒ der Zug pausiert und wartet auf eine Werkzeug-Freigabe. */
  pendingApproval?: PendingToolCall[];
  /** Gesetzt ⇒ der Zug pausiert und wartet auf die Antwort einer Rückfrage
   *  (`ask_human`). Gewinnt gegen `pendingApproval`, wenn beide anstehen. */
  pendingAsk?: PendingAskRequest;
  /** Gesetzt ⇒ der Zug pausiert, bis der Browser ein Loop-Werkzeug ausgeführt
   *  hat (`check_sharepic` → `render_sharepic`). */
  pendingClientTool?: PendingClientToolRequest;
  /**
   * Nur neben `pendingApproval`: ein Browser-Aufruf desselben Steps, der das
   * Freigabe-Gate schon passiert hatte (#5044). Die Freigabe gewinnt, der
   * Aufruf reist in der Pause mit und läuft nach der Entscheidung — sonst
   * fragt das Gate beim Neuaufruf ein zweites Mal.
   */
  heldClientTool?: PendingClientToolRequest;
  /**
   * Wie der Nie-Werfen-Vertrag diesen Zug aufgelöst hat. Fehlt ⇒ echte
   * Antwort. Der Request-Pfad ignoriert das Feld (der Text IST dort die
   * ehrliche Auskunft an die Person); ein headless Aufrufer (#3221) braucht
   * es, weil er sonst den Entschuldigungs- bzw. „keine Antwort"-Text als
   * fertiges Ergebnis ablegen würde.
   */
  degraded?: 'no_answer' | 'aborted' | 'failed';
}

/**
 * Run one agentic respond turn. Always resolves to an outcome (never throws to
 * the caller): a hard failure with no streamed text degrades to a short German
 * apology so the turn still persists and closes cleanly.
 */
export async function streamAgenticResponse(
  params: {
    finalState: ChatGraphState;
    systemMessage: string;
    /** Der eingefügte Text aus `buildTurnPrompt` — geht in die letzte
     *  Nutzernachricht, erst beim Zusammenbau für das Modell (#5431). Pflicht,
     *  damit jeder Aufrufer entscheidet: ein Prompt aus `buildSystemMessage`
     *  trägt ihn schon und gibt `null`. */
    turnPaste: string | null;
    /** Rückblick auf frühere Gespräche: geht als zweite System-Nachricht an das
     *  Modell, damit der Prompt-Prefix cachebar bleibt (`withTurnContext`). */
    turnContext?: string | null;
    messages: ModelMessage[];
    modelId?: string;
    requestId: string;
    sse: SSEWriter;
    reqSignal?: AbortSignal;
    /** The person's next message is waiting: end after the current step
     *  (`LoopEngineParams.wrapUpRequested`). */
    wrapUpRequested?: () => Promise<boolean>;
    /** Express request — required by the sharepic fat tool (compound turns). */
    req?: Request;
    threadId?: string | null;
    /** The thread's tool memory, already read by `buildStreamContext` for the
     *  classifier's artifact list. Both reads below project the SAME rows, so
     *  taking them from here turns three round trips per loop turn into one.
     *  Null (absent, or the shared read failed) falls back to reading here, which
     *  keeps each failure as narrow as it was before. */
    toolHistory?: ThreadToolHistory | null;
    /** Headless-Läufe (#3221): weder Nutzer-MCP noch verwaltete Connectoren
     *  montieren. Ohne die kann das Freigabe-Gate strukturell nicht feuern —
     *  und ein Hintergrundlauf hat niemanden, den er fragen könnte. */
    disableMcp?: boolean;
    /** Suchfamilie auf die Picker-Auswahl eines gebundenen Agenten beschränken
     *  (siehe `buildChatToolCatalog.searchToolKeys`). */
    searchToolKeys?: readonly string[];
    /** Fortsetzung nach einer Freigabe: `scopeKey` → wie oft er das Gate noch
     *  passieren darf. Genau die Einmal-Freigaben dieser Entscheidung. */
    grantedOnce?: ReadonlyMap<string, number>;
    /** Fortsetzung nach einer Freigabe: was vorher lief und was jetzt zu tun ist. */
    resumeApproval?: {
      priorSteps: PersistedStep[];
      approved: PendingToolCall[];
      denied: Array<{ call: PendingToolCall; reason?: string }>;
      /** Der mitgereiste Browser-Aufruf (`heldClientTool`) — läuft nach den entschiedenen. */
      heldClientTool?: PendingClientToolRequest;
    };
  },
  deps: AgenticRespondDeps = defaultDeps
): Promise<AgenticResponseOutcome> {
  const {
    finalState,
    systemMessage,
    turnPaste,
    turnContext,
    messages,
    modelId,
    requestId,
    sse,
    reqSignal,
    wrapUpRequested,
    req,
    threadId,
    toolHistory,
    disableMcp,
    searchToolKeys,
    grantedOnce,
    resumeApproval,
  } = params;
  const budget = resolveBudget();
  const agentConfig = finalState.agentConfig;

  const sourceRegistry = createSourceRegistry();
  const guards = createLoopGuards(sourceRegistry);
  // Die Schritte des pausierten Zuges zuerst: dieselbe Nachricht wird
  // fortgeschrieben, also muss die Reihenfolge über die Pause hinweg stimmen.
  const steps: PersistedStep[] = [...(params.resumeApproval?.priorSteps ?? [])];
  // Hängt an der Werkzeug-Naht (`ToolHooks`) und wird am Turn-Ende einmal
  // protokolliert — reine Buchführung, kein Budget.
  const costLedger = createToolCostLedger({ onInfo: (m) => log.info(m) });
  const emitter = createAnswerEmitter(sse);
  let resolution: Awaited<ReturnType<typeof resolveModel>> | null = null;
  let mcpCatalog: McpCatalog | null = null;
  let toolReplayMessages: ModelMessage[] = [];
  // Die Schritte DIESES Zugs vor der Pause (Freigabe-Fortsetzung). Sie liefen
  // nach der letzten Nutzernachricht und stehen deshalb dahinter, nicht wie
  // die Beobachtungen früherer Turns davor (`spliceToolReplay`). Davor gesetzt
  // las das Modell live (19.11.2026) zuletzt wieder den Auftrag „Mach ein
  // Doodle …" und plante nach „Ablehnen" das Anlegen von vorn.
  let resumeReplayMessages: ModelMessage[] = [];
  // Außerhalb des try: das Turn-Ende fragt, ob ein Konnektor-Aufruf nur las.
  let isReadOnlyTool = (_toolName: string): boolean => false;
  let synthName = '';
  // Außerhalb des try, damit die Attribution nach dem Loop noch erreichbar ist
  // — auch wenn der Loop selbst abgebrochen wurde (das Rezept war dann
  // trotzdem im Prompt).
  let loadedRecipeRegistry: RecipeRegistry | null = null;
  // Was die Registry trägt (`rezept_laden`, Agent-Default, Methoden-Rezepte wie
  // `@bundestag`) kommt ZU dem, was `buildSystemMessage` schon ausgewiesen hat
  // (eine ausdrücklich gewählte Textsorte) — beide standen im Prompt.
  const promptRecipes = finalState.usedRecipes ?? [];
  const appliedRecipes = () => [
    ...promptRecipes,
    ...(loadedRecipeRegistry?.summaries() ?? []).filter(
      (r) => !promptRecipes.some((p) => p.mention === r.mention)
    ),
  ];
  const announceRecipes = createRecipeAnnouncer(sse);
  // Time the (un-budgeted) MCP tool-mount so a slow connector shows up in the
  // end-of-turn line instead of looking like an unexplained multi-second hang.
  let mcpMountMs = 0;
  // Am Turn-ENDE gelesen, gegen die dann gerufenen Werkzeuge.
  let toolScope: ToolScope | null = null;
  // Außerhalb des try, weil die Zusammenfassung unten läuft — auch nach einem
  // Abbruch. `loopResult` selbst lebt nur im try.
  let answerReplaced: AnswerReplacement | null = null;
  // Außerhalb des try, weil der Abbruchpfad die zurückgehaltenen Aufrufe liest.
  let approvalGate: ToolApprovalGate | null = null;
  // Wie der Nie-Werfen-Vertrag den Zug auflöste — an genau den Stellen gesetzt,
  // die Ersatztext produzieren. Siehe AgenticResponseOutcome.degraded.
  let degraded: AgenticResponseOutcome['degraded'] | null = null;
  // Wie das Freigabe-Gate: der Abbruchpfad und der Rückgabewert lesen es.
  let askGate: AskHumanGate | null = null;
  let clientToolGate: ClientToolGate | null = null;

  // Computed BEFORE the model is resolved: the same number decides the lane
  // (precise + reasoning on) and, further down, whether the writer gives up the
  // tool catalog. Two computations could disagree — see turnMaterial.ts.
  const carriedMaterialChars = turnMaterialChars(finalState);

  try {
    resolution = await deps.resolveModel(
      {
        provider: agentConfig.provider as string,
        model: agentConfig.model,
        ...(agentConfig.defaultModel != null && { defaultModel: agentConfig.defaultModel }),
      },
      modelId,
      requestId,
      {
        // Ein Konnektor-Turn (`agentic` + Scope, seit #4043 statt des Intents
        // `mcp`) fragt die Auto-Politik weiter unter `mcp`: dort berichtet der
        // Synth nur, was der Planer geholt hat (Gemma, ohne Denken, kein
        // Hint-/Material-Override). Ein Lane-Schlüssel, kein erzeugtes Verdikt.
        intent:
          finalState.intent === 'agentic' && finalState.mcpServerScope != null
            ? 'mcp'
            : finalState.intent,
        ...(finalState.loopDemotedFromProse != null && {
          demotedFromProse: finalState.loopDemotedFromProse,
        }),
        agentId: agentConfig.identifier,
        recipeMention: finalState.activeSkillMention ?? null,
        ...(finalState.complexity != null && { complexity: finalState.complexity }),
        ...(finalState.taskShape != null && { taskShape: finalState.taskShape }),
        materialChars: carriedMaterialChars,
        reasoningPreference: finalState.reasoningPreference,
      }
    );

    // Benannte Webseiten VOR der Montage: eine lange wird hier ein Dokument des
    // Threads, und `dokumente_lesen` legt seine Quellenliste beim Montieren
    // fest (#6103). Dieselbe Freigabe wie `scrape_url`. Eine Fortsetzung nach
    // einer Freigabe hat die Seite schon — ein zweiter Durchlauf legte sie doppelt an.
    if (!resumeApproval) {
      await ingestNamedPages({
        state: finalState,
        threadId: threadId ?? null,
        allowed: canReadNamedPages(agentConfig, finalState),
      });
    }

    const assembled = await deps.assembleToolCatalog({
      state: finalState,
      sourceRegistry,
      sse,
      ...(req && { req }),
      ...(reqSignal && { turnSignal: reqSignal }),
      ...(disableMcp ? { disableMcp } : {}),
      ...(searchToolKeys?.length ? { searchToolKeys } : {}),
      threadId: threadId ?? null,
      toolHistory: toolHistory ?? null,
      ...(params.resumeApproval && { resumedSteps: params.resumeApproval.priorSteps }),
    });
    const { tools, recipeCatalog, recipeRegistry, toolLabels } = assembled;
    isReadOnlyTool = (name) => toolLabels.get(name)?.origin?.readOnlyHint === true;
    loadedRecipeRegistry = recipeRegistry;
    announceRecipes(appliedRecipes());
    mcpCatalog = assembled.mcpCatalog;
    const { staleConnectorName } = assembled;
    mcpMountMs = assembled.mcpMountMs;
    toolScope = assembled.toolScope;

    // Bei einer Fortsetzung NICHT aus der Historie lesen: die Schritte des
    // pausierten Zuges stehen schon in `steps`, und ein zweiter Replay derselben
    // toolCallIds brächte doppelte Aufruf-IDs in den Modellkontext.
    if (threadId && !resumeApproval) {
      toolReplayMessages = await buildToolReplay({
        threadId,
        tools,
        toolHistory: toolHistory ?? null,
        onError: (m) => log.warn(m),
      });
    }

    // Ein Kürzungsauftrag ist in dem Text gegründet, an dem er arbeitet — nur
    // deshalb fragt der Loop hier überhaupt erst (siehe rehydrateCarriedSources).
    const askForCarry =
      finalState.lastUserTextNoMentions ??
      extractTextContent(messages[messages.length - 1]?.content ?? '');
    if (threadId && !rewritesSuppliedText(askForCarry)) {
      await rehydrateCarriedSources({
        threadId,
        sourceRegistry,
        toolHistory: toolHistory ?? null,
        skipTables: 'tabelle_auswerten' in tools,
        attachmentNames: attachmentNamesOf(finalState),
        onInfo: (m) => log.info(m),
        onError: (m) => log.warn(m),
      });
    }

    // Das Material dieses Turns (Dokumente, Cloud-Dateien, @link-Seiten)
    // EINMAL vorab lesen — unbedingt, nicht auf Verdacht. Begründung an
    // `seedAttachedDocuments`; kurz: die Entscheidung, ob ein Turn sein eigenes
    // Dokument braucht, lag beim Planer und ging schief.
    // Nach der Rehydrierung, damit die Anhänge dieses Turns hinter der
    // mitgeführten Recherche numeriert werden und deren Zitatnummern stabil
    // bleiben.
    const seeded = await seedTurnMaterial({
      state: finalState,
      sourceRegistry,
      isMounted: (name) => name in tools,
      onInfo: (m) => log.info(m),
      onError: (m) => log.warn(m),
    });
    toolReplayMessages = [...toolReplayMessages, ...seeded.replay];

    // Gemeinsam für Umschlag und Motor: der Umschlag zählt laufende Aufrufe,
    // die Stillstands-Uhr der Werkzeugphase liest sie. Ohne diese eine Instanz
    // müsste das Stille-Fenster über dem längsten Aufruf-Timeout (90 s) liegen.
    const toolActivity = createToolActivity();
    const toolImages = createToolImages();
    // Einmal pro Zug gelesen; ein Ausfall liefert die leere Menge, also „fragen".
    const approvalUserId = agentConfig.userId ?? null;
    // `disableMcp` (headless): ohne Connectoren kann das Gate nicht feuern —
    // der Allowlist-Read wäre bei jedem Hintergrundlauf reine Kosten, und eine
    // Karte, die niemand sieht, hielte den Lauf für immer an. Ausnahme: ein
    // internes Pflichtwerkzeug im Katalog (`tabelle_auswerten`) fragt trotzdem.
    const approvalEnabled = approvalGateEnabled({
      disableMcp: disableMcp === true,
      userId: approvalUserId,
      toolNames: Object.keys(tools),
    });
    approvalGate = createToolApprovalGate({
      enabled: approvalEnabled,
      allowlist: approvalEnabled
        ? await loadAllowlist(approvalUserId as string)
        : new Set<string>(),
      originFor: (name) => toolLabels.get(name)?.origin ?? null,
      titleFor: (name) => {
        const label = toolLabels.get(name);
        return label ? `${label.serverName} · ${label.toolName}` : undefined;
      },
      serverNameFor: (name) => toolLabels.get(name)?.serverName,
      ...(grantedOnce ? { grantedOnce } : {}),
      ...(resumeApproval?.denied.length
        ? {
            // Mit Begründung ist ein neuer Aufruf die Korrektur, nicht geraten;
            // er zeigt wieder eine Karte.
            deniedOnce: new Set(
              resumeApproval.denied.filter((d) => !d.reason?.trim()).map((d) => d.call.scopeKey)
            ),
          }
        : {}),
      // Aufruf-genaue Entscheidungen (#7057): bei zwei Karten desselben
      // Werkzeugs darf die Freigabe der einen nicht die Ablehnung der anderen
      // mit ausführen — und umgekehrt.
      ...(resumeApproval?.approved.length
        ? { approvedCallIds: new Set(resumeApproval.approved.map((c) => c.toolCallId)) }
        : {}),
      ...(resumeApproval?.denied.length
        ? { deniedCallIds: new Set(resumeApproval.denied.map((d) => d.call.toolCallId)) }
        : {}),
    });
    askGate = createAskHumanGate();
    clientToolGate = createClientToolGate(async (call, signal) => {
      const clientTool = LOOP_CLIENT_TOOLS.get(call.toolName);
      if (!clientTool) return { error: `${call.toolName} läuft nicht im Browser.` };
      if (clientTool.runsInClient && !clientTool.runsInClient(finalState)) return 'server';
      const resolved = await clientTool.resolve({
        threadId: threadId ?? null,
        state: finalState,
        args: call.args,
        priorSteps: steps,
        signal,
      });
      return 'error' in resolved
        ? resolved
        : { clientToolName: clientTool.clientToolName, clientArgs: resolved.clientArgs };
    });
    // Zwei Beobachter am selben Haken: die Kostenrechnung zählt JEDEN Aufruf,
    // die Rerank-Warnung feuert höchstens einmal je Turn. `composeToolHooks`
    // isoliert dabei jeden Beobachter einzeln — ein werfender Kostenzähler
    // reißt die Warnung nicht mit, und umgekehrt.
    const rerankWarning = createRerankDegradedHook(sse);
    const wrapped = wrapAssembledTools(tools, {
      sse,
      hooks: composeToolHooks(costLedger.hooks, rerankWarning),
      guards,
      recordStep: (step) => {
        steps.push(step);
        // `rezept_laden` füllt die Registry mitten im Lauf.
        announceRecipes(appliedRecipes());
      },
      perCallTimeoutMs: budget.perCallTimeoutMs,
      toolActivity,
      toolImages,
      toolLabels,
      approvalGate,
      askGate,
      clientToolGate,
      getTextOffset: () => emitter.text.length,
    });

    // Fortsetzung nach der Entscheidung: die freigegebenen Aufrufe laufen DURCH
    // DEN UMSCHLAG, damit Karte, Zeitgrenze, Kürzung und Persistenz identisch
    // sind — ihr Einmal-Recht steht als `grantedOnce` im Gate. Abgelehnte
    // Aufrufe werden nicht ausgeführt, sondern als Fehlerergebnis eingespeist:
    // derselbe Vertrag, über den sich das Modell auch nach einem Guard-Block
    // selbst korrigiert.
    if (resumeApproval) {
      for (const call of resumeApproval.approved) {
        const tool = wrapped[call.toolName] as { execute?: ToolExecute } | undefined;
        if (typeof tool?.execute !== 'function') {
          log.warn(`[Freigabe] ${call.toolName} nicht mehr im Katalog — übersprungen`);
          continue;
        }
        try {
          await tool.execute(call.args, { toolCallId: call.toolCallId });
        } catch (err) {
          log.warn(`[Freigabe] ${call.toolName} nach Freigabe gescheitert: ${String(err)}`);
        }
      }
      for (const { call, reason } of resumeApproval.denied) {
        // Der Zusatz ist nötig: mit bloßem „Vom Nutzer abgelehnt." schrieb das
        // Modell live (19.11.2026, nuudel) „Ich lege jetzt … an" weiter, samt
        // neu erfundener Termine. Das Präfix bleibt, `respondNode` zitiert es.
        // Eine Begründung ist oft der geänderte Auftrag („lieber um 20 Uhr").
        const nothingRan = ' Der Aufruf wurde NICHT ausgeführt, es ist nichts passiert. ';
        const afterDenial = reason?.trim()
          ? `${nothingRan}Behaupte nichts anderes. Nennt die Begründung andere Angaben, ruf das Werkzeug damit neu auf; sonst antworte darauf.`
          : `${nothingRan}Behaupte nichts anderes und frag kurz, was anders sein soll.`;
        const error = reason?.trim()
          ? `${DENIED_PREFIX} (Begründung: ${reason.trim()}).${afterDenial}`
          : `${DENIED_PREFIX}.${afterDenial}`;
        steps.push({
          toolCallId: call.toolCallId,
          toolName: call.toolName,
          args: call.args,
          result: { error },
          ...(call.serverName ? { serverName: call.serverName } : {}),
        });
        sse.send('tool_step_start', {
          stepId: call.toolCallId,
          toolName: call.toolName,
          args: call.args,
          ...(call.title ? { title: call.title } : {}),
          ...(call.serverName ? { serverName: call.serverName } : {}),
        });
        sse.send('tool_step_result', {
          stepId: call.toolCallId,
          toolName: call.toolName,
          ok: false,
          summary: error,
          result: { error },
        });
      }
      // Nach den entschiedenen Aufrufen, damit deren Schritte vor der
      // Browser-Pause im Verlauf stehen. Das Wiedereinsetzen bricht den Zug ab
      // wie ein frisch gehaltener Aufruf; die Fortsetzung pausiert dann für den
      // Browser. Hat ein freigegebener Aufruf das Gate schon belegt, gewinnt er.
      if (resumeApproval.heldClientTool && !clientToolGate.restore(resumeApproval.heldClientTool)) {
        log.warn(
          `[Freigabe] ${resumeApproval.heldClientTool.toolName} nicht wieder eingesetzt — ein anderer Browser-Aufruf hält schon`
        );
      }
      resumeReplayMessages = buildToolObservationReplay(steps, new Set(Object.keys(wrapped)), {
        sameTurn: true,
        resultBudgetFor: (name) => toolResultBudget(name, toolLabels),
      });
      // Nur im Fehlertext des Schritts überlas das Modell die Begründung und
      // meldete den abgelehnten Termin als eingetragen (27.12.2026).
      const reasons = new Set(resumeApproval.denied.flatMap((d) => d.reason?.trim() || []));
      if (reasons.size > 0) {
        resumeReplayMessages.push({ role: 'user', content: [...reasons].join('\n') });
      }
    }

    // WS-5: "was kann @sally" must be grounded in the server's REAL tools, not
    // the model's imagination.
    const lastUserText = extractTextContent(messages[messages.length - 1]?.content ?? '');
    const mcpCapabilityQuestion = isMcpCapabilityQuestion(lastUserText);
    const { mcpNote, systemNote, connectorCatalogNote } = buildConnectorNotes({
      state: finalState,
      mcpCatalog,
      mcpCapabilityQuestion,
      staleConnectorName,
    });

    // Was das Modell bekommt: Verlauf mit dem Paste in der letzten Nachricht
    // (#5431). Alles darüber liest den Nutzertext aus `messages` — dort ist der
    // Paste kein Teil des Auftrags.
    const turnMessages = withTurnPaste(messages, turnPaste);
    // Rides on the state to the `done` event (persistStage), like usedRecipes:
    // the eval traces tell loop turns from single-pass turns by it.
    finalState.loopMode = 'unified';

    // The loop has no synth phase, so it never sees `renderAll()` — the carried
    // sources would be numbered, chip-backed and completely invisible to the
    // model that writes the answer.
    const carriedNote =
      sourceRegistry.carriedSize > 0
        ? `\n\nQUELLEN AUS FRÜHEREN TURNS DIESES GESPRÄCHS (nummeriert — belege sie mit [N] wie eigene Treffer, behaupte aber NICHT, gerade recherchiert zu haben; sag stattdessen, dass sich die Angaben auf die Recherche von vorhin stützen). Ergebnisse neuer Suchen in diesem Turn zählen ab [${sourceRegistry.carriedSize + 1}] weiter. Schreib diese Liste NICHT ab und hänge kein Quellenverzeichnis an — die Quellen erscheinen unter deiner Antwort von selbst:\n${sourceRegistry.renderAll()}\nDiese Quellen beantworten, was in früheren Turns gefragt war. Prüfe, ob die JETZT gefragte Angabe wirklich darin steht — nicht nur ihr Thema. Fragt die Person nach etwas, das sie nicht enthalten (eine andere Partei, Person, Zahl oder ein anderer Aspekt), schlage es neu nach, statt aus dem Gedächtnis zu antworten.`
        : '';
    // Same predicate the catalog used to decide what to mount — read once here
    // so prompt and toolset can never disagree about whether searching is on.
    const researchBanned = forbidsNewResearch(finalState.lastUserTextNoMentions ?? lastUserText);
    // Editor sidebar, artefact open — toggle off, or toggle on but no edit
    // path this turn. The loop has no synth prompt, so they have to arrive
    // here or the model promises an edit that nothing will make (or hides
    // that editing is off).
    const preLoopEditNotes = buildPreLoopEditNotes(finalState);
    // Das gewählte Notebook, sonst das, mit dem der Thread zuletzt gearbeitet
    // hat, sonst das, an das der Agent gebunden ist — System-Notebook vor
    // eigenem, dieselbe Reihenfolge wie `notebook_quellen` ohne notebookId.
    const promptNotebook = notebookForPrompt(
      finalState.notebookIds?.[0] ??
        finalState.threadNotebookId ??
        boundSystemNotebook(finalState) ??
        boundUserNotebook(finalState),
      finalState.userLocale ?? null
    );
    // The product vocabulary — term names only, so the model recognises a
    // question about the Grünerator itself and decides to look it up. The
    // definitions of named terms ride in systemMessage (respondNode). Only when
    // a lookup tool is mounted.
    const glossaryNote =
      'product_knowledge' in wrapped || 'gruenerator_docs_search' in wrapped
        ? buildGlossaryVocabularyNote()
        : '';
    const pinnedNote = buildPinnedToolNote(finalState.mentionPinnedTool ?? null, wrapped);
    const recipeCatalogBlock = renderRecipeCatalog(recipeCatalog, {
      remaining: recipeRegistry.remaining,
      pinnedTitle: recipeRegistry.pinnedTitle,
      projectRecipeIds: finalState.projectRecipeIds ?? [],
    });
    const toolNames = Object.keys(wrapped);
    const turnNotes = [
      buildTurnToolRules({
        toolNames,
        researchBanned,
        hasCarriedSources: sourceRegistry.carriedSize > 0,
        notebook: promptNotebook,
        notebookChosen: (finalState.notebookIds?.length ?? 0) > 0,
      }),
      pinnedNote,
      mcpNote,
      systemNote,
      connectorCatalogNote,
      preLoopEditNotes,
    ].join('');
    // Die erste Systemnachricht bleibt über die Turns eines Threads byteweise
    // gleich: Der Anbieter rendert die Werkzeug-Schemata direkt dahinter, und ab
    // dem ersten geänderten Zeichen ist der Präfix-Cache für beides verloren.
    // Was vom Turn abhängt, gehört deshalb in `toolTurnContext`, auch der
    // Rezeptkatalog (angeheftetes Rezept, verbleibende Ladungen). Bewusste
    // Ausnahme ist der Recherche-Bann: ohne Suchwerkzeuge ist der Cache ohnehin
    // weg, und der gewöhnliche Block würde eine Suche anordnen.
    const fixedPrompt = `${systemMessage}\n\n${buildToolUsageBlock(budget.maxSteps, researchBanned, toolNames, !!agentConfig.inlineSourceLinks)}${glossaryNote}`;
    const toolSystem = withInstructionHierarchy(
      turnContext ? fixedPrompt : `${fixedPrompt}${turnNotes}${carriedNote}${recipeCatalogBlock}`
    );
    // Die mitgeführten Quellen stehen zuletzt, am nächsten am Gespräch: vor dem
    // Turn-Kontext bekamen dieselben Folgefragen etwas schlechtere Noten
    // (gepaarter Versuch 01.01.2027, 76 Kontexte: −0,11 gegen −0,02 am Ende).
    const toolTurnContext = turnContext
      ? `${turnNotes}\n\n${turnContext}${recipeCatalogBlock}${carriedNote}`.trim()
      : null;
    const { abortSignal, toolBudgetSpent } = createTurnClocks(
      budget,
      reqSignal,
      AbortSignal.any([approvalGate.signal, askGate.signal, clientToolGate.signal]),
      sse.personWait
    );

    // Der Zustand, den die frühere Closure einfach SAH, steht jetzt als
    // ausdrücklicher Kontext da. Lebende Referenzen: `steps` füllt sich noch,
    // während dieser Kontext schon existiert, und der Prompt wird erst danach
    // gebaut.
    const synthContext: SynthPromptContext = {
      state: finalState,
      systemMessage,
      turnContext: turnContext ?? null,
      mcpNote,
      steps,
      tools,
      sourceRegistry,
      recipeRegistry,
      materialNote: seeded.writerNote,
    };

    synthName = resolution.modelName;

    const guaranteeContext = {
      state: finalState,
      messages,
      tools,
      sourceRegistry,
      sse,
      recordStep: (step: PersistedStep) => steps.push(step),
      wrappedTools: wrapped,
      calledToolNames: () => steps.map((s) => s.toolName),
      answerText: () => emitter.text,
      onInfo: (m: string) => log.info(m),
      onWarn: (m: string) => log.warn(m),
    };
    const ensureOwedTools = createEnsureOwedTools(guaranteeContext);

    const lanes = resolveLoopLanes({
      resolution,
      modelId,
      messages: turnMessages,
    });
    synthName = lanes.laneName;

    const reasoningEffort = mistralReasoningOption(resolution.reasoningEffort);
    const promptCacheKey = promptCacheKeyForThread(threadId ?? null);
    const mistralOptions =
      reasoningEffort != null || promptCacheKey != null
        ? {
            ...(reasoningEffort != null && { reasoningEffort }),
            ...(promptCacheKey != null && { promptCacheKey }),
          }
        : null;

    const secondArtifact = createSecondArtifactGate(
      () => finalState,
      () => Object.keys(wrapped)
    );
    const loopResult = await deps.runAgenticLoop({
      model: lanes.model,
      repairModel: lanes.repairModel,
      ...(lanes.fallbackModels.length > 0 && { fallbackModels: lanes.fallbackModels }),
      ...(lanes.repairFallback && { repairFallback: lanes.repairFallback }),
      producedArtifact: () => turnProducedArtifact(finalState),
      onLaneUnhealthy: lanes.onLaneUnhealthy,
      onRepairWriterUnhealthy: lanes.onRepairWriterUnhealthy,
      tools: wrapped,
      toolActivity,
      toolImages,
      toolSystem,
      ...(turnContext ? { turnContext, toolTurnContext } : {}),
      // Wer Termine anlegen oder abstimmen kann; allen anderen kostete es nur Platz.
      ...((finalState.calendarEntitled || finalState.schedulePollsEntitled) && {
        calendarSheet: dayTable(
          berlinDay(new Date()),
          finalState.userLocale === 'de-AT' ? 'de-AT' : 'de-DE'
        ),
      }),
      // Der Katalog ist vollständig montiert; welcher Schritt was davon
      // mitschickt, entscheidet der Umfang (toolScope.ts). Getter, weil ein
      // Lader die Menge mitten im Lauf erweitern kann. Zuletzt fallen die
      // zurückgestellten Werkzeuge eines grossen Konnektors heraus, bis
      // `mcp_werkzeuge_suchen` sie freischaltet (#6445).
      activeTools: (steps) =>
        withoutHiddenMcpTools(
          secondArtifact.tools(steps?.length ?? 0) ?? assembled.toolScope.activeTools(steps),
          Object.keys(wrapped),
          mcpCatalog?.hiddenTools
        ),
      buildRepairSystem: (sources) => buildRepairSystem(sources, synthContext),
      getSourcesBlock: () => sourceRegistry.renderAll(),
      // Read per step because `rezept_laden` fills the registry mid-loop; the
      // repair writer gets the same via buildRepairSystem. Auch die Notiz
      // „Gegenstand ohne Quelle" (#5141) läuft für das Loop-Modell nur hierüber.
      // Ebenso die Notiz über nicht lesbares Material (#5286): der Seed-Replay
      // fehlt ohne montiertes Lesewerkzeug ganz.
      getRecipeBlock: () =>
        recipeRegistry.render() +
        offerNote(finalState, recipeRegistry.mentions) +
        seeded.writerNote +
        (sourceRegistry.size > 0
          ? buildUncoveredTermNote(lastUserText, sourceRegistry.renderAll())
          : ''),
      // The reconstructed tool-call/result history goes in front of the
      // previous answer, where those calls happened (`spliceToolReplay`).
      messages: [...spliceToolReplay(turnMessages, toolReplayMessages), ...resumeReplayMessages],
      // The repair writer runs WITHOUT tools — it gets the plain history. Feeding
      // it the replay made it imitate the tool-call pattern in prose instead of
      // answering (live: the entire answer was "Let's perform web_search.").
      repairMessages: turnMessages,
      ...(lanes.repairSiblingMessages && { repairSiblingMessages: lanes.repairSiblingMessages }),
      maxSteps: budget.maxSteps,
      temperature: agentConfig.params.temperature ?? 0.3,
      // No output cap (OpenWebUI-style): the model window is the backstop.
      // The old 4000-token floor truncated think-lane answers mid-sentence.
      //
      // Thinking in the loop is a Mistral-only switch: the option reaches only
      // Mistral clients. Gemma in the loop never thinks, deliberately —
      // `meliousFetch` pins `reasoning_effort: 'none'`, and #5494 measured no
      // quality gain for 15–25 s per turn (see `ReasoningSetting`). The one
      // exception is `reasoning` below.
      //
      // `promptCacheKey` keeps the thread's turns on one Mistral prompt cache
      // (cached input is billed at 10 %). Ignored by every non-Mistral client.
      ...(mistralOptions != null && { providerOptions: { mistral: mistralOptions } }),
      // The person chose „Gründlich“ or „Maximal“: `meliousFetch` keeps an explicit effort.
      // The thinking stays invisible here (the chat-completions parser does not
      // read `reasoning_content`) and costs about 4 s per step.
      ...(finalState.reasoningPreference === resolution.reasoningEffort &&
        resolution.reasoningEffort !== 'off' && {
          reasoning: resolution.reasoningEffort === 'max' ? ('high' as const) : ('medium' as const),
        }),
      abortSignal,
      ensureOwedTools,
      forceFinish: () =>
        // The turn budget lands HERE rather than on the abort signal: spending
        // it must end the tool work, not the sentence being written — one
        // stream holds tools and text, so a hard timeout could only cut prose.
        toolBudgetSpent() ||
        ((finalState.generatedImage != null ||
          (finalState.sharepicVariants?.length ?? 0) > 0 ||
          finalState.createdDocument != null ||
          finalState.createdBoard != null) &&
          // Nach dem ersten Artefakt ein Schritt für ein zweites (#5957, secondArtifact.ts).
          !secondArtifact.open()),
      onText: (delta) => emitter.pushAnswer(delta),
      onReasoning: (delta) => sse.send('reasoning_delta', { text: delta }),
      validateAnswer: createAnswerValidator(),
      suspended: () =>
        (approvalGate?.hasPending() ?? false) ||
        (askGate?.hasPending() ?? false) ||
        (clientToolGate?.hasPending() ?? false),
      ...(wrapUpRequested && { wrapUpRequested }),
    });
    answerReplaced = loopResult.replacement ?? null;

    if (loopResult.replacement != null) {
      // The answer on the wire was replaced. Same channel the citation clamp
      // uses: `completion` swaps the streamed deltas for the corrected text,
      // and the recorded offsets (which index into the discarded stream) are
      // dropped.
      emitter.setText(loopResult.text);
      for (const s of steps) delete s.textOffset;
      sse.send('completion', { text: emitter.text, citations: sourceRegistry.getCitations() });
    }

    // An answer written before its edit landed says what came of it.
    const editTail = editOutcomeAfterPreamble(finalState, steps, emitter.text);
    if (editTail) emitter.appendAndStream(`\n\n${editTail}`);

    // Edit + compound-generation guarantees run inside ensureOwedTools (loopEngine
    // calls it post-stream), so no post-loop net is needed here.

    if (emitter.text.trim().length === 0) {
      // An edit that succeeded but left the model silent must NOT surface the
      // generic "no answer" error (observed live: 5 slides created, chat said
      // "keine Antwort gefunden"). Confirm the edit instead.
      // Replacement text invalidates offsets recorded against the streamed
      // (whitespace-only) text — drop them so reload keeps cards-first.
      for (const s of steps) delete s.textOffset;
      if (finalState.editorEditsSummary) {
        // The doc surface DISPATCHES its edit (editorTools, strategy
        // 'dispatch'): BlockNote turns it into suggestion marks the person
        // still has to accept. "Erledigt" would be the one claim the server
        // cannot make — nothing acknowledges the apply, and the change is not
        // in the document until someone says so.
        // The pdf surface fills fields the person still checks in the editor.
        const filled = finalState.editorFieldFillCount ?? 0;
        emitter.replaceAndStream(
          finalState.editToolSurface === 'doc'
            ? `${finalState.editorEditsSummary} — die Änderung erscheint als Vorschlag im Dokument, den du annehmen oder verwerfen kannst.`
            : finalState.editToolSurface === 'pdf'
              ? `Ich habe ${filled === 1 ? '1 Feld' : `${filled} Felder`} für das PDF vorgeschlagen – sie stehen im Editor zur Prüfung bereit.`
              : `Erledigt — ${finalState.editorEditsSummary}.`
        );
      } else if (!loopResult.wrappedUp) {
        degraded = 'no_answer';
        emitter.replaceAndStream(
          'Ich konnte dazu leider keine passende Antwort finden. Magst du deine Frage anders formulieren?'
        );
      }
    }

    if (loopResult.wrappedUp) {
      log.info(`[Agentic] ended after ${steps.length} step(s) — the next message is waiting`);
      if (emitter.text.trim().length === 0) emitter.replaceAndStream(WRAP_UP_NOTE);
      else emitter.appendAndStream(`\n\n${WRAP_UP_NOTE}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const aborted =
      err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    // Eine Pause ist kein Abbruch: weder Entschuldigungstext noch „abgebrochen"-
    // Zusatz. Der Teiltext bleibt, wie er ist, und wird unten mitgegeben.
    if (
      err instanceof TurnSuspendedError ||
      approvalGate?.hasPending() ||
      askGate?.hasPending() ||
      clientToolGate?.hasPending()
    ) {
      log.info(
        askGate?.hasPending()
          ? '[Agentic] Zug pausiert — Rückfrage an die Nutzer*in offen'
          : clientToolGate?.hasPending()
            ? `[Agentic] Zug pausiert — Browser führt ${clientToolGate.pending()?.clientToolName ?? 'ein Werkzeug'} aus`
            : `[Agentic] Zug pausiert — ${approvalGate?.pending().length ?? 0} Freigabe(n) offen`
      );
    } else {
      log.warn(`[Agentic] loop ${aborted ? 'stopped (budget/abort)' : 'failed'}: ${msg}`);
      const outcome = resolveAbortOutcome({ text: emitter.text, aborted });
      // NUR wenn der Ausgang die Antwort wirklich ersetzt/markiert: ein
      // genuiner Fehler NACH fertig gestreamter Antwort (outcome == null,
      // z. B. ein werfender Artefakt-Hook) lässt eine vollständige, richtige
      // Antwort stehen — ein headless Aufrufer würde sie sonst wegwerfen.
      if (outcome != null) degraded = aborted ? 'aborted' : 'failed';
      if (outcome?.mode === 'replace') {
        for (const s of steps) delete s.textOffset;
        emitter.replaceAndStream(outcome.delta);
      } else if (outcome?.mode === 'append') {
        // The half answer stays — it is real work and dropping it helps nobody —
        // but it must not PASS as a finished one. APPEND, never replace: recorded
        // textOffsets index into the prefix and stay valid this way.
        emitter.appendAndStream(outcome.delta);
      }
    }
  } finally {
    clientToolGate?.close();
    if (mcpCatalog) await mcpCatalog.close();
  }

  // Vor jeder Nachbearbeitung: ein pausierter Zug hat keine fertige Antwort, an
  // der eine Zitat-Klammer, eine PDF-Notiz oder der „keine Antwort"-Rückfall
  // etwas zu korrigieren hätten. Die Teilantwort geht unverändert weiter.
  //
  // Die Rückfrage GEWINNT gegen die Freigabe, wenn Geschwister-Aufrufe beide
  // Gates im selben Step getroffen haben: die Antwort auf die Frage entscheidet
  // erst, ob der zurückgehaltene Aufruf überhaupt gewollt ist — die Fortsetzung
  // versucht ihn erneut, und DANN hält ihn das Freigabe-Gate.
  const pendingAsk = askGate?.pending() ?? null;
  if (pendingAsk) {
    costLedger.log();
    return {
      fullText: emitter.text,
      steps,
      citations: sourceRegistry.getCitations(),
      sources: sourceRegistry.getResults(MAX_SOURCES, emitter.text),
      modelName: resolution?.modelName ?? agentConfig.model,
      pendingAsk,
    };
  }
  // Die Freigabe GEWINNT gegen einen gehaltenen Browser-Aufruf: ihre Karte hat
  // die Person noch nicht gesehen. Der Browser-Aufruf hatte das Gate aber schon
  // passiert — er reist als `heldClientTool` mit, statt beim Neuaufruf ein
  // zweites Mal gefragt zu werden (#5044).
  const pendingClientTool = clientToolGate?.pending() ?? null;
  if (pendingClientTool && !approvalGate?.hasPending()) {
    costLedger.log();
    return {
      fullText: emitter.text,
      steps,
      citations: sourceRegistry.getCitations(),
      sources: sourceRegistry.getResults(MAX_SOURCES, emitter.text),
      modelName: resolution?.modelName ?? agentConfig.model,
      pendingClientTool,
    };
  }
  if (approvalGate?.hasPending()) {
    costLedger.log();
    return {
      fullText: emitter.text,
      steps,
      citations: sourceRegistry.getCitations(),
      sources: sourceRegistry.getResults(MAX_SOURCES, emitter.text),
      modelName: resolution?.modelName ?? agentConfig.model,
      pendingApproval: approvalGate.pending(),
      ...(pendingClientTool ? { heldClientTool: pendingClientTool } : {}),
    };
  }

  // Accessibility findings the answer swallowed. Appended, never substituted:
  // the answer stays whatever the model wrote, it just cannot leave the defect
  // out. Runs before the citation clamp so the note is part of the text the
  // `completion` event may replace.
  const pdfNote = pdfProblemNote(steps, emitter.text);
  if (pdfNote) {
    log.info('[Agentic] PDF self-check problems not mentioned by the answer — appending them');
    emitter.appendAndStream(pdfNote);
  }

  // Im Team-Chat erstellt, aber privat geblieben: auch das darf nicht am Modell hängen.
  for (const created of [finalState.createdDocument, finalState.createdBoard]) {
    const shareNote = projectShareNoteText(created, emitter.text);
    if (shareNote) emitter.appendAndStream(shareNote);
  }

  const isFirstTurn = !params.messages.some((message) => message.role === 'assistant');
  const earlierSteps = toolHistory?.toolSteps(200) ?? (isFirstTurn ? [] : null);
  const finalized = finalizeAnswerText({
    text: emitter.text,
    sourceCount: sourceRegistry.size,
    stepCount: steps.length,
    memoryRan: steps.some((step) => step.toolName === 'memory' && step.ok !== false),
    editedArtifacts: editedArtifactKinds(steps, finalState),
    guardedArtifacts: guardedArtifactKinds(finalState),
    unexecuted: unexecutedWrites(
      steps,
      finalState.calendarEntitled ? earlierSteps : null,
      isReadOnlyTool
    ),
    createdArtifact:
      (finalState.sharepicVariants?.length ?? 0) > 0 ||
      finalState.generatedImage != null ||
      finalState.createdDocument != null ||
      finalState.createdBoard != null,
    seenTexts: [
      // A name the user typed themselves is not one the model invented.
      finalState.lastUserTextNoMentions ?? '',
      sourceRegistry.renderAll(),
      finalState.attachmentContext ?? '',
      finalState.currentDocument?.title ?? '',
    ],
    knownArtifactRefs: knownArtifactRefs(finalState),
  });
  for (const warning of finalized.warnings) log.warn(warning);
  // Assigned unconditionally: a stripped artefact delivery changes the answer
  // WITHOUT earning a `completion` — the removal is silent, the text still has
  // to be the one that gets persisted.
  emitter.setText(finalized.text);
  if (finalized.replaced) {
    // Offset-drift protection: the clamp rewrote the answer text, so every
    // recorded textOffset now points into a stale position. Drop them — reload
    // then falls back to the cards-first layout instead of mis-interleaving.
    for (const s of steps) delete s.textOffset;
    sse.send('completion', { text: emitter.text, citations: sourceRegistry.getCitations() });
  }

  if (loadedRecipeRegistry?.size) finalState.usedRecipes = appliedRecipes();
  // A turn that pauses for approval above does not reach this line, so its
  // grant card lives only in the stream. That is acceptable: the drift stays
  // pending and the next turn on this server shows the card again.
  if (mcpCatalog?.toolGrants?.length) finalState.toolGrants = [...mcpCatalog.toolGrants];

  logTurnSummary({
    modelName: resolution?.modelName ?? agentConfig.model,
    synthName,
    intent: finalState.intent,
    steps,
    sourceCount: sourceRegistry.size,
    carriedCount: sourceRegistry.carriedSize,
    answerChars: emitter.text.length,
    answerReplaced,
    mcpMountMs,
    toolScope: toolScope && {
      enforced: toolScope.enforced,
      deferred: toolScope.deferredToolNames().length,
      misses: toolScope.misses(steps.map((s) => s.toolName)),
    },
    onInfo: (m) => log.info(m),
  });
  costLedger.log();

  return {
    fullText: emitter.text,
    steps,
    citations: sourceRegistry.getCitations(),
    // MAX_SOURCES, not 10: this is what gets persisted and what a later turn
    // rehydrates. Capping here below the loop's own gathering budget silently
    // threw away half the research of a thorough turn.
    sources: sourceRegistry.getResults(MAX_SOURCES, emitter.text),
    modelName: resolution?.modelName ?? agentConfig.model,
    ...(degraded != null ? { degraded } : {}),
  };
}

// Re-exported so the router can type the resolution without a second import path.
export type { ResolvedModelTuple };
