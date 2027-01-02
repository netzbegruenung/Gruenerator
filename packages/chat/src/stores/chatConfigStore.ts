import { type RealtimeVoiceAdapter } from '@assistant-ui/react';
import { create } from 'zustand';

import type { SharepicVariant } from '../hooks/useChatGraphStream';
import type { ComputerUseBridge } from '../runtime/computerUseBridge';
import type {
  CanvasAiOperation,
  CanvasTemplateType,
  ClientPlatform,
  CurrentBoard,
  CurrentCanvas,
  CurrentSite,
  EditorOperationsEvent,
  RecentItem,
  RecipeUsed,
  RoleRef,
  SharepicChatReview,
  SharepicOpsResponse,
  SharepicQuickEditBody,
  SharepicQuickEditResponse,
} from '@gruenerator/contracts';
import type { ResearchDocumentParams, UnauthorizedInfo } from '@gruenerator/shared/api';
import type { ReactNode } from 'react';

/** A raw file handed to the in-browser Python interpreter (Pyodide worker). */
export interface PythonFile {
  name: string;
  mimeType: string;
  bytes: ArrayBuffer;
}

/** Result of executing Python in the browser (Pyodide worker). */
export interface CodeExecutionResult {
  ok: boolean;
  stdout: string;
  /** base64-encoded PNGs (no `data:` prefix) of matplotlib figures. */
  figures: string[];
  /** Files the code wrote to the working directory (exports like
   *  df.to_csv('export.csv')) — collected by the harness, capped at
   *  5 files / 10 MB total. */
  files: Array<{ name: string; base64: string }>;
  /** Short error summary (e.g. "KeyError: 'x'"), null on success. */
  error: string | null;
  /** Full Python traceback, null on success. */
  traceback: string | null;
  durationMs: number;
}

export interface RunPythonOptions {
  timeoutMs?: number;
  onProgress?: (message: string) => void;
}

/**
 * Runs Python in a browser Pyodide worker. The actual implementation lives in
 * apps/web (worker + wheels); packages/chat only knows the signature and
 * receives it via {@link ChatConfig.runPython}.
 */
export type RunPython = (
  code: string,
  files?: PythonFile[],
  options?: RunPythonOptions
) => Promise<CodeExecutionResult>;

/** What the panel header's „Teilen“ hands to the host, which owns the share dialogs. */
export type ArtifactShareTarget =
  | { kind: 'canvas'; canvasId: string; title: string }
  | { kind: 'document'; documentId: string; title: string; subtype: string };

