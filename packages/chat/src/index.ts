// Unified Message Metadata
export {
  type ChatMessageMetadata,
  type ConfirmActionData,
  type ConfirmActionType,
  type DocumentCreatedData,
} from './types/messageMetadata';

// Confirm/reject flow for chat-proposed actions (shared POST; platform cards render around it)
export { RenameDialog } from './components/thread/RenameThreadDialog';
export { MORE_TRIGGER_CLASS } from './components/thread/RowEnd';
export { buildRecentEntries, type RecentEntry } from './lib/recentEntries';
export { useRecentsFilterStore } from './stores/recentsFilterStore';
export { confirmChatAction, type ConfirmActionOutcome } from './lib/confirmAction';
export { SITE_FORM_DESIGN_NAMES } from './components/tool-ui/SiteFormChoiceCard';
export {
  CreatedSitePreviewContext,
  SiteFormPreviewContext,
} from './context/SiteFormPreviewContext';

// Alt text of one carousel slide, and the sharepic placeholder bloom as data;
// both barrels export them so web and app read the same values.
export { slideAltText } from './lib/slideAltText';
export {
  BLOOM_COLORS,
  BLOOM_FLOWERS,
  BLOOM_TINT,
  BLOOM_VIEWBOX,
  DRAW_BEZIER,
  TINT_DELAY_S,
  TINT_DURATION_S,
  TINT_OPACITY,
  WILT_S,
  bloomElapsedMs,
  type BloomFlower,
} from './lib/sharepicBloom';
export {
  countOpenConfirmCards,
  useConfirmActionStore,
  useConfirmCard,
  type ConfirmCardStatus,
  type ConfirmOutcomeHandler,
} from './stores/confirmActionStore';

// Chat Surface Context (per-surface agent/mode/model state)
export {
  ChatSurfaceProvider,
  createChatSurfaceStore,
  useChatSurfaceContext,
  type ChatSurfaceDefaults,
  type ChatSurfaceState,
  type ChatSurfaceStore,
} from './context/ChatSurfaceContext';
export {
  useScopedAgentId,
  useScopedThreadMode,
  useScopedSearchMode,
  useScopedSelectedModel,
  useScopedSelectedNotebookId,
  useScopedCustomSystemPrompt,
  useScopedCustomRoleName,
  useScopedSetSelectedAgent,
  useScopedSetThreadMode,
  useScopedSetSearchMode,
  useScopedSetSelectedModel,
  useScopedSetSelectedNotebook,
  useScopedSetCustomSystemPrompt,
  useScopedSetCustomRoleName,
  getScopedSnapshot,
} from './lib/useScopedAgentState';
export {
  AUTO_MODEL_ID,
  AUTO_MODEL_OPTION,
  resolveAutoModel,
  type AutoModelId,
  type AutoResolverContext,
  type SelectedModel,
} from './lib/resolveAutoModel';

// Composer controls — shared source of truth for the chat composer's modes/tools/labels/icons
export {
  COMPOSER_MODES,
  COMPOSER_MODES_TITLE,
  COMPOSER_TOOLS,
  composerModeDef,
  enabledModelIdsFromPreferences,
  SEARCH_DEPTHS,
  showsSearchDepth,
  visibleComposerModels,
  type ComposerModeDef,
  type ComposerIconKey,
  type ComposerToolDef,
  type ComposerToolIconKey,
  type SearchDepthDef,
  type SearchDepthIconKey,
} from './lib/composerControls';
export {
  MODEL_ANIMALS,
  animalForModel,
  animalSvgXml,
  visibleModelAnimals,
  type ModelAnimal,
  type ModelAnimalFigure,
  type ModelAnimalId,
} from './lib/modelAnimals';
export {
  REASONING_LEVELS,
  reasoningForModel,
  type ReasoningLevel,
  type SavedModelSettings,
} from './lib/reasoningLevels';

// Notebook retrieval depth — shared registry for the notebook page's tier control
export {
  NOTEBOOK_DEPTHS,
  DEFAULT_NOTEBOOK_DEPTH,
  notebookDepthDef,
  visibleNotebookDepths,
  type NotebookDepthDef,
  type NotebookDepthIconKey,
} from './lib/notebookDepth';
export {
  DEFAULT_NOTEBOOK_SOURCE_TIER,
  SOURCE_TIER_LABEL,
  supportsSourceTier,
} from './lib/notebookSourceTier';

