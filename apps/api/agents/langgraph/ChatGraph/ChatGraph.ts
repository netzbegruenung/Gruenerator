/**
 * ChatGraph — state initialisation for the chat pipeline.
 *
 * This file used to also define a compiled LangGraph (`chatGraph`), its state
 * annotation and its routing functions. All of it was dead: `chatGraph.invoke()`
 * had ZERO production callers, because the routers hand-sequence the node
 * functions themselves (see `routes/chat/chatGraphContractRouter.ts` and
 * `routes/chat/services/intentExecutionService.ts`).
 *
 * The proof it never ran: its `ChatStateAnnotation` had drifted ~25 fields
 * behind the live `ChatGraphState` in `./types.ts`. Had the graph executed, it
 * would have dropped those fields at every transition.
 *
 * What remains is the part the live code actually uses: `initializeChatState`,
 * consumed by `routes/chat/services/streamContext.ts` and
 * `routes/boards/agentFlow/generate.ts`. It now returns `ChatGraphState`
 * directly instead of the annotation-derived type.
 */

import { resolveSharepicSizes } from '@gruenerator/contracts';
import { LANDESVERBAENDE, resolveSkillMention } from '@gruenerator/shared/agents';

import {
  isNotebookImplicitlySearchable,
  isUserNotebookId,
  resolveNotebookCollections,
  resolveUserNotebookDocumentIds,
} from '../../../config/notebookCollectionMap.js';
import {
  getAgent,
  getAgentForUser,
  getDefaultAgentId,
} from '../../../routes/chat/agents/agentLoader.js';
import {
  applyAgentToolWhitelist,
  shouldApplyAgentToolWhitelist,
} from '../../../routes/chat/agents/agentToolWhitelist.js';
import { recipePipelineAgentId } from '../../../routes/chat/agents/pipelines/index.js';
import { createLogger } from '../../../utils/logger.js';

import type { ChatGraphInput, ChatGraphState, SearchIntent } from './types.js';

const log = createLogger('ChatGraph');