export interface ChatConfig {
  /** Custom fetch function. Default: fetch with credentials:'include' */
  fetch?: (url: string, options?: RequestInit) => Promise<Response>;
  /**
   * Called on 401. A truthy (Promise-)return means "the session was probed and
   * is actually alive — retry the request once" (web routes this through the
   * shared handleUnauthorized authority); void/false means "don't retry".
   * `info` carries the 401's code/requestId so the handler can report WHICH
   * failure tore the session down instead of an anonymous one; every field is
   * optional, so a zero-arg handler stays assignable.
   * Default: redirect to /login.
   */
  onUnauthorized?: (info?: UnauthorizedInfo) => void | boolean | Promise<boolean | void>;
  /** Client shell sent with chat requests; unset means 'web'. */
  platform?: ClientPlatform;
  /** API endpoint overrides (all have defaults matching current paths) */
  endpoints?: {
    chatStream?: string;
    chatResume?: string;
    searchStream?: string;
    notebookStream?: string;
    messages?: string;
    threads?: string;
    summarize?: string;
    exportMessage?: string;
    exportPdf?: string;
    exportToDocs?: string;
    chatConfirm?: string;
    feedback?: string;
    mcpApps?: string;
    mcpServers?: string;
    streams?: string;
  };
  /** Base URL for the Docs app. Auto-detected from hostname if not set. */
  docsBaseUrl?: string;
  /** Optional override for the "Edit in Docs" action. If unset, MessageActions falls back to opening `${getDocsUrl()}/document/${id}` in a new tab. Returns documentId for reuse. */
  onEditInDocs?: (
    content: string,
    title?: string,
    existingDocId?: string
  ) => Promise<string | void>;
  /**
   * Exports a message as a PDF carrying the user's Absender — the letterhead
   * document and the DIN 5008 letter, which the same dialog decides between.
   * Injected rather than built into the chat package: choosing the Absender
   * needs the saved letterheads and the export dialog, both of which live in
   * the host app. Omit it and the menu entry is not offered — that is how
   * mobile hides a flow it has no dialog for.
   */
  onExportPdfLetterhead?: (content: string, title?: string) => Promise<void>;
  /**
   * Path of a podcast's player page for its Notion-style slug
   * (`<name>-<suffix>`). Only a host with that page sets it; omit it and
   * "Als Podcast anhören" is not offered.
   */
  getPodcastUrl?: (podcastSlug: string) => string;
  /** Opens a single sharepic variant in the canvas editor for editing. */
  onEditSharepic?: (variant: SharepicVariant, opts?: { threadId: string | null }) => void;
  /**
   * Opens a chat-made KI-Bild in the canvas editor as the background of a new
   * canvas (cut-outs and text happen there). Web only.
   */
  onEditImage?: (image: { src: string; title: string }) => void;
  /**
   * Opens a sent PDF attachment in the PDF-Editor. `bytes` is the live file
   * (this session) or null after a reload — the host then asks the server for
   * the kept copy of the thread's attachment `name`. Web only.
   */
  onOpenPdfInEditor?: (args: {
    name: string;
    bytes: Blob | null;
    threadId: string | null;
  }) => Promise<void>;
  /**
   * Renders a sharepic to a base64 PNG using the canvas editor.
   *
   * `quality: 'preview'` (the default) renders at display size — what the
   * cards and the variant strip show. `'full'` renders at export resolution
   * and is only worth its cost where the pixels leave the app: the download.
   */
  renderSharepic?: (
    canvasType: string,
    initialProps: Record<string, unknown>,
    options?: { quality?: 'preview' | 'full' }
  ) => Promise<string | null>;
  /**
   * Loads the sharepic renderer (canvas editor, fonts) ahead of the first
   * render. Called as soon as a turn turns out to make a sharepic, so the
   * cold start overlaps the draft instead of following it. Idempotent. Web only.
   */
  preloadSharepicRenderer?: () => void;
  /**
   * Renders a whole creator sharepic for the model's `check_sharepic` review:
   * one image, a carousel as a numbered contact sheet. Web only.
   */
  renderSharepicSheet?: (initialProps: Record<string, unknown>) => Promise<string | null>;
  /** Opens the host's share dialog for the artifact in the panel. Web only. */
  openArtifactShare?: (target: ArtifactShareTarget) => void;
  /**
   * The „Mehr Optionen" menu of a row under „Zuletzt" that is not a chat. The
   * host owns it, because it owns those formats. Mounted on the first press and
   * open from then on. Without it such rows have no menu.
   */
  renderRecentMenu?: (item: RecentItem) => ReactNode;
  /**
   * Copies the share link of the artifact in the panel to the clipboard, no
   * dialog. Resolves true when it did (the host shows the „Link kopiert“ toast).
   * Web only; without it the menu has no „Link kopieren“.
   */
  copyArtifactLink?: (target: ArtifactShareTarget) => Promise<boolean>;
  /**
   * The panel's „Duplizieren“ made a copy of a canvas (it lives in the studio, the
   * panel stays on the original): the host says so and offers the studio link. Web only.
   */
  onCanvasDuplicated?: (newCanvasId: string) => void;
  /**
   * The studio's vision review for a creator sharepic the chat just made:
   * render, review, patch, save onto the thread's variant. Returns the
   * corrected props, null when nothing changed. Web only.
   */
  reviewSharepic?: (input: {
    threadId: string;
    variantId: string;
    initialProps: Record<string, unknown>;
    review: SharepicChatReview;
  }) => Promise<Record<string, unknown> | null>;
  /**
   * Saves a sharepic the chat just made as a canvas (idempotent per thread and
   * variant), so it lands in the Studio's Mediathek without being opened.
   * Returns the canvas id, null when it could not be saved. Web only.
   */
  saveSharepic?: (variant: SharepicVariant, threadId: string) => Promise<string | null>;
  /**
   * The person copied a stored answer with the button under it. The host decides
   * what follows (Friends-Community); copying never waits for it. Web only.
   */
  onAnswerCopied?: (answer: { messageId: string; recipes: RecipeUsed[] }) => void;
  /** Runs Python in a browser Pyodide worker (in-chat code execution). */
  runPython?: RunPython;
  /** „Computer bedienen“: only the desktop app injects it. */
  computerUse?: ComputerUseBridge;
  /**
   * The user's notebooks for the @mention list, from the host's own cache. Web
   * hands in its `notebookCollections` query so `GET /api/auth/notebook-collections`
   * runs once; omit it (mobile) and the mention hook fetches the endpoint itself.
   * Should throw an unauthorized `ApiError` for anonymous users — the hook maps it
   * to an empty list.
   */
  fetchUserNotebooks?: () => Promise<Array<{ id: string; name: string }>>;
  /** Current state of a chat-edited sharepic canvas (GET /api/canvas/:id/state). */
  fetchSharepicState?: (canvasId: string) => Promise<{
    state: Record<string, unknown>;
    version: number | null;
    /** Per-slide states for multi-page (deck) canvases. */
    pages?: Array<Record<string, unknown>> | null;
  } | null>;
  /** Chat-edit version history of a canvas, newest first. */
  fetchSharepicVersions?: (
    canvasId: string
  ) => Promise<Array<{ version: number; summary: string | null; created_at: string }>>;
  /** One version's full state (for the card's version stepper preview). */
  fetchSharepicVersionState?: (
    canvasId: string,
    version: number
  ) => Promise<Record<string, unknown> | null>;
  /** Restores a version (re-applied as a new version); returns the new head. */
  restoreSharepicVersion?: (
    canvasId: string,
    version: number
  ) => Promise<{ version: number; state: Record<string, unknown> } | null>;
  /**
   * Panel quick edit: applies chat-edit operations to a sharepic canvas
   * (POST /api/canvas/:id/sharepic-ops) and returns the `sharepic_updated`
   * payload, or the server's German reason when the edit was refused.
   */
  applySharepicOps?: (
    canvasId: string,
    body: { canvasType: CanvasTemplateType; operations: CanvasAiOperation[] }
  ) => Promise<{ ok: true; event: SharepicOpsResponse } | { ok: false; error: string }>;
  /**
   * Panel quick edit of a chat CREATOR sharepic (freeform*): there is no
   * canvas to write versions to, the thread's persisted spec is edited
   * (POST /api/chat-service/threads/:threadId/sharepic-variants/:variantId/
   * quick-edit). Returns the saved spec, or the server's German reason.
   */
  quickEditCreatorSharepic?: (
    threadId: string,
    variantId: string,
    body: SharepicQuickEditBody
  ) => Promise<{ ok: true; result: SharepicQuickEditResponse } | { ok: false; error: string }>;
  /**
   * Mints a chat sharepic variant as a canvas document (POST
   * /api/canvas/from-variant, the call „Im Studio öffnen" uses) and returns
   * its id — the quick edit needs a canvas to write versions to.
   */
  mintSharepicCanvas?: (variant: SharepicVariant, threadId: string) => Promise<string>;
  /**
   * Persists a freshly rendered PNG (data URL) as the canvas document's
   * thumbnail after a chat edit, so galleries don't keep showing the mint
   * state. Best-effort — failures must not surface in the chat UI.
   */
  updateSharepicThumbnail?: (canvasId: string, imageDataUrl: string) => Promise<void>;
  /**
   * Bundles rendered slide PNGs (data URLs) into a ZIP download (deck
   * variants). Platform-specific — web packs them in the browser.
   */
  downloadSharepicZip?: (images: string[], canvasType: string) => Promise<void>;
  /**
   * URL the @wolke picker links to when the user hasn't connected any
   * Nextcloud share link yet. Platform-specific (web: `/wolke`, native: a deep
   * link). Omit to hide the CTA — only the warning copy renders.
   */
  wolkeConnectUrl?: string;
  /**
   * Href des Chunk-Inspektors zu einer Zitation, oder `null` für „nicht
   * anzeigen". Die Host-App entscheidet darin auch, ob die angemeldete Person
   * Instanz-Admin ist — packages/chat kennt weder die Rolle noch die Route.
   * Weggelassen (mobil) blendet den Eintrag aus.
   */
  chunkInspectorHref?: (target: {
    documentId: string;
    collectionId: string;
    chunkIndex: number;
  }) => string | null;
  /**
   * Öffnet ein System-Dokument im Reader der Host-App — Ziel eines
   * Quellen-Links `[Titel](quelle:N)`. packages/chat kennt weder die Route noch
   * den Reader. Weggelassen fällt der Link auf das Quellen-Panel bzw. die
   * Original-URL zurück.
   */
  onOpenSourceDocument?: (target: ResearchDocumentParams & { title: string }) => void;
  /**
   * Opens the host's connector settings in place. The plus menu's „Konnektoren
   * verwalten" row is hidden when unset — a route would leave the open chat.
   */
  onOpenConnectorSettings?: () => void;
  /** Opens the host's list of memories, from „Gedächtnis aktualisiert" under an
   *  answer. Unset, the line is plain text. */
  onOpenMemorySettings?: () => void;
  /**
   * Speichert die Rolle, mit der neue Chats starten, in den Konto-Einstellungen
   * der Person (`profile.activeRole`). Injiziert, weil die Nutzer-Voreinstellungen
   * in der Host-App liegen; ohne sie merkt sich der Composer die Wahl nur für
   * die Sitzung. Fehlschläge dürfen im Chat nicht auftauchen.
   */
  persistActiveRole?: (role: RoleRef | null) => void;
  /**
   * Zeigt einen Hinweis aus `notifyError`/`notifyWarning` an. Weggelassen fällt
   * er auf sonner zurück (Web); Hosts ohne sonner (Mobile) setzen ihn, sonst
   * bleibt vom Hinweis nur die Konsolenzeile.
   */
  notify?: (kind: NotifyKind, message: string, description?: string) => void;
  /**
   * Löst auf, sobald die App im Vordergrund ist. Das Wiederanhängen an einen
   * abgebrochenen Strom wartet darauf, damit seine Versuche nicht verpuffen,
   * solange das Betriebssystem die App im Hintergrund hält. Weggelassen (Web)
   * wird nicht gewartet.
   */
  waitUntilForeground?: (signal?: AbortSignal) => Promise<void>;
  /**
   * Sprachgespräch im Composer. Die Host-App entscheidet, ob es eines gibt und
   * wer antwortet; weggelassen zeigt der Composer keinen Sprach-Knopf.
   */
  voice?: ChatVoice;
}