// Notebook composer modes — Magic Search and Manuell on the start pages
export {
  DEFAULT_NOTEBOOK_COMPOSER_MODE,
  NOTEBOOK_COMPOSER_MODES,
  notebookComposerModeDef,
  detectMagicIntent,
  composerSubmitAction,
  type MagicIntent,
  type NotebookComposerMode,
  type NotebookComposerModeDef,
} from './lib/notebookAnswerMode';

// Context & API Client
export {
  chatFetch,
  chatApiClient,
  createChatApiClient,
  type ChatApiClient,
} from './context/ChatContext';

// Config Store
export {
  useChatConfigStore,
  useChatFetch,
  useChatEndpoints,
  type ArtifactShareTarget,
  type ChatConfig,
  type ChatVoice,
  type ChatVoiceThread,
  type ResolvedEndpoints,
  type ChatRequestContext,
  type ChatRequestContextProvider,
  type DocumentEditTriggerPayload,
  type DocumentEditTriggerHandler,
  type NotifyKind,
} from './stores/chatConfigStore';

// Runtime
export {
  GrueneratorChatProvider,
  holdChatRuntime,
  preloadChatRuntime,
} from './runtime/GrueneratorChatProvider';
export { useChatRuntimeReady } from './context/ChatRuntimeReadyContext';
export {
  convertNotebookLoadedMessages,
  convertToThreadMessageLike,
  type LoadedMessage,
} from './runtime/threadMessageConversion';
export {
  insertSavedMessage,
  reloadSavedThread,
  type VoiceSyncThread,
} from './runtime/voiceThreadSync';
export { GrueneratorAttachmentAdapter } from './runtime/GrueneratorAttachmentAdapter';
export type { ComputerUseBridge } from './runtime/computerUseBridge';
export { useComputerUseStore } from './stores/computerUseStore';
export {
  createGrueneratorModelAdapter,
  resumeChatTurn,
  type GrueneratorMessageMetadata,
  type GrueneratorAdapterConfig,
  type GrueneratorAdapterCallbacks,
} from './runtime/GrueneratorModelAdapter';
export {
  applyToolStepResult,
  buildToolStepCard,
  toolStepResultMessage,
  toolStepTitle,
  type ToolStepResultData,
  type ToolStepStartData,
} from './runtime/GrueneratorModelAdapter/toolStepCards';
export {
  createGrueneratorThreadListAdapter,
  getThreadType,
  getNotebookCollectionIds,
  getThreadSlugSuffix,
  getThreadAgentId,
  getThreadAccessType,
  isThreadReadOnly,
  isThreadTeamChat,
  isThreadCollaborative,
  isThreadTemporary,
  markThreadKept,
  markThreadTeamShared,
  setThreadGroupId,
  subscribeThreadTags,
  threadHasSharepic,
  resolveThreadBySlugSuffix,
  type ExternalThreadEntry,
} from './runtime/GrueneratorThreadListAdapter';
export { requestSavedThreadReload } from './runtime/savedThreadReload';
export { markMemoryUpdated } from './stores/memoryUpdateStore';
export { requestThreadListReload, subscribeThreadListReload } from './runtime/threadListReload';
export { mayReplaceTurn } from './hooks/mayReplaceTurn';
export { buildThreadPath } from './lib/threadPath';
export { useFriendOpened } from './hooks/useFriendOpened';
export { requestFriendVisit, requestFriendVisitNow, useFriendVisit } from './hooks/useFriendVisit';

// External Thread Context
export { ExternalThreadProvider, useExternalThread } from './context/ExternalThreadContext';

// Chat Collaboration (presence, typing) — surface-scoped, e.g. for docs editor
export {
  ChatCollaborationProvider,
  useChatCollaborationContext,
} from './context/ChatCollaborationContext';
export { useChatCollaboration } from './hooks/useChatCollaboration';

