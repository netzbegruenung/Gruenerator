import {
  confirmActionTypeSchema,
  EDITOR_EDIT_TOOL_KEYS,
  sharepicSizeSchema,
  VISUAL_BLOCK_KINDS,
} from '@gruenerator/contracts';

import { DEFAULT_NOTEBOOK_DEPTH } from '../../lib/notebookDepth';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useComputerUseStore } from '../../stores/computerUseStore';
import { useLastComputeStore } from '../../stores/lastComputeStore';
import { getAvailableClientTools } from '../clientTools';
import { computerUseSimRequest } from '../computerUseSimClient';

import type { parseAllMentions } from '../../lib/mentionParser';
import type { ThreadMode } from '../../stores/chatStore';
import type { GrueneratorAdapterConfig } from './types';
import type {
  CurrentBoard,
  CurrentCanvas,
  CurrentSite,
  NotebookSourceRef,
  SharepicRegion,
} from '@gruenerator/contracts';

export type FormattedMessagePart =
  | { type: 'text'; text: string }
  | { type: 'image'; image: string }
  | { type: 'file'; name: string; mimeType: string; data: string };

export interface FormattedMessage {
  id: string;
  role: string;
  parts: FormattedMessagePart[];
}

export interface ExtractedAttachment {
  name: string;
  type: string;
  size: number;
  data: string;
  isImage: boolean;
}

export interface InjectedCurrentDocument {
  id: string;
  title?: string | null;
  markdown: string;
  selectionText?: string | null;
}

export interface BuildRequestBodyParams {
  effectiveMode: ThreadMode;
  formattedMessages: FormattedMessage[];
  config: GrueneratorAdapterConfig;
  effectiveAgentId: string | null;
  /** Skill/Rezept mention typed in the message text (`/presse`, `@presse`) —
   *  wins over the store's ambient `config.activeSkillMention`. */
  typedSkillMention: string | null;
  safeCustomEnabledTools: Record<string, boolean> | null | undefined;
  extractedAttachments: ExtractedAttachment[];
  notebookIds: string[];
  forcedTools: string[];
  documentIds: string[];
  textIds: string[];
  boardIds: string[];
  sheetIds: string[];
  docMentionIds: string[];
  wolkeFiles: ReturnType<typeof parseAllMentions>['wolkeFiles'];
  connectFiles: ReturnType<typeof parseAllMentions>['connectFiles'];
  /** URLs attached via the @link mention (crawled through the scrape_url path). */
  webpageUrls: string[];
  /** Documents handed over from the notebook reader. */
  notebookSourceRefs: NotebookSourceRef[];
  /** Regenerate the last assistant turn (backend replaces instead of appends). */
  regenerate: boolean;
  /** DB id of the user message an edit-resubmit starts from, if any. */
  replaceFromMessageId: string | undefined;
  mergedDocChatIds: string[];
  hasDocumentChat: boolean;
  injectedCurrentDocument: InjectedCurrentDocument | undefined;
  /** Live board state (boards-editor surface), serialized from Yjs each request. */
  injectedCurrentBoard: CurrentBoard | undefined;
  /** Live sharepic state (studio sidebar), read from the canvas bridge each request. */
  injectedCurrentCanvas: CurrentCanvas | undefined;
  /** The Website open in the Sites editor (KI-Seitenleiste), by id. */
  injectedCurrentSite?: CurrentSite;
  /** The site creator's thread (/sites/erstellen). */
  injectedSiteCreate?: boolean;
  injectedAttachmentContext: string | undefined;
  seededInitialAssistantMessage: string | undefined;
  /** A „Temporärer Chat": set on the first send of a temporary draft and on
   *  every turn of a temporary thread. The server reads it only when it mints
   *  the thread (no `threadId` yet, or a reaped thread re-created); otherwise
   *  the row is the truth. */
  temporary?: boolean;
  /** Variant marked "active for chat editing" on a sharepic card, if any. */
  currentSharepic: {
    variantId: string;
    canvasId: string | null;
    canvasType: string;
    /** „Bereich markieren“ for this turn only. */
    region?: SharepicRegion | null;
  } | null;
  /** Social post marked "active for chat editing" (combined post card), if any. */
  currentSocialPost: { postId: string } | null;
}

const lastUserText = (formattedMessages: FormattedMessage[]): string =>
  ((
    formattedMessages
      .filter((m) => m.role === 'user')
      .pop()
      ?.parts?.find((p) => p.type === 'text') as { text: string } | undefined
  )?.text ??
    '') ||
  '';