/** What a call needs from the thread it runs in. */
export interface ChatVoiceThread {
  /** The thread's server id; a draft is created on the server first. */
  resolveThreadId: () => Promise<string>;
  /** Brings a message the call saved (a created card) into the thread now. */
  insert: (messageId: string) => Promise<void>;
  /** Re-reads the thread from the server once the call is over. */
  reload: () => Promise<void>;
}

export interface ChatVoice {
  /** Called once per thread runtime. */
  createAdapter: (thread: ChatVoiceThread) => RealtimeVoiceAdapter;
  /** What the agent is looking up right now, shown on the orb; null otherwise. */
  getActivity: () => string | null;
  subscribeActivity: (onChange: () => void) => () => void;
}

export type NotifyKind = 'error' | 'warning';

export interface ResolvedEndpoints {
  chatStream: string;
  chatResume: string;
  searchStream: string;
  notebookStream: string;
  messages: string;
  threads: string;
  summarize: string;
  exportMessage: string;
  exportPdf: string;
  exportToDocs: string;
  chatConfirm: string;
  feedback: string;
  /** 👍/👎 on a message a Friend wrote on its own (no Langfuse trace). */
  friendFeedback: string;
  /** Kopiert, im Editor geöffnet, heruntergeladen: Signale zu einem Friend-Vorschlag. */
  friendSignal: string;
  /** MCP-Apps widget bridge base (read-resource / tools/call / resources/*). */
  mcpApps: string;
  /** Connected MCP servers; the grant card posts to `<base>/<id>/tool-grant`. */
  mcpServers: string;
  /** Resumable turns: `${streams}/:id` re-attaches, `${streams}/:id/cancel` stops. */
  streams: string;
  /** Answers to a connected server's question: `${elicitations}/:id`. */
  elicitations: string;
}