// Editor Assistant — shared host for embedded editor chat sidebars
// (docs / sheets / presentations / boards / canvas).
export {
  EditorAssistantProvider,
  EditorChatPanel,
  useEditorAssistant,
  usePeerMessageSync,
  deriveGateState,
  shouldImportHistory,
  isReady as isEditorAssistantReady,
  type EditorAssistantProviderProps,
  type EditorAssistantState,
  type EditorSurfaceAdapter,
  type EditorSurfaceKind,
  type EditorToolConfig,
  type EditorRegistrationCtx,
} from './editor-surface';

// Notebook Runtime
export {
  NotebookChatProvider,
  type NotebookChatProviderProps,
  type SharepicContext,
} from './runtime/NotebookChatProvider';
export {
  createNotebookModelAdapter,
  type NotebookAdapterConfig,
  type NotebookMessageMetadata,
  type NotebookAdapterCallbacks,
  type NotebookRecipeChoice,
  type SharepicContextConfig,
} from './runtime/NotebookModelAdapter';
export {
  useNotebookChatAdapter,
  type NotebookChatAdapterOptions,
} from './runtime/useNotebookChatAdapter';
export {
  NotebookComposer,
  type SourceFilterConfig,
  type CategoryFilterConfig,
} from './components/notebook/NotebookComposer';
export { type CategoryFilterField } from './components/notebook/NotebookSettingsPopover';
export { type NotebookRecipeGroup } from './components/notebook/NotebookRecipeChip';
export { useNotebookRecipeGroups } from './hooks/useNotebookRecipeGroups';

// Thread Components
export { GrueneratorThread } from './components/thread/GrueneratorThread';
export { VoiceOrb } from './components/assistant-ui/voice';
// Read-only transcript view (shared thread archive)
export {
  ReadonlyThreadProvider,
  type ReadonlyThreadProviderProps,
} from './components/shared/ReadonlyThreadProvider';
export { ForkFromMessageProvider, type ForkFromMessage } from './context/ForkFromMessageContext';
export { ReadonlyThreadView } from './components/shared/ReadonlyThreadView';
export { SharepicArtifactPanel } from './components/SharepicArtifactPanel';
export { ArtifactPanel } from './components/ArtifactPanel';
export { useDockedPanelActive } from './hooks/useDockedPanelActive';
export {
  useArtifactLiveStore,
  useArtifactPanelExpanded,
  type ResearchLogArtifact,
  type ResearchLogStep,
} from './stores/artifactLiveStore';
export { useReportPanelDockable } from './hooks/useReportPanelDockable';
export {
  composerActiveChipClass,
  composerActiveChipIconClass,
  composerToolbarButtonClass,
} from './lib/utils';
export { useChatDensity, type ChatDensity } from './components/thread/chatDensityContext';
export {
  AI_DISCLAIMER_COMPACT,
  GrueneratorComposer,
} from './components/thread/GrueneratorComposer';
export { ComposerShell } from './components/thread/ComposerShell';
export { ComposerShellHandover } from './components/thread/ComposerShellHandover';
export { auiPromise } from './lib/auiAsync';
export { afterComposerShell, composerShellPainted } from './components/thread/composerShellSignal';
export { finishShellHandover } from './components/thread/composerShellDraft';
export { ComposerProjectPicker } from './components/thread/ComposerProjectPicker';
export {
  type ComposerOption,
  ComposerOptionPicker,
} from './components/thread/ComposerOptionPicker';
export { FileMentionPopover } from './components/thread/FileMentionPopover';
export { DocumentChatPicker } from './components/thread/DocumentChatPicker';
export { SkillLibraryModal } from './components/skills/SkillLibraryModal';
export { useSkillFavoritesStore } from './stores/skillFavoritesStore';
export { PlusMenu } from './components/thread/PlusMenu';
export { UserMessage } from './components/thread/UserMessage';
export { AssistantMessage } from './components/thread/AssistantMessage';
export { WelcomeScreen } from './components/thread/WelcomeScreen';
export { RecipeStarters } from './components/thread/RecipeStarters';
export { useRecipeMentionRequest, type RecipeLink } from './hooks/useRecipeMentionRequest';
export {
  GrueneratorThreadListItem,
  GrueneratorArchivedThreadListItem,
} from './components/thread/ThreadListItem';