/**
 * Flatten to the `{ role, content }` wire shape (`ModelMessage`) that the
 * notebook endpoint takes. Non-text parts are dropped — notebook RAG asks a
 * question of a collection and has no attachment path.
 */
const toContentMessages = (
  formattedMessages: FormattedMessage[]
): Array<{ role: string; content: string }> =>
  formattedMessages.map((m) => ({
    role: m.role,
    content: m.parts
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map((p) => p.text)
      .join(''),
  }));

const EDITOR_EDIT_TOOL_KEY_SET: ReadonlySet<string> = new Set(EDITOR_EDIT_TOOL_KEYS);

/**
 * Surface edit hooks (one per editor sidebar) belong to the surface, not the
 * agent. SearchGraph cannot run them, so a search-route agent picked inside a
 * sidebar must not carry any of them (#3435). Everything else (`summary`,
 * `save_as_doc`) is harmless and stays.
 */
export function stripEditorEditTools(tools: Record<string, boolean>): Record<string, boolean> {
  return Object.fromEntries(
    Object.entries(tools).filter(([k]) => !EDITOR_EDIT_TOOL_KEY_SET.has(k))
  );
}

/**
 * Assemble the mode-aware request body for the chat backend. Each mode
 * (search / notebook / eigener / chat) ships a different field set; the shared
 * chat/eigener payload differs only in `agentId` plus dem Rollen-Dreiklang
 * `customSystemPrompt`/`roleName`/`roleRef`, der ausschliesslich im
 * `eigener`-Zweig steht.
 */
/**
 * assistant-ui reports its INTERNAL thread ids through `unstable_threadId`:
 * the legacy local sentinel `__DEFAULT_ID__`, and — since useLocalRuntime was
 * rebuilt on the remote-thread-list machinery (0.14.2x) — freshly initialized
 * local threads as `__LOCALID_<id>`. Neither is a real server thread. Letting
 * one override the surface's resolved threadId silently breaks everything
 * downstream: the backend drops the non-UUID and mints a NEW thread per message
 * (chat lost on reload), and `contextProviders.get(threadId)` misses, so
 * currentDocument/currentBoard never reach the backend (editor tools never
 * mount, the model "edits" without seeing the artifact). All aui-internal ids
 * are `__`-prefixed; real remoteIds are server UUIDs.
 */
export function isAuiInternalThreadId(id: string | undefined): boolean {
  return !!id && id.startsWith('__');
}

/**
 * How an adapter binds a run to a thread id.
 *
 * - 'runtime' (default, /chat): prefer the runtime-reported per-run thread id —
 *   it protects against a rapid thread switch racing the store id (a run
 *   started in thread A must persist to A even if the user already switched to
 *   B). aui-internal sentinels are filtered via {@link isAuiInternalThreadId}.
 * - 'pinned' (embedded surfaces: editor sidebars, one thread per mount): the
 *   surface-resolved getConfig().threadId is authoritative; the runtime id is
 *   never consulted, so no aui version can ever leak an internal id into the
 *   request (the notebook adapter follows the same principle by construction).
 */
export type ThreadBinding = 'runtime' | 'pinned';

/** Pure per-run thread-id decision; null = use getConfig().threadId. */
export function resolveRuntimeThreadId(
  binding: ThreadBinding,
  unstableThreadId: string | undefined
): string | null {
  if (binding === 'pinned') return null;
  return unstableThreadId && !isAuiInternalThreadId(unstableThreadId) ? unstableThreadId : null;
}