interface ResolvedChatConfig {
  fetch: (url: string, options?: RequestInit) => Promise<Response>;
  onUnauthorized: (info?: UnauthorizedInfo) => void | boolean | Promise<boolean | void>;
  endpoints: ResolvedEndpoints;
  docsBaseUrl?: string;
}

/**
 * Per-message context a chat surface (e.g. the docs editor) can inject into
 * outgoing requests without owning the model adapter. Keyed by threadId in
 * `contextProviders` so multiple surfaces coexist without clobbering each other.
 */
export interface ChatRequestContext {
  documentChatIds?: string[];
  attachmentContext?: string;
  selectionText?: string;
  /**
   * The document the user is currently editing — primary conversation context
   * when chat is embedded in a document editor. Distinct from `documentChatIds`
   * (explicit @dokumentchat retrieval scope): this IS the conversation subject.
   */
  currentDocument?: {
    id: string;
    title?: string | null;
    markdown: string;
    selectionText?: string | null;
  };
  /**
   * The live board the user is editing — primary context when chat is embedded
   * in the boards editor. Serialized from the live Yjs board each request.
   */
  currentBoard?: CurrentBoard;
  /**
   * The live sharepic the user is editing — primary context when chat is
   * embedded in the studio sidebar, and the target of the loop's
   * `edit_document` tool on the canvas surface. Snapshot + capabilities are
   * read fresh from the canvas bridge each request.
   */
  currentCanvas?: CurrentCanvas;
  /** The Website open in the Sites editor and its selection (KI-Seitenleiste). */
  currentSite?: CurrentSite;
}