// Message Part Components
export { ProgressIndicator } from './components/message-parts/ProgressIndicator';
export { ProgressTracker } from './components/tool-ui/progress-tracker/ProgressTracker';
export { TypingIndicator } from './components/message-parts/TypingIndicator';
export {
  SearchResultsSection,
  type AdditionalSource,
} from './components/message-parts/SearchResultsSection';
export { SourceCard } from './components/message-parts/SourceCard';
export { CitationBadge } from './components/message-parts/CitationPopover';
export { Citation as CitationCard } from './components/tool-ui/citation/ProjectCitation';
export { GeneratedImageDisplay } from './components/message-parts/GeneratedImageDisplay';
export { MessageActions } from './components/message-parts/MessageActions';
export { MessageSourcesButton } from './components/message-parts/MessageSourcesButton';
export { MessageTTSButton } from './components/message-parts/MessageTTSButton';
export { useMessageTTS, type TTSState } from './hooks/useMessageTTS';
export { stripForSpeech } from './lib/speechText';
export { pickGoogleFiles, type PickedGoogleFile } from './lib/googlePicker';
export {
  CLOUD_EXPORT_LABELS,
  CloudExportError,
  notifyCloudExportResult,
  uploadToCloud,
} from './lib/cloudExport';
export {
  CONNECTOR_SEND_LABELS,
  fetchConnectorTargets,
  notifyConnectorSendResult,
  sendToConnector,
} from './lib/connectorSend';
export { ConnectorTargetDialog } from './components/ConnectorTargetDialog';

// Citation Context
export {
  CitationProvider,
  useCitations,
  useCitationContext,
  useFetchFullText,
  type CitationContextValue,
  type FetchFullTextFn,
} from './context/CitationContext';

// Markdown streaming animation toggle (per-thread)
export { MarkdownStreamingProvider, useMarkdownSmooth } from './context/MarkdownStreamingContext';

// Citation Panel (chunk-level navigation)
export {
  CitationPanelProvider,
  useCitationPanel,
  type CitationPanelSource,
} from './context/CitationPanelContext';
export {
  CitationSidePanel,
  type CitationOriginalViewer,
  type CitationOriginalViewerProps,
  type CitationPdfMark,
} from './components/message-parts/CitationSidePanel';

// Layout & UI Components
export { ChatLayout } from './components/ChatLayout';
export { ChatSidebar } from './components/ChatSidebar';
export { ChatThreadList } from './components/ChatThreadList';
export { ChatThreadRouting, type ChatThreadRoutingProps } from './components/ChatThreadRouting';
export { ThreadLoadErrorBanner } from './components/thread/ThreadLoadErrorBanner';
export { MarkdownContent } from './components/MarkdownContent';
export { CitationMarkdownText } from './components/message-parts/CitationMarkdownText';
export { ToolCallUI } from './components/ToolCallUI';
export { grueneratorToolkit } from './components/tool-ui/GrueneratorToolUIs';
export { ThemeProvider, useTheme } from './components/ThemeProvider';
export { TooltipProvider } from '@gruenerator/ui';

// Tool UI Schemas
export { safeParseSerializableCitation } from './components/tool-ui/citation/schema';
export { safeParseProgressTracker } from './components/tool-ui/progress-tracker/schema';

// Tool UI Citation (official @tool-ui/citation registry)
export {
  Citation as ToolUICitation,
  type CitationProps as ToolUICitationProps,
  CitationList,
  type CitationListProps,
  type SerializableCitation,
  type CitationType,
  type CitationVariant,
} from './components/tool-ui/citation';

// Tool UI Link Preview (official @tool-ui/link-preview registry)
export {
  LinkPreview,
  type LinkPreviewProps,
  type SerializableLinkPreview,
} from './components/tool-ui/link-preview';