export async function initializeChatState(input: ChatGraphInput): Promise<ChatGraphState> {
  const agentId = input.agentId || getDefaultAgentId();
  // User-created agents (`user_agents`) and custom-generator agents (`cg-*`) are
  // keyed by userId, so resolve through the user-aware loader when we have one.
  // Without a userId (tests, non-HTTP callers) only system agents resolve.
  let agentConfig = input.userId
    ? await getAgentForUser(agentId, input.userId)
    : await getAgent(agentId);

  if (!agentConfig) {
    throw new Error(`Agent not found: ${input.agentId}`);
  }

  // A transfer recipe (Einfache/Leichte Sprache) brings its whole agent: its
  // turn is a chain of steps with separate contexts (`pipelines/`), which no
  // recipe text can express. Routing, model choice, persona and the chain all
  // key on the agent identifier, so taking the agent over is what makes the
  // pinned recipe behave exactly like the agent did. Same gate as the scoping
  // below: an explicitly selected non-default agent always wins.
  const pipelineAgentId = recipePipelineAgentId(agentId, input.activeSkillMention);
  const pipelineAgent = pipelineAgentId ? await getAgent(pipelineAgentId) : undefined;
  if (pipelineAgent) {
    agentConfig = pipelineAgent;
    log.info(`[ChatGraph] Rezept ${input.activeSkillMention} übernimmt Agent ${pipelineAgentId}`);
  }

  // Skill mentions carry the identifier of their owning agent (e.g.
  // /presse-berlin → gruenerator-oeffentlichkeitsarbeit-berlin). On the
  // default agent, adopt that agent's scoping (defaultFilter +
  // toolRestrictions) so search_documents and pressemitteilung_examples are
  // pinned to the matching Landesverband. The skill body carries the voice;
  // model, provider and systemRole of the active agent stay untouched, and an
  // explicitly selected non-default agent always wins.
  //
  // The recipe also brings its owner's notebooks: since 11/2026 recipes stand
  // in front of their agents (LV recipes in #6005, the rest in #6122), and
  // without them `@presse-bayern-partei` on the universal agent searched
  // `deutschland` while the Bayern agent searched Bayern, and `@wahlpruefstein`
  // lost the federal programme notebooks.
  const scopeNotebookIds: string[] = [];
  if (input.activeSkillMention && agentId === getDefaultAgentId()) {
    const skillAgentId = resolveSkillMention(input.activeSkillMention);
    if (skillAgentId && skillAgentId !== agentConfig.identifier) {
      const skillAgent = await getAgent(skillAgentId);
      if (skillAgent && (skillAgent.defaultFilter != null || skillAgent.toolRestrictions != null)) {
        agentConfig = {
          ...agentConfig,
          ...(skillAgent.defaultFilter != null && { defaultFilter: skillAgent.defaultFilter }),
          ...(skillAgent.toolRestrictions != null && {
            toolRestrictions: skillAgent.toolRestrictions,
          }),
        };
        log.info(
          `[ChatGraph] Skill ${input.activeSkillMention} adopted scoping from agent ${skillAgentId}`
        );
      }
      if (skillAgent) scopeNotebookIds.push(...(skillAgent.defaultNotebookIds ?? []));
    }
  }

  // The Landesverband the project is set up for (`groups.landesverband`) binds
  // its notebook like an LV agent does — a project "für den LV Bayern" searches
  // Bayern without an @. The example scope follows from the notebook
  // (`resolveExamplesLvScope`'s collection fallback), the recipe variant from
  // `preferredLvRecipeMention`.
  const projectLv = input.projectLandesverband
    ? LANDESVERBAENDE.find((lv) => lv.id === input.projectLandesverband)
    : undefined;
  if (projectLv) scopeNotebookIds.push(projectLv.notebookId);

  // [agent-trace] Prove what the backend actually resolved for this turn — the
  // running shared package can be stale (dist vs source), so log the resolved
  // identifier alongside the LV-relevant config that drives PM/example scoping.
  log.info(
    `[ChatGraph][agent-trace] requested="${input.agentId ?? '(none)'}" resolved="${agentConfig.identifier}" ` +
      `systemRole=${agentConfig.systemRole ? `${agentConfig.systemRole.length}chars "${agentConfig.systemRole.slice(0, 60).replace(/\s+/g, ' ')}…"` : 'MISSING'} ` +
      `defaultFilter=${JSON.stringify(agentConfig.defaultFilter ?? null)} ` +
      `examplesLvScope=${JSON.stringify(agentConfig.toolRestrictions?.examplesLvScope ?? null)}`
  );

  // Default notebook scoping: the agent's bound notebooks (server-authoritative,
  // read from the loaded agent record) UNIONed with the user's single composer
  // pick (`input.defaultNotebookId`, always a system slug here — user-UUID picks
  // arrive pre-resolved as `defaultNotebookDocumentIds` from streamContext).
  // System slugs → collections; user-UUID notebooks → ownership-checked doc IDs.
  // @notebook mentions (`notebookCollectionIds`) still hard-override these downstream.
  // Both halves are *default* scoping: they widen every turn without the turn
  // having asked, so they go through the implicit gate. A notebook this instance
  // hides therefore never becomes an ambient source — only an explicit @mention
  // (see `streamContext.ts`) can still reach it.
  // The notebooks shared into the thread's project are bound the same way as an
  // agent's: same gate for system slugs, same access check for user notebooks.
  const agentNotebookIds = [
    ...new Set([
      ...(agentConfig.defaultNotebookIds ?? []),
      ...scopeNotebookIds,
      ...(input.projectNotebookIds ?? []),
    ]),
  ];
  const defaultNotebookSlugs = [
    ...agentNotebookIds.filter(isNotebookImplicitlySearchable),
    ...(input.defaultNotebookId && isNotebookImplicitlySearchable(input.defaultNotebookId)
      ? [input.defaultNotebookId]
      : []),
  ];
  const agentUserNotebookUuids = agentNotebookIds.filter(isUserNotebookId);
  const { documentIds: agentNotebookDocumentIds, documentNotebookIds: agentDocumentNotebookIds } =
    agentUserNotebookUuids.length > 0 && input.userId
      ? await resolveUserNotebookDocumentIds(input.userId, agentUserNotebookUuids)
      : { documentIds: [], documentNotebookIds: {} };

  // The request record carries the composer toggles; a user-created agent's
  // `enabledTools` array narrows it here (explicit `false` per unchosen picker
  // key — the gates read `!== false`). Computed AFTER the skill-mention block
  // so it sees the final agentConfig. See agentToolWhitelist.ts / #3299.
  const requestedTools = input.enabledTools || {
    search: true,
    web: true,
    person: true,
    examples: true,
    research: true,
    image: true,
  };
  const enabledTools = shouldApplyAgentToolWhitelist(agentConfig)
    ? applyAgentToolWhitelist(agentConfig, requestedTools)
    : requestedTools;

  return {
    // Input
    messages: input.messages,
    threadId: input.threadId || null,
    agentConfig,
    enabledTools,
    userLocale: input.userLocale || 'de-DE',
    clientPlatform: input.clientPlatform || 'web',
    visualBlocks: input.visualBlocks ?? [],
    sharepicSizes: input.sharepicSizes ?? resolveSharepicSizes(null),
    lastToolContext: null,

    // Attachment context
    attachmentContext: input.attachmentContext || null,
    turnMaterial: input.turnMaterial ?? [],
    imageAttachments: input.imageAttachments || [],
    threadAttachments: input.threadAttachments || [],
    hasTabularAttachment: input.hasTabularAttachment ?? false,
    hasSheetFile: input.hasSheetFile ?? false,
    cloudConnectionCount: input.cloudConnectionCount ?? 0,
    atlassianConnections: input.atlassianConnections ?? { jira: false, confluence: false },
    pdfFormAttachments: input.pdfFormAttachments || [],
    turnTabularTexts: input.turnTabularTexts ?? [],
    clientCanRunPython: input.clientCanRunPython ?? false,
    clientCanUseTabularTool: input.clientCanUseTabularTool ?? false,
    clientCanRenderSharepic: input.clientCanRenderSharepic ?? false,
    computerUse: input.computerUse,

    // Notebook scoping
    notebookIds: input.notebookIds || [],
    notebookCollectionIds: input.notebookIds ? resolveNotebookCollections(input.notebookIds) : [],
    notebookDocumentIds: input.notebookDocumentIds ?? [],

    // Default notebook scoping: agent's bound notebooks + composer pick (above).
    defaultNotebookCollectionIds: resolveNotebookCollections(defaultNotebookSlugs),
    defaultNotebookDocumentIds: [
      ...new Set([...(input.defaultNotebookDocumentIds ?? []), ...agentNotebookDocumentIds]),
    ],
    documentNotebookIds: { ...agentDocumentNotebookIds, ...input.documentNotebookIds },

    // Document scoping (from @datei mentions)
    documentIds: input.documentIds || [],

    // Document chat scoping (from @dokumentchat multi-select)
    documentChatIds: input.documentChatIds || [],
    documentChatLabels: input.documentChatLabels ?? {},

    // Board context (from @board mentions, populated by controller)
    boardIds: input.boardIds || [],
    boardContext: null,

    // Sheet context (from @sheet mentions, populated by controller)
    sheetIds: input.sheetIds || [],
    sheetContext: null,
    sheetEditId: null,

    // Collaborative document context (from @doc mentions, populated by controller)
    docMentionIds: input.docMentionIds || [],
    documentMentionContext: null,

    // Vom Router gesetzt, wenn dieser Turn einem Pipeline-Agenten gehört.
    pipelineSourceText: null,

    // Wolke (Nextcloud) file refs (from @wolke mentionable, validated by controller)
    wolkeFiles: input.wolkeFiles || [],

    // Connected-account (Nango) file refs (from @connect mentionable)
    connectFiles: input.connectFiles || [],
    cloudFilesCarriedOnly: input.cloudFilesCarriedOnly ?? false,

    // Notebook documents from the reader (authorized by streamContext)
    notebookSources: input.notebookSources ?? [],
    notebookSourcesCarriedOnly: input.notebookSourcesCarriedOnly ?? false,
    carriedWebpageUrls: input.carriedWebpageUrls ?? [],

    // URLs attached via @link mentionable (unioned into detectedUrls by classifier)
    attachedWebpageUrls: input.attachedWebpageUrls || [],

    // Current open document (docs editor surface)
    currentDocument: input.currentDocument || null,

    // Live board (boards editor surface)
    currentBoard: input.currentBoard || null,

    // Live canvas (sharepic studio sidebar)
    currentCanvas: input.currentCanvas || null,

    // Open chat sharepic card (Sharepic-Modus)
    currentSharepic: input.currentSharepic || null,
    sharepicVorlageId: input.sharepicVorlageId || null,

    // Custom system prompt (from thread or user settings)
    customSystemPrompt: input.customSystemPrompt || null,
    roleBausteinActive: input.roleBausteinActive === true,
    userRoles: input.userRoles ?? [],
    activeRole: input.activeRole ?? null,
    projectLandesverband: input.projectLandesverband ?? null,

    // Active skill (drives platform-specific prompt fragment in respondNode)
    activeSkillMention: input.activeSkillMention || null,
    reasoningPreference: input.reasoningPreference ?? null,
    methodSkillMentions: input.methodSkillMentions ?? [],
    // Die Zeile dazu, falls die Oberfläche eine id mitschickt — sie schlägt die
    // Mention im Nachschlag (`resolveRecipeBody`).
    activeRecipeId: input.activeRecipeId || null,

    // User profile instructions (from profiles.custom_prompt)
    userInstructions: input.userInstructions || null,
    projectInstructions: input.projectInstructions ?? null,
    projectDocs: input.projectDocs ?? null,
    projectTaskBoard: input.projectTaskBoard ?? null,
    friendContext: input.friendContext ?? null,
    project: input.project ?? null,
    projectRecipeIds: input.projectRecipeIds ?? [],
    projectRecipesExclusive: input.projectRecipesExclusive === true,

    // Memory context (will be set by controller before graph execution)
    memoryContext: null,
    memories: null,
    memoryEnabled: false,
    scheduledTasksEnabled: false,
    memoryRetrieveTimeMs: 0,

    // Chat history context (will be set by controller when classifier detects past conversation reference)
    chatHistoryContext: null,

    // Compound query detection (will be set by classifier node)
    isCompound: false,
    gatherSources: [],

    // Multi-document chat (will be set by classifier node)
    documentSources: [],
    perSourceResults: {},
    synthesisMode: null,

    // Classification (will be set by classifier node).
    // Stays `direct` and does NOT follow the residual to `agentic`: this is the
    // value a turn carries if classification never ran at all, and the inert
    // no-tool verdict is the right thing to fail into. `agentic` here would put
    // an unclassified turn into the tool loop.
    intent: 'direct' as SearchIntent,
    secondaryIntent: null,
    searchSources: [],
    searchQuery: null,
    subQueries: null,
    detectedUrls: [],
    reasoning: '',
    hasTemporal: false,
    complexity: 'moderate' as const,
    explicitDeepRequest: false,
    contentType: null,
    documentSubtype: null,
    targetGroupName: null,
    creationTopic: null,
    needsClarification: false,
    clarificationQuestion: null,
    clarificationOptions: null,
    detectedFilters: null,

    // Research brief (will be set by briefGenerator node for complex research)
    researchBrief: null,
    examplesResult: null,

    // Search results (will be set by search node)
    searchResults: [],
    citations: [],
    searchCount: 0,
    maxSearches: 2,

    // Quality gate
    qualityScore: 0,
    qualityAssessmentTimeMs: 0,

    // Reliability flags & structured error log
    searchErrors: [],
    degradationNotes: [],
    briefGenerationFailed: false,
    rerankFailed: false,
    topRerankScore: null,

    // Image generation (will be set by image node)
    imagePrompt: null,
    imageStyle: null,
    imageEditStyle: null,
    generatedImage: null,
    imageTimeMs: 0,
    imageEditDescriptions: null,

    // Document summarization (will be set by summarizeNode)
    summaryContext: null,
    summaryTimeMs: 0,

    // Chart generation (will be set by chart node)
    chartData: null,

    // Deterministic computation: seeded from a client-side spreadsheet result
    // when present (follow-up turns), otherwise set by computeNode.
    computedResult: input.computedResult ?? null,
    computedResultTimeMs: 0,

    // Response (will be set by respond node)
    responseText: '',
    streamingStarted: false,

    // Context window awareness
    contextWindowTokens: input.contextWindowTokens || 128000,

    // Metadata
    startTime: Date.now(),
    classificationTimeMs: 0,
    searchTimeMs: 0,
    rerankTimeMs: 0,
    searchedCollections: [],
    responseTimeMs: 0,
    error: null,
  };
}