export type ChatRequestContextProvider = () => Promise<ChatRequestContext> | ChatRequestContext;

/**
 * Handler the docs-editor surface registers to receive `trigger_doc_edit` SSE
 * events from the chat backend. The handler dispatches the prompt into
 * BlockNote's AIExtension, which runs the existing /api/docs/ai pipeline and
 * applies operations to the editor with Yjs sync.
 */
export interface DocumentEditTriggerPayload {
  targetDocumentId: string;
  userPrompt: string;
  useSelection: boolean;
  // Prior chat assistant content the user references with "dies"/"das"/
  // "im dokument einfügen". Forwarded to BlockNote AI as system-prompt
  // context — never concatenated into userPrompt.
  referenceContent?: string;
}

export type DocumentEditTriggerHandler = (
  payload: DocumentEditTriggerPayload
) => void | Promise<void>;

/**
 * Handler an editor surface registers to receive `editor_operations` SSE events
 * — the tool-based edit path (CHAT_EDIT_TOOL_SURFACES). The agentic loop planned
 * the ops server-side; the handler applies them in place (Univer / Yjs / Konva)
 * via the surface's bridge. Keyed by targetId (documentId | boardId | docKey),
 * parallel to documentEditHandlers so the legacy trigger path stays as fallback.
 */
export type EditorOperationsHandler = (payload: EditorOperationsEvent) => void | Promise<void>;