// Types (from useChatGraphStream — kept for backward compatibility)
export {
  type ProgressStage,
  type ProgressStep,
  type SearchIntent,
  type GeneratedImage,
  type ChatProgress,
  type MemoryContextInfo,
  type Citation,
  type SearchResult,
  type StreamMetadata,
  type ChatMessage,
  type ChartData,
  type ComputeData,
  type SharepicData,
  type SharepicVariant,
  type UseChatGraphStreamOptions,
  type UseChatGraphStreamReturn,
} from './hooks/useChatGraphStream';

// Stores
export {
  hasPendingHandoff,
  useAgentStore,
  MODEL_OPTIONS,
  PROVIDER_OPTIONS,
  type CompactionState,
  type Provider,
  type ModelId,
  type ToolKey,
  type ModelOption,
  type ProviderOption,
  type ThreadMode,
  type SearchMode,
} from './stores/chatStore';

export { useDocumentChatStore } from './stores/documentChatStore';
export { useUserProfileStore, type UserRole } from './stores/userProfileStore';
export {
  findRegistryAgent,
  useUserAgentsRegistry,
  type RegistryAgent,
} from './stores/userAgentsRegistry';
export { setThreadListSlot, useThreadListSlot } from './stores/threadListSlotStore';

// Mention detection & insertion (shared logic for web + mobile)
export {
  detectMention,
  getFilteredMentionables,
  type MentionDetectionResult,
} from './lib/mentionDetection';
export { computeMentionInsertion, type MentionInsertionResult } from './lib/mentionInsertion';

// File mention data hook
export { useFileMentionData } from './hooks/useFileMentionData';

// Admin-curated Rezepte visibility. Also mirrors into module state consumed
// by getAgentMentionables (mentionParser picker) as a side effect — call it
// once high in the tree (e.g. alongside useMentionablesQuery) and read the
// returned array directly wherever a live Rezepte catalog is rendered
// (Agentura, SkillLibraryModal, PlusMenu).
export {
  useHiddenAgentIdentifiers,
  useHiddenSkillMentions,
  useUserShareLinksQuery,
  useWolkeBrowseQuery,
  useConnectProvidersQuery,
  useConnectedProvidersQuery,
  useConnectBrowseQuery,
  MCP_SERVER_MENTIONS_QUERY_KEY,
  type ChatShareLink,
  type ChatWolkeFile,
  type ChatConnectProvider,
  type ChatConnectFile,
} from './hooks/useMentionablesQuery';

// Landesverbands-Zuteilung aus den Profilrollen. Steuert, welche LV-Agenten,
// -Rezepte und -Notebooks eine Person überhaupt angeboten bekommt.
export { useUserLandesverbaende, type UserLandesverbaende } from './hooks/useUserLandesverbaende';

// Typed-mention attachments (Wolke / Connect / web page) and draft
// insertion. Shared so the recognition triple the backend keys on cannot drift
// between platforms — see lib/mentionAttachments.ts.
export {
  buildWolkeAttachment,
  buildConnectAttachment,
  buildWebpageAttachment,
  normalizeWebpageUrl,
  type MentionAttachment,
} from './lib/mentionAttachments';
export { joinWolkePath, wolkeParentPath, isWolkeRoot } from './lib/wolkePath';

// Citation Utils
export { mapRawCitationsToChat, resolveCitations } from './lib/citationUtils';

// SSE Parsing
export { parseSSELine, type SSECurrentEvent, type SSEParseResult } from './lib/sseParser';

export { PRIVATE_CONTENT_SHARE_NOTICE } from './lib/shareThreadNotice';

// URL Utilities
export { domainHue, domainInitial, extractDomain, getHostname } from './lib/urlUtils';