export function buildRequestBody(params: BuildRequestBodyParams): Record<string, unknown> {
  const {
    effectiveMode,
    formattedMessages,
    config,
    effectiveAgentId,
    typedSkillMention,
    safeCustomEnabledTools,
    extractedAttachments,
    notebookIds,
    forcedTools,
    documentIds,
    textIds,
    boardIds,
    sheetIds,
    docMentionIds,
    wolkeFiles,
    connectFiles,
    webpageUrls,
    notebookSourceRefs,
    regenerate,
    replaceFromMessageId,
    mergedDocChatIds,
    hasDocumentChat,
    injectedCurrentDocument,
    injectedCurrentBoard,
    injectedCurrentCanvas,
    injectedCurrentSite,
    injectedSiteCreate,
    injectedAttachmentContext,
    seededInitialAssistantMessage,
    temporary,
    currentSharepic,
    currentSocialPost,
  } = params;

  if (effectiveMode === 'search') {
    // Search mode: simple query + searchMode, no mentions/attachments
    return {
      query: lastUserText(formattedMessages),
      messages: formattedMessages,
      threadId: config.threadId,
      searchMode: config.searchMode || 'web',
      agentId: config.agentId,
    };
  }

  if (effectiveMode === 'notebook') {
    // Notebook RAG: the /notebook/stream endpoint reads the question from
    // `messages` and scopes retrieval by collection id(s). The host resolves the
    // notebook→collection map into `selectedNotebookCollectionIds`; fall back to
    // the raw notebook id as a single collection (covers user-notebook UUIDs).
    const collectionIds = config.selectedNotebookCollectionIds;
    const notebookFilters = config.notebookFilters;
    return {
      // `content` as a plain string, NOT the `parts` shape the chat endpoint
      // takes: /notebook/stream reads `ModelMessage[]` and rejects anything
      // whose last user message has no string `content`
      // ("Die Anfrage enthielt keine Nutzernachricht.", notebookStreamCore.ts).
      // Sending `parts` here made every notebook answer on mobile come back
      // empty — web never hit it because its notebook surfaces run through
      // NotebookModelAdapter, which always sent a string.
      messages: toContentMessages(formattedMessages),
      ...(collectionIds && collectionIds.length > 0
        ? { collectionIds }
        : { collectionId: config.selectedNotebookId || 'gruenerator-notebook' }),
      // Omitted when empty: `filters: {}` would still travel the wire and read as
      // a deliberate (empty) scope downstream.
      ...(notebookFilters && Object.keys(notebookFilters).length > 0
        ? { filters: notebookFilters }
        : {}),
      mode: config.notebookMode || DEFAULT_NOTEBOOK_DEPTH,
      threadId: config.threadId,
      // DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md): das
      // Notebook-Endpoint liest `model`/`modelSelectionSource` — ohne Quelle
      // gäbe es serverseitig keine Ultra-Freigabe (Mobile-Notebook-Zweig,
      // Review #6639 Runde 4).
      model: config.modelId,
      modelSelectionSource: config.modelSelectionSource,
    };
  }

  const sharedChatBody = {
    messages: formattedMessages,
    threadId: config.threadId,
    enabledTools: safeCustomEnabledTools
      ? { ...config.enabledTools, ...safeCustomEnabledTools }
      : config.enabledTools,
    modelId: config.modelId,
    modelSelectionSource: config.modelSelectionSource,
    attachments: extractedAttachments.length > 0 ? extractedAttachments : undefined,
    notebookIds: notebookIds.length > 0 ? notebookIds : undefined,
    forcedTools: forcedTools.length > 0 ? forcedTools : undefined,
    documentIds: documentIds.length > 0 ? documentIds : undefined,
    textIds: textIds.length > 0 ? textIds : undefined,
    boardIds: boardIds.length > 0 ? boardIds : undefined,
    sheetIds: sheetIds.length > 0 ? sheetIds : undefined,
    docMentionIds: docMentionIds.length > 0 ? docMentionIds : undefined,
    wolkeFiles: wolkeFiles.length > 0 ? wolkeFiles : undefined,
    connectFiles: connectFiles.length > 0 ? connectFiles : undefined,
    webpageUrls: webpageUrls.length > 0 ? webpageUrls : undefined,
    notebookSourceRefs: notebookSourceRefs.length > 0 ? notebookSourceRefs : undefined,
    regenerate: regenerate || undefined,
    replaceFromMessageId: replaceFromMessageId || undefined,
    documentChatIds: mergedDocChatIds.length > 0 ? mergedDocChatIds : undefined,
    documentChatMode: hasDocumentChat || mergedDocChatIds.length > 0 || undefined,
    currentDocument: injectedCurrentDocument,
    currentBoard: injectedCurrentBoard,
    currentCanvas: injectedCurrentCanvas,
    currentSite: injectedCurrentSite,
    siteCreate: injectedSiteCreate || undefined,
    currentSharepic: currentSharepic ?? undefined,
    currentSocialPost: currentSocialPost ?? undefined,
    attachmentContext: injectedAttachmentContext,
    // Forward the last browser-computed spreadsheet result so the backend can
    // give it to the model as ground truth (formatComputedResultContext) — the
    // model can't see the client-side Pyodide output otherwise. Figures are
    // stripped: they were already persisted with the original turn, and
    // re-sending base64 PNGs would bloat every follow-up request.
    computedResult: (() => {
      const r = useLastComputeStore.getState().result;
      if (!r) return undefined;
      const { figures: _figures, files: _files, figureUrls: _fu, fileAssets: _fa, ...slim } = r;
      return slim;
    })(),
    // Declare which tools this client can execute locally, so the backend may
    // pause the turn with a client_tool interrupt (e.g. run_python) instead of
    // prompting the model to emit a code block.
    clientTools: (() => {
      const available = getAvailableClientTools();
      return available.length > 0 ? available : undefined;
    })(),
    // Computer-Use (12/2026): aktiver Lauf der Desktop-App (über den
    // „Computer bedienen“-Toggle gestartet) oder DEV-Simulator (nur localhost
    // + ?computerUseSim=1). Sonst undefined — Web/Mobile/Voice ohne Bridge.
    computerUse: useComputerUseStore.getState().requestPayload() ?? computerUseSimRequest(),
    platform: useChatConfigStore.getState().platform,
    // Every client of this adapter (web, editor sidebars, mobile) draws all of
    // them; see VisualBlock.tsx and the app's visual-blocks renderers.
    visualBlocks: [...VISUAL_BLOCK_KINDS],
    // The card types this bundle's stream parser accepts — exactly the enum it
    // was built with. A type missing here would be dropped at the parser, so
    // the server must not promise a card for it (see `confirmActions`).
    confirmActions: [...confirmActionTypeSchema.options],
    // Web and app draw every card of an answer (`custom.confirmActions`), so
    // the server may propose several actions in one turn.
    confirmActionList: true,
    // The sizes this bundle's creator spec parser accepts (the enum it was built with).
    sharepicSizes: [...sharepicSizeSchema.options],
    defaultNotebookId: config.selectedNotebookId || undefined,
    initialAssistantMessage: seededInitialAssistantMessage,
    temporary: temporary || undefined,
    // Typed mention first: the store's value is ambient (set on popover select,
    // may still carry an earlier turn's choice) — what the user wrote in THIS
    // message is the explicit order. The backend prefers the durable
    // `skill:`-token anyway; this field is the compat carrier.
    activeSkillMention: typedSkillMention ?? (config.activeSkillMention || undefined),
    // Der Composer-Chip, wenn die Nachricht zusätzlich ein Rezept nennt: der
    // Server legt ein Methoden-Rezept (Bundestag-Recherche, Rechtsstand) dann
    // NEBEN die Textsorte, statt dass die getippte Wahl den Chip still
    // verdrängt. Zwei Textsorten entscheidet weiter der Server (getippt gewinnt).
    ambientSkillMention:
      typedSkillMention &&
      config.activeSkillMention &&
      config.activeSkillMention !== typedSkillMention
        ? config.activeSkillMention
        : undefined,
    // Only carried alongside the ambient (popover-selected) mention: a typed
    // `/mention` in the message text resolves its own skill server-side and
    // has no id at this layer. Set only when the active text form is a user
    // recipe (own, group-shared or public) rather than a system skill.
    activeRecipeId: typedSkillMention ? undefined : config.activeRecipeId || undefined,
  };

  if (effectiveMode === 'eigener') {
    // Eigener Chat mode: like chat but with custom prompt, no stale agentId.
    //
    // `customSystemPrompt` steht hier und NICHT im gemeinsamen Rumpf, obwohl es
    // ein Feld wie jedes andere ist: nur so heißt „Modus chat" auch auf der
    // Leitung „keine Persona". Im Rumpf reiste der Prompttext einer frei
    // getippten Rolle nach dem Wechsel zurück auf „Chat" weiter mit —
    // `roleRef` blieb dabei zurück, weil es schon immer hier stand. Diese
    // Kombination (Prompt ohne Referenz) lässt serverseitig
    // `roleBausteinActive` auf false und legte damit die Rezept-Automatik
    // still (#2929 zusammen mit #2928). Ein Feld, das nur in einem Modus gilt,
    // gehört in dessen Zweig — dann kann der Zustand daneben gar nicht mehr
    // auseinanderlaufen, und bestehende Threads mit gespeichertem Rest heilen
    // ohne Migration.
    return {
      ...sharedChatBody,
      agentId: null,
      customSystemPrompt: config.customSystemPrompt || undefined,
      roleName: config.customRoleName || undefined,
      roleRef: config.customRoleRef || undefined,
    };
  }

  // Chat mode: full request with mentions, attachments, tools
  return {
    ...sharedChatBody,
    agentId: effectiveAgentId,
  };
}