interface ChatConfigStore extends ResolvedChatConfig {
  configure: (config?: ChatConfig) => void;
  getDocsUrl: () => string;
  onEditInDocs?: (
    content: string,
    title?: string,
    existingDocId?: string
  ) => Promise<string | void>;
  onExportPdfLetterhead?: ChatConfig['onExportPdfLetterhead'];
  getPodcastUrl?: ChatConfig['getPodcastUrl'];
  onEditSharepic?: (variant: SharepicVariant, opts?: { threadId: string | null }) => void;
  onEditImage?: ChatConfig['onEditImage'];
  onOpenPdfInEditor?: ChatConfig['onOpenPdfInEditor'];
  renderSharepic?: ChatConfig['renderSharepic'];
  preloadSharepicRenderer?: ChatConfig['preloadSharepicRenderer'];
  renderSharepicSheet?: ChatConfig['renderSharepicSheet'];
  openArtifactShare?: ChatConfig['openArtifactShare'];
  renderRecentMenu?: ChatConfig['renderRecentMenu'];
  copyArtifactLink?: ChatConfig['copyArtifactLink'];
  onCanvasDuplicated?: ChatConfig['onCanvasDuplicated'];
  reviewSharepic?: ChatConfig['reviewSharepic'];
  saveSharepic?: ChatConfig['saveSharepic'];
  onAnswerCopied?: ChatConfig['onAnswerCopied'];
  runPython?: RunPython;
  computerUse?: ChatConfig['computerUse'];
  fetchUserNotebooks?: ChatConfig['fetchUserNotebooks'];
  fetchSharepicState?: ChatConfig['fetchSharepicState'];
  fetchSharepicVersions?: ChatConfig['fetchSharepicVersions'];
  fetchSharepicVersionState?: ChatConfig['fetchSharepicVersionState'];
  restoreSharepicVersion?: ChatConfig['restoreSharepicVersion'];
  applySharepicOps?: ChatConfig['applySharepicOps'];
  quickEditCreatorSharepic?: ChatConfig['quickEditCreatorSharepic'];
  mintSharepicCanvas?: ChatConfig['mintSharepicCanvas'];
  updateSharepicThumbnail?: ChatConfig['updateSharepicThumbnail'];
  downloadSharepicZip?: ChatConfig['downloadSharepicZip'];
  persistActiveRole?: ChatConfig['persistActiveRole'];
  notify?: ChatConfig['notify'];
  waitUntilForeground?: ChatConfig['waitUntilForeground'];
  platform?: ChatConfig['platform'];
  /** URL the @wolke empty-state CTA opens (new tab). Hidden when unset. */
  wolkeConnectUrl?: string;
  /** Href des Chunk-Inspektors zu einer Zitation; null/unset blendet ihn aus. */
  chunkInspectorHref?: ChatConfig['chunkInspectorHref'];
  onOpenSourceDocument?: ChatConfig['onOpenSourceDocument'];
  onOpenConnectorSettings?: ChatConfig['onOpenConnectorSettings'];
  onOpenMemorySettings?: ChatConfig['onOpenMemorySettings'];
  voice?: ChatConfig['voice'];
  /** threadId → context-getter, populated by host surfaces (e.g. docs editor). */
  contextProviders: Map<string, ChatRequestContextProvider>;
  /** Register a context provider for a thread. Returns the unregister function. */
  registerContextProvider: (threadId: string, provider: ChatRequestContextProvider) => () => void;
  /** threadId → live-edit dispatcher (docs editor surface only). */
  documentEditHandlers: Map<string, DocumentEditTriggerHandler>;
  /** Register a live-edit handler for a thread. Returns the unregister function. */
  registerDocumentEditHandler: (
    threadId: string,
    handler: DocumentEditTriggerHandler
  ) => () => void;
  /** targetId → editor_operations dispatcher (tool-based edit path). */
  editorOpsHandlers: Map<string, EditorOperationsHandler>;
  /** Register an editor-operations handler for a target. Returns the unregister function. */
  registerEditorOpsHandler: (targetId: string, handler: EditorOperationsHandler) => () => void;
  /**
   * Transient signal set by the regenerate / edit-resubmit UI and consumed once
   * by the model adapter on the next run. Tells the backend to replace the last
   * turn instead of appending it (keeps chat_messages linear). Scoped to a
   * threadId so a stale signal can't leak into another thread's run.
   */
  pendingRunSignal: {
    threadId: string;
    regenerate?: boolean;
    replaceFromMessageId?: string;
  } | null;
  /** Flag the next run as a regenerate of the thread's last assistant turn. */
  signalRegenerate: (threadId: string) => void;
  /** Flag the next run as an edit-resubmit starting from a persisted message. */
  signalEditResubmit: (threadId: string, messageId: string) => void;
  /** Read + clear the pending signal for a thread (no-op for other threads). */
  consumeRunSignals: (threadId: string | undefined) => {
    regenerate: boolean;
    replaceFromMessageId: string | undefined;
  };
}