// Lib
export { cn } from './lib/utils';
export { loadPhosphorModule } from './lib/phosphorAgentIcon';
export { chatSuggestions } from './lib/suggestions';
export { resolveSkillIcon } from './lib/skillIcons';
export {
  agentsList,
  listedAgentsList,
  getDefaultAgent,
  getPinnedAgents,
  resolveAgentMention,
  SKILL_CATEGORY_LABELS,
  type AgentConfig,
  type AgentListItem,
  type PinnedAgent,
  type SkillCategory,
} from './lib/agents';
export {
  parseMention,
  extractAgentFromMessage,
  parseAllMentions,
  type MentionResult,
  type ParsedMentions,
} from './lib/mentionParser';
export {
  resolveMentionable,
  filterMentionables,
  agentMentionables,
  mentionableKey,
  notebookMentionables,
  documentMentionables,
  getAllMentionables,
  getAgentMentionables,
  setMentionInstance,
  setMentionLocale,
  getMentionLocale,
  setMentionLandesverbaende,
  setScheduledTasksEnabled,
  setHiddenSkillMentions,
  setCustomAgents,
  getCustomAgentMentionables,
  customAgentToMentionable,
  setUserAgentMentionables,
  getUserAgentMentionables,
  userAgentToMentionable,
  setBoardMentionables,
  getBoardMentionables,
  boardToolMentionables,
  setDocMentionables,
  getDocMentionables,
  toolMentionables,
  visibleToolMentionables,
  visibleNotebookMentionables,
  getMcpServerMentionables,
  filterMentionablesByCategory,
  type Mentionable,
  type MentionableType,
  type MentionableCategory,
  type CustomAgentMentionable,
  type UserAgentMentionable,
  type BoardMentionable,
  type DocMentionable,
  type WolkeFileToken,
  type ConnectFileToken,
} from './lib/mentionables';
export {
  slugifyMention,
  syncBoards,
  syncCustomAgents,
  syncDocs,
  syncMcpServers,
  syncSheets,
  syncTextforms,
  syncUserAgents,
  syncUserNotebooks,
  type MentionableFetch,
} from './lib/mentionableSync';
export {
  splitRecipesByOrigin,
  RECIPE_ORIGIN_SUBLABELS,
  RECIPE_ORIGIN_SECTION_TITLES,
  type RecipeOrigin,
} from './lib/mentionSections';
export {
  INTENT_TO_TOOL,
  DEEP_TOOL_MAP,
  // Benennt Konnektor-Werkzeuge (`m<key>__<tool>`) lesbar; die
  // Freigabe-Karten beider Plattformen brauchen denselben Namen.
  formatNamespacedToolLabel,
} from './lib/toolMappings';

// Which tool calls live in the shimmering status line instead of drawing a card.
export {
  isSearchProgressTool,
  selectHasVisibleToolCard,
  selectReasoningText,
  selectSearchSources,
  selectSearchStatusLabel,
  selectStepAfterText,
  type StatusPartLike,
} from './lib/toolStatusLine';
export { selectRunActivity, type RunActivityView } from './lib/runActivityView';

// Tool-result parsing & metadata (platform-agnostic; kept in sync with index.native.ts)
export {
  getString,
  getArray,
  getObject,
  getNumber,
  getBoolean,
  getToolMeta,
  getToolQuery,
  toSerializableCitation,
  parseSearchCitations,
  parseExampleCitations,
  parseWebCitations,
  parseResearchResult,
  researchCitationToSerializable,
  extractHeadings,
  extractFirstParagraph,
  buildExportMarkdown,
  CONFIDENCE_LABELS,
  parsePersonResult,
  parseExamples,
  parseScrapeResult,
  parsePressemitteilungExamples,
  pressemitteilungLvLabel,
  formatGermanDate,
  getToolResultCount,
  toolResultSummary,
  toolOutcome,
  toolErrorMessage,
  type ToolIconKey,
  type ToolAccent,
  type ToolOutcome,
  type ToolMeta,
  type ResearchCitation,
  type ResearchConfidence,
  type ResearchSearchStep,
  type ParsedResearchResult,
  type ParsedPersonResult,
  type ExampleSnippet,
  type ScrapedPage,
  type PressemitteilungExample,
  type ParsedPressemitteilungExamples,
} from './lib/toolResults';

// Audio among a compute payload's file assets. Shared because web and native
// each render the card from their own file and must label it the same way.
export { audioAssetsOf, type ComputeFileAsset } from './lib/computeAssets';

// Werkzeug-Freigabe: die plattformneutrale Hälfte. Web rendert sie als Karte,
// Native als Karte im eigenen Idiom — beide lesen dieselben Optionen und
// dieselben Beschriftungen, damit die Entscheidung überall gleich heisst.
export {
  REJECT_REASON_MAX_LENGTH,
  REJECT_REASON_PLACEHOLDER,
  TOOL_APPROVAL_OPTIONS,
  approvalDecidedLabel,
  approvalDetailLines,
  internalApprovalDisplay,
  isApprovalDecided,
  type ToolApprovalOptionId,
  type ToolApprovalState,
} from './lib/toolApproval';