const DEFAULT_ENDPOINTS: ResolvedEndpoints = {
  chatStream: '/api/chat-graph/stream',
  chatResume: '/api/chat-graph/resume',
  searchStream: '/api/search-graph/stream',
  notebookStream: '/api/chat-service/notebook/stream',
  messages: '/api/chat-service/messages',
  threads: '/api/chat-service/threads',
  summarize: '/api/chat-service/summarize',
  exportMessage: '/api/exports/chat-message',
  exportPdf: '/api/exports/pdf',
  exportToDocs: '/api/docs/from-export',
  chatConfirm: '/api/chat-service/confirm',
  feedback: '/api/chat-service/feedback',
  friendFeedback: '/api/friends/feedback',
  friendSignal: '/api/friends/signal',
  mcpApps: '/api/mcp-apps',
  mcpServers: '/api/mcp/servers',
  streams: '/api/chat-service/streams',
  elicitations: '/api/chat-service/elicitations',
};

function resolveDocsUrl(configured?: string): string {
  if (configured) return configured;
  if (typeof window === 'undefined') return '';
  const hostname = window.location.hostname;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return `${window.location.protocol}//localhost:3002`;
  }
  // Desktop (Tauri) webview: hostname is `localhost` under origin
  // `tauri://localhost`, so `doku.${hostname}` is wrong — use the public docs host.
  if ('__TAURI__' in window) {
    return 'https://doku.gruenerator.eu';
  }
  // `doku.`, not `docs.`: the `docs.` host 301s to the main app, which serves
  // the SPA shell for `/docs/*` — deep links render the app, not the page.
  return `${window.location.protocol}//doku.${hostname}`;
}

function defaultFetch(url: string, options?: RequestInit): Promise<Response> {
  return fetch(url, { ...options, credentials: 'include' });
}

const PUBLIC_PATHS = ['/datenschutz', '/impressum', '/support', '/login', '/auth'];
const PUBLIC_PREFIXES = ['/auth/', '/subtitler/share/'];

function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/' ||
    PUBLIC_PATHS.includes(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

function defaultOnUnauthorized(): void {
  if (typeof window === 'undefined') return;
  const p = window.location.pathname;
  if (isPublicPath(p)) return;
  const currentPath = p + window.location.search;
  window.location.href = `/login?redirectTo=${encodeURIComponent(currentPath)}`;
}

export const useChatConfigStore = create<ChatConfigStore>((set, get) => ({
  fetch: defaultFetch,
  onUnauthorized: defaultOnUnauthorized,
  endpoints: DEFAULT_ENDPOINTS,
  docsBaseUrl: undefined,
  onEditInDocs: undefined,
  onExportPdfLetterhead: undefined,
  getPodcastUrl: undefined,
  wolkeConnectUrl: undefined,
  chunkInspectorHref: undefined,
  onOpenSourceDocument: undefined,
  onOpenConnectorSettings: undefined,
  onOpenMemorySettings: undefined,
  contextProviders: new Map(),
  documentEditHandlers: new Map(),
  editorOpsHandlers: new Map(),
  pendingRunSignal: null,

  configure: (config?: ChatConfig) => {
    set({
      fetch: config?.fetch ?? defaultFetch,
      onUnauthorized: config?.onUnauthorized ?? defaultOnUnauthorized,
      endpoints: { ...DEFAULT_ENDPOINTS, ...config?.endpoints },
      docsBaseUrl: config?.docsBaseUrl,
      onEditInDocs: config?.onEditInDocs,
      onExportPdfLetterhead: config?.onExportPdfLetterhead,
      getPodcastUrl: config?.getPodcastUrl,
      onEditSharepic: config?.onEditSharepic,
      onEditImage: config?.onEditImage,
      onOpenPdfInEditor: config?.onOpenPdfInEditor,
      renderSharepic: config?.renderSharepic,
      preloadSharepicRenderer: config?.preloadSharepicRenderer,
      renderSharepicSheet: config?.renderSharepicSheet,
      openArtifactShare: config?.openArtifactShare,
      renderRecentMenu: config?.renderRecentMenu,
      copyArtifactLink: config?.copyArtifactLink,
      onCanvasDuplicated: config?.onCanvasDuplicated,
      reviewSharepic: config?.reviewSharepic,
      saveSharepic: config?.saveSharepic,
      onAnswerCopied: config?.onAnswerCopied,
      runPython: config?.runPython,
      computerUse: config?.computerUse,
      fetchUserNotebooks: config?.fetchUserNotebooks,
      fetchSharepicState: config?.fetchSharepicState,
      fetchSharepicVersions: config?.fetchSharepicVersions,
      fetchSharepicVersionState: config?.fetchSharepicVersionState,
      restoreSharepicVersion: config?.restoreSharepicVersion,
      applySharepicOps: config?.applySharepicOps,
      quickEditCreatorSharepic: config?.quickEditCreatorSharepic,
      mintSharepicCanvas: config?.mintSharepicCanvas,
      updateSharepicThumbnail: config?.updateSharepicThumbnail,
      downloadSharepicZip: config?.downloadSharepicZip,
      persistActiveRole: config?.persistActiveRole,
      notify: config?.notify,
      waitUntilForeground: config?.waitUntilForeground,
      platform: config?.platform,
      wolkeConnectUrl: config?.wolkeConnectUrl,
      chunkInspectorHref: config?.chunkInspectorHref,
      onOpenSourceDocument: config?.onOpenSourceDocument,
      onOpenConnectorSettings: config?.onOpenConnectorSettings,
      onOpenMemorySettings: config?.onOpenMemorySettings,
      voice: config?.voice,
    });
  },

  registerContextProvider: (threadId, provider) => {
    const next = new Map(get().contextProviders);
    next.set(threadId, provider);
    set({ contextProviders: next });
    return () => {
      const after = new Map(get().contextProviders);
      if (after.get(threadId) === provider) {
        after.delete(threadId);
        set({ contextProviders: after });
      }
    };
  },

  registerDocumentEditHandler: (threadId, handler) => {
    const next = new Map(get().documentEditHandlers);
    next.set(threadId, handler);
    set({ documentEditHandlers: next });
    return () => {
      const after = new Map(get().documentEditHandlers);
      if (after.get(threadId) === handler) {
        after.delete(threadId);
        set({ documentEditHandlers: after });
      }
    };
  },

  registerEditorOpsHandler: (targetId, handler) => {
    const next = new Map(get().editorOpsHandlers);
    next.set(targetId, handler);
    set({ editorOpsHandlers: next });
    return () => {
      const after = new Map(get().editorOpsHandlers);
      if (after.get(targetId) === handler) {
        after.delete(targetId);
        set({ editorOpsHandlers: after });
      }
    };
  },

  signalRegenerate: (threadId) => set({ pendingRunSignal: { threadId, regenerate: true } }),

  signalEditResubmit: (threadId, messageId) =>
    set({ pendingRunSignal: { threadId, replaceFromMessageId: messageId } }),

  consumeRunSignals: (threadId) => {
    const signal = get().pendingRunSignal;
    if (!signal || !threadId || signal.threadId !== threadId) {
      return { regenerate: false, replaceFromMessageId: undefined };
    }
    set({ pendingRunSignal: null });
    return {
      regenerate: signal.regenerate ?? false,
      replaceFromMessageId: signal.replaceFromMessageId,
    };
  },

  getDocsUrl: () => resolveDocsUrl(get().docsBaseUrl),
}));

export function useChatFetch() {
  return useChatConfigStore((s) => s.fetch);
}

export function useChatEndpoints() {
  return useChatConfigStore((s) => s.endpoints);
}