// Freigabe-Karte für neue/geänderte Konnektor-Werkzeuge: Web rendert sie im
// Toolkit, Native in ToolCallPart — beide aus denselben Texten und demselben POST.
export {
  TOOL_GRANT_OPTIONS,
  TOOL_GRANT_TOOL_NAME,
  answerToolGrant,
  toolGrantResolvedLabel,
  toolGrantSubtitle,
  toolGrantTitle,
  toolGrantTools,
  type McpToolGrant,
  type McpToolGrantScope,
} from './lib/toolGrant';

// Tool view-models & registry (platform-neutral; each platform maps kind → component)
export {
  ToolViewKindSchema,
  ToolResultVMSchema,
  type ToolViewKind,
  type ToolResultVM,
  type CitationListVM,
  type LinkPreviewVM,
  type MarkdownReportVM,
  type SnippetListVM,
  type PressExamplesVM,
  type PersonVM,
  type ImageResultVM,
  type TextNoteVM,
  type KeyValueVM,
  type KeyValueEntry,
} from './lib/toolViewModels';
export {
  TOOL_REGISTRY,
  UI_TOOL_NAMES,
  resolveToolEntry,
  parseGenericFallback,
  type UiToolName,
  type ToolRegistryEntry,
} from './lib/toolRegistry';
export {
  registerDocumentSlug,
  buildDocumentMentionAttachment,
  buildCollabDocAttachment,
  buildNotebookSourceAttachment,
  NOTEBOOK_SOURCE_CONTENT_TYPE,
  resolveDocumentSlug,
  clearDocumentSlugs,
  documentToSlug,
  splitByOrigin,
  type DocumentMention,
  type DocumentSourceType,
  type NotebookCollectionItem,
  type NotebookDocumentItem,
  type DocumentSearchResult,
  type UserDocumentItem,
  type UserTextItem,
} from './lib/documentMentionables';
export {
  validateFile,
  validateFiles,
  fileToBase64,
  formatFileSize,
  getFileTypeDisplayName,
  isImageMimeType,
  isSupportedFileType,
  prepareFilesForSubmission,
  createFilesSummary,
  getAcceptedFileTypes,
  FILE_LIMITS,
  type AllowedMimeType,
  type ProcessedFile,
  type FileSummary,
} from './lib/fileUtils';

// Generic modal-style chat primitives (reusable across contexts)
export { ChatModalDialog, type ChatModalDialogProps } from './components/modal/ChatModalDialog';
export { CompactThread, type CompactThreadProps } from './components/modal/CompactThread';
export { CompactWelcome, type CompactWelcomeProps } from './components/modal/CompactWelcome';

// Grün-O-Mat embeddable components (presets layered on the generic primitives)
export { GruenOMatModal, type GruenOMatModalProps } from './components/gruen-o-mat/GruenOMatModal';
export {
  GruenOMatDialog,
  type GruenOMatDialogProps,
} from './components/gruen-o-mat/GruenOMatDialog';
export { ModalThread, type ModalThreadProps } from './components/gruen-o-mat/ModalThread';

// Icons
export { ChatIcon } from './components/icons/ChatIcon';
export { default as GrueneratorHomeIconLoading } from './components/icons/GrueneratorHomeIconLoading';

// Composer plus-menu assembly — shared by web's PlusMenu and mobile's ComposerPlusMenu
export {
  quickSkillMentionables,
  functionMentionables,
  connectorMentionables,
  connectorId,
} from './lib/plusMenu';

// Chat → studio handoff of a post into a Sharepic-Vorlage (/studio/vorlage/:id)
export { stashVorlageBeitrag, takeVorlageBeitrag } from './lib/vorlageBeitragHandoff';
export type { ReasoningSettings } from './context/ModelPreferencesContext';
export { parseSchedulePoll, type SchedulePollCardView } from './lib/schedulePoll';
