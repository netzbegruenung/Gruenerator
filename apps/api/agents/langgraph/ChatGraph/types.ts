/**
 * ChatGraph Type Definitions
 *
 * Defines the state structure and types for the LangGraph-based chat system.
 * This provides explicit control flow for agentic chat.
 *
 * NOTE: req/res are intentionally NOT part of the graph state.
 * The controller handles HTTP streaming via the @ai-sdk/langchain adapter,
 * keeping the graph decoupled from transport concerns.
 */

import type { SubcategoryFilters } from '../../../config/systemCollectionsConfig.js';
import type {
  NotebookEditPolicy,
  NotebookShareMode,
} from '../../../database/services/NotebookQdrantHelper.js';
import type { AgentConfig } from '../../../routes/chat/agents/types.js';
import type { ArtifactKindId } from '../../../routes/chat/services/artifactKindRegistry.js';
import type { EditableArtifact } from '../../../routes/chat/services/editAddressee.js';
import type { CloudWriteOp } from '../../../services/files/nextcloudShareWriter.js';
import type { FriendChatContext } from '../../../services/friends/friendChatContext.js';
import type { ProjectCollabDoc } from '../../../services/groups/projectCollabDocs.js';
import type { ProjectTaskBoard } from '../../../services/groups/projectTaskBoard.js';
import type { RenderedMemory } from '../../../services/memory/memoryPrompt.js';
import type { SystemCollection } from '../../../services/notebook/systemNotebookSources.js';
import type { UserAgentInput } from '../../../services/userAgents/userAgentsRepository.js';
import type { ForbiddableArtifact } from './nodes/fastPathGuards.js';
import type {
  SourceCoverage,
  WolkeFileRef,
  ConnectFileRef,
  CurrentBoard,
  CurrentCanvas,
  ConfirmActionType,
  ChartPayload,
  ArtifactPayload,
  ComputePayload,
  SocialPostPayload,
  SearchIntent,
  ClientPlatform,
  VisualBlockKind,
  SharepicSize,
  SharepicVariant,
  SharepicRegion,
  PublicOwnership,
  GroupAudience,
  CreateRecurringTaskBody,
  McpToolGrant,
  FriendId,
  FriendSettingsBody,
  BrowserSessionMeta,
  ReasoningPreference,
  ComputerUseRequest,
} from '@gruenerator/contracts';
import type { SlideDeckOperation } from '@gruenerator/contracts/slides';
import type { RoleLandesverbandInput } from '@gruenerator/shared/agents';
import type { ArtifactCreateKind } from '@gruenerator/shared/chat-intents';
import type { NewBoardCard } from '@gruenerator/shared/utils';
import type { ModelMessage } from 'ai';

export type { WolkeFileRef, ConnectFileRef, CurrentBoard, CurrentCanvas, SocialPostPayload };

/** The chat sharepic card marked active for chat editing (request `currentSharepic`). */
export interface CurrentSharepic {
  variantId: string;
  canvasId?: string | null | undefined;
  canvasType: string;
  /** „Bereich markieren“: the rectangle drawn for this turn. */
  region?: SharepicRegion | null | undefined;
}

/**
 * Retrieval backends the classifier can request for one turn. When several are
 * named, the search node runs them concurrently, caps each source's share of
 * the merge window, and merges/deduplicates before reranking.
 *
 * `bundestag` is also a `SearchIntent`; the two are not redundant. The intent is
 * the exclusive "this turn is DIP research" route, this is the "DIP alongside
 * the party collections" route — the pairing a question like "was sagen wir zur
 * Wärmewende und was lief dazu im Bundestag" needs, which no single intent could
 * serve. Not a wire enum (`chatStreamEvents` types it `z.array(z.string())`), so
 * adding a member is additive.
 */
export type SearchSource =
  'documents' | 'web' | 'examples' | 'chat_history' | 'wolke' | 'connect' | 'bundestag';

/**
 * Supported user locales for locale-aware collection routing.
 * Austrian users (de-AT) get Austrian collections, German users (de-DE) get German defaults.
 */
export type UserLocale = 'de-DE' | 'de-AT';

export type { ClientPlatform };

/**
 * Intent classification for routing to appropriate search tools.
 * The classifier determines which intent applies, and the graph routes
 * accordingly. Canonical value list lives in @gruenerator/contracts
 * (`searchIntentSchema`) — the single source shared with the `intent` SSE
 * wire schema and the frontend; add new intents THERE.
 */
export type { SearchIntent };

/**
 * Platform hint a user prompt can carry for social text generation. `null`
 * on the state means "generic" (no platform named). Distinct from the wire
 * `SocialPlatform` in @gruenerator/contracts, which spells generic out.
 */
export type SocialTextPlatform = 'instagram' | 'facebook' | 'twitter' | 'linkedin';

/**
 * Image style for generation.
 */
export type ImageStyle = 'illustration' | 'realistic' | 'pixel' | 'green-edit' | 'universal';

/**
 * FLUX edit-prompt builder selector for `image_edit` intent.
 * `green-edit` preserves the @stadtbegruenen branded behaviour;
 * `universal` feeds the user's instruction to FLUX as-is.
 */
export type ImageEditStyle = 'green-edit' | 'universal';

/**
 * Processed file attachment from the frontend.
 */
export interface ProcessedAttachment {
  name: string;
  type: string;
  size: number;
  data: string;
  isImage: boolean;
}

/**
 * Image attachment for vision models.
 */
export interface ImageAttachment {
  name: string;
  type: string;
  data: string;
}

/**
 * Result from image generation.
 */
export interface GeneratedImageResult {
  base64: string;
  url: string;
  filename: string;
  prompt: string;
  style: ImageStyle;
  generationTimeMs: number;
  /** Mediathek row of the image (`shared_media.share_token`); absent when the write failed or on messages from before 11/2026. */
  shareToken?: string;
}

/** A collaborative document (presentation / sheet / text doc) created within a
 *  turn — the shape emitted on the `document_created` SSE and persisted as
 *  message metadata (`createdDocument`) for thread-reload rehydration. `subtype`
 *  is a free string ('presentations' | 'sheets' | 'docs' | 'blank' | …) because
 *  text-doc generation picks the subtype at runtime; the SSE contract is
 *  `z.string()` too. */
export interface CreatedDocument {
  documentId: string;
  title: string;
  subtype: string;
  url: string;
  /** Begleitdokument: Karte ja, Panel nicht von selbst — siehe `documentCreatedEventSchema`. */
  background?: boolean;
}

/**
 * Thread-level memory of the tool family the last substantive turn used.
 * @mentions are stripped from the message text on send and every forcing field
 * is per-request, so a vague follow-up carries no textual trace of the tool —
 * this is the generic carrier (generalising the sticky last_mcp_server_id).
 * Written by postResponseService, injected into the classifier's LLM context.
 */
export interface ThreadToolContext {
  kind:
    | 'mcp'
    | 'image'
    | 'sharepic'
    | 'bundestag'
    | 'abgeordnetenwatch'
    | 'notebook'
    | 'presentation'
    | 'sheet'
    | 'document'
    | 'pdf'
    | 'explainable'
    | 'board';
  /** Kind-specific reference (mcp: serverId, created docs: documentId, pdf: the
   *  stored `<uuid>.pdf` asset FILE NAME — deliberately not a collaborative-
   *  document UUID, which is why 'pdf' must never reach a doc-edit gate). */
  ref?: string | null;
  /** Human-readable label for prompt injection (e.g. the MCP server name). */
  label?: string | null;
}

/**
 * Source prefixes used in SearchResult.source to identify result provenance.
 * Use these instead of raw strings to avoid silent mismatches across the pipeline.
 */
export const SOURCE_PREFIX = {
  GRUENERATOR: 'gruenerator:',
  BUNDESTAG: 'bundestag',
  WEB: 'web',
  EXAMPLES: 'examples',
  RESEARCH: 'research',
  RESEARCH_SYNTHESIS: 'research_synthesis',
  DOCUMENT: 'document',
  DOCUMENT_CHAT: 'documentchat:',
  WOLKE: 'wolke:',
  CONNECT: 'connect:',
} as const;

/**
 * One retrieval failure. `reauth` marks the subset the user can actually fix
 * (an expired OAuth connection) — that needs a different message than "try
 * again later", so it must survive the trip to the emitter rather than being
 * folded into the message text.
 */
export interface SearchErrorEntry {
  source: string;
  message: string;
  reauth?: boolean;
}

/**
 * True when a searchErrors entry means a search backend was unreachable
 * (Qdrant collection, web search, whole-search catch) — as opposed to soft
 * LLM-stage failures (briefGenerator/qualityGate/rerank) that also append to
 * searchErrors but must not trigger "Quellen nicht erreichbar" messaging.
 */
export function isSourceAvailabilityError(entry: { source: string }): boolean {
  return (
    entry.source === 'web' || entry.source === 'search' || entry.source.startsWith('documents:')
  );
}

/**
 * Prefixes used for per-source failures in the multi-doc fan-out — a file the
 * user explicitly attached or @-mentioned that could not be read.
 *
 * Deliberately NOT folded into isSourceAvailabilityError: that one drives the
 * generic "die Quellensuche ist gestört" copy, while these name a specific
 * source and belong in a message that says WHICH one was missing. They were
 * collected all along and then filtered out by that predicate, so nobody ever
 * heard about them.
 */
const UNAVAILABLE_SOURCE_PREFIXES = ['wolke:', 'connect:', 'doc_mention:', 'notebook:'] as const;

export function isNamedSourceUnavailable(entry: { source: string }): boolean {
  return UNAVAILABLE_SOURCE_PREFIXES.some((p) => entry.source.startsWith(p));
}

/**
 * Split search failures into the kinds that need different wording:
 * `coreDegraded` — the search backends themselves were unreachable;
 * `unavailableSources` — specific attached/mentioned files could not be read;
 * `needsReauth` — of those, the ones the user can fix by reconnecting.
 */
export function partitionSearchErrors(errors: SearchErrorEntry[] | undefined): {
  coreDegraded: boolean;
  unavailableSources: string[];
  needsReauth: boolean;
} {
  if (!errors || errors.length === 0) {
    return { coreDegraded: false, unavailableSources: [], needsReauth: false };
  }
  const named = errors.filter(isNamedSourceUnavailable);
  return {
    coreDegraded: errors.some(isSourceAvailabilityError),
    unavailableSources: [...new Set(named.map((e) => e.source))],
    needsReauth: named.some((e) => e.reauth === true),
  };
}

/**
 * One degradation the answer must disclose.
 *
 * `code` doubles as the SSE warning code (telemetry); `modelHint` is the
 * sentence handed to the model. Keeping both on one object is what stops the
 * two channels from drifting — the user hears about exactly what was logged.
 */
export interface DegradationNote {
  code: string;
  modelHint: string;
}

/**
 * Render the notes as a system-prompt block. Returns '' when nothing degraded,
 * so callers can append unconditionally.
 */
export function renderDegradationNotes(notes: DegradationNote[] | undefined): string {
  if (!notes || notes.length === 0) return '';
  const lines = notes.map((n) => `- ${n.modelHint}`).join('\n');
  return (
    `\n\n## HINWEIS: EINGESCHRÄNKTER TURN\n\n` +
    `Folgendes hat in diesem Durchgang NICHT funktioniert:\n${lines}\n\n` +
    `Sag der*dem Nutzer*in in deiner Antwort transparent, was nicht geklappt hat. ` +
    `Behaupte NICHT, etwas sei erledigt, das fehlgeschlagen ist, und erfinde keine Ergebnisse.`
  );
}

/**
 * Unified search result structure from any tool.
 */
export interface SearchResult {
  source: string;
  title: string;
  content: string;
  url?: string | undefined;
  relevance?: number | undefined;
  contentType?: string | undefined;
  documentId?: string | undefined;
  chunkIndex?: number | undefined;
  similarityScore?: number | undefined;
  collectionId?: string | undefined;
  /** Priorität der Notebook-Quelle; `normal` bzw. fehlend heißt ohne Markierung. */
  priority?: 'high' | 'normal' | 'low' | null;
  /** Fundstelle im Dokument (`notebook_quellen`): Seite und Zeichenbereich im Originaltext. */
  pageNumber?: number | null;
  /** Letzte Seite, wenn die Fundstelle über einen Seitenwechsel reicht. */
  pageTo?: number | null;
  charStart?: number | null;
  charEnd?: number | null;
  /** Der belegte Wortlaut, wenn er nicht der Anfang von `content` ist. */
  citedText?: string;
  /** Persistiert: die Antwort DES Turns, der die Zeile geschrieben hat, hat
   *  diese Quelle zitiert. Gesetzt nur von `SourceRegistry.getResults`; die
   *  Übernahme in spätere Turns (`toSources`) holt zitierte Quellen zuerst. */
  cited?: true;
  /** Länge des ganzen Originaltexts, wenn `content` nur ein Teil davon ist und
   *  der Erzeuger das Ganze kennt (gelesene Seite, Dokument). Daraus rechnet
   *  `sourceRegistry` die Abdeckung; fehlt das Feld, gilt `content` als Ganzes. */
  totalChars?: number;
  /** Der Inhalt ist eine Auswertung über den GANZEN Text (eine Zählung), kein
   *  Ausschnitt — die Abdeckung ist dann vollständig, so kurz die Zeile ist. */
  readsWhole?: true;
  [key: string]: unknown;
}

/**
 * An image hit from the web search: a NAMED LINK, deliberately not a picture.
 *
 * There is no `snippet`/`content` because the engine gives none, and no thumbnail
 * because rendering one would make the user's browser request a file from an
 * arbitrary third-party host — exactly the pattern removed from the citation
 * glyphs, where a favicon fetch reported the user's IP and the source they were
 * about to read to Google. A backend proxy would change that calculus; until one
 * exists, these stay links.
 *
 * Kept out of `SearchResult` on purpose: no text means no citation, and a
 * separate type is what keeps a web image from being mistaken for usable image
 * material in the sharepic/social path.
 */
export interface WebImageResult {
  title: string;
  url: string;
  domain: string;
}

/**
 * Citation structure for response attribution.
 * Enriched with provenance data for inline popovers and grouped source cards.
 */
export interface Citation {
  id: number;
  title: string;
  url: string;
  snippet: string;
  citedText?: string | undefined;
  source: string;
  collectionName?: string | undefined;
  domain?: string | undefined;
  relevance?: number | undefined;
  contentType?: string | undefined;
  documentId?: string | undefined;
  chunkIndex?: number | undefined;
  similarityScore?: number | undefined;
  collectionId?: string | undefined;
  /** See `readerCollectionId` in chatCitationBase. */
  readerCollectionId?: string | undefined;
  /** See `readerDocument` in chatCitationBase. */
  readerDocument?: { documentId: string; notebookId: string | null } | undefined;
  pageNumber?: number | null;
  // Set when this citation came from a fan-out per-document retrieval
  // (multi-document chat). Lets the UI group source cards by referenced doc.
  documentSourceId?: string | undefined;
  /** Gelesener Anteil der Quelle, gesetzt von `SourceRegistry.getCitations`. */
  coverage?: SourceCoverage | undefined;
}

/**
 * Kind of document reference the user provided this turn.
 * Drives how the search node retrieves evidence for that source.
 */
export type DocumentSourceKind =
  | 'document' // documentIds (datei mention)
  | 'document_chat' // documentChatIds (@dokumentchat multi-select)
  | 'doc_mention' // docMentionIds (collab @doc)
  | 'notebook' // notebookIds (collection scope)
  | 'attachment' // threadAttachments (uploaded file context)
  | 'current_doc' // currentDocument (open in docs editor)
  | 'wolke' // wolkeFiles (@wolke mentionable — Nextcloud file picker)
  | 'connect' // connectFiles (@connect mentionable — Nango-connected provider file picker)
  | 'system_document'; // notebookSources (system-collection document handed over from the reader)

/**
 * A notebook document handed from the document reader to the chat, already
 * authorized for this turn (`resolveNotebookSources`, the reader's own access
 * rules). `user`: own, or a collaborator's read through `notebookId`.
 * `system`: one URL of a system collection, checked under its default filter.
 */
export type ResolvedNotebookSource =
  | {
      kind: 'user';
      documentId: string;
      notebookId: string | null;
      ownerUserId: string;
      title: string;
    }
  | { kind: 'system'; collection: SystemCollection; sourceUrl: string; title: string };

/**
 * Normalized reference to a single document the user is working with this turn.
 * Built once at the top of classification (buildDocumentSources) and used by
 * searchNode (per-source retrieval), rerankNode (per-source budget), and
 * respondNode (labeled per-doc context blocks).
 */
export interface DocumentSource {
  kind: DocumentSourceKind;
  id: string;
  label: string;
  // For `notebook` kind: Qdrant collection keys for this notebook (a single
  // notebook can span multiple collections). Empty for non-notebook kinds.
  collectionIds?: string[] | undefined;
  // For `wolke` kind: the original share-link + path so searchNode can fetch
  // the file content via WebDAV at retrieval time.
  wolke?: WolkeFileRef | undefined;
  // For `connect` kind: the provider + fileId so searchNode can fetch the file
  // content via the matching Nango provider API client at retrieval time.
  connect?: ConnectFileRef | undefined;
  // For a `document` handed over from the notebook reader: whose `user_id` its
  // chunks carry (read with it, not the viewer's) and the notebook it was read
  // through (null = the viewer's own). Authorized upstream in streamContext.
  ownerUserId?: string;
  notebookId?: string | null;
  // For `system_document` kind: the system collection and the STORED source_url.
  systemDocument?: { collection: SystemCollection; sourceUrl: string };
  /** Eine im Chat benannte Webseite, die als Dokument gelesen wird
   *  (`namedPageDocuments`) — nicht eine hochgeladene Datei. Nur für die
   *  Benennung gegenüber dem Modell („kommunal.de" (Webseite)). */
  webpage?: true;
}

/**
 * How respondNode should structure the answer when multiple documents are in play.
 * Picked at classification time from intent + doc count + complexity.
 *  - `table`              → markdown comparison table + short synthesis
 *  - `per_doc_bullets`    → per-doc bullets, then Unterschiede / Gemeinsamkeiten
 *  - `grounded_prose`     → narrative, but mandatory ≥1 citation per source
 *  - `null`               → unchanged single-doc / no-doc behaviour
 */
export type SynthesisMode = 'table' | 'per_doc_bullets' | 'grounded_prose' | null;

/**
 * Research tool result shape persisted into `chat_messages.tool_calls[].result`.
 * Mirrors the contract that `ResearchResultUI` reads in the chat package
 * (`packages/chat/src/components/ToolCallUI.tsx#ResearchResultUI`).
 *
 * `citations` here uses the enriched `Citation` shape (not `ResearchCitation`)
 * because the search node has already run citation enrichment on the results.
 */
export interface ResearchToolResult {
  answer: string;
  citations: Citation[];
  confidence: 'high' | 'medium' | 'low';
  searchSteps: Array<{ tool: string; query: string; resultsCount: number }>;
  followUpQuestions: string[];
}

/**
 * Rich examples result shape — preserves kind-specific metadata
 * (PressemitteilungExample fields for press, social-post fields for social) so
 * the chat UI's per-kind tool renderers can read the data they were designed
 * for. Persisted by `postResponseService` as the tool-call `result.examples`.
 *
 * Mirrors `DirectExamplesResult.examples` and `PressemitteilungExample` shapes
 * the existing UI cards (`PressemitteilungExamplesCard`, `ToolCallUI`) read.
 */
export interface PressExampleItem {
  id: string;
  title: string;
  body: string;
  lv: string;
  sourceId?: string;
  publishedAt?: string;
  url?: string;
}

export interface SocialExampleItem {
  id: string;
  platform: string;
  content: string;
  imageUrl?: string;
  author?: string;
  date?: string;
}

export interface ExamplesToolResult {
  press?: PressExampleItem[];
  social?: SocialExampleItem[];
  message?: string;
}

/**
 * Ein Turn, der das GANZE Material braucht (eine Zusammenfassung). Entschieden
 * in `routes/chat/services/wholeDocument.ts`, dort steht auch, warum.
 */
export interface WholeDocumentTurn {
  /** `turn`: die Anhänge dieses Turns. `thread`: die früheren des Gesprächs. */
  origin: 'turn' | 'thread';
  /** `summary`: der Auftrag fasst zusammen. `paste`: das Material dieses Turns
   *  ist eingefügter Text und passt ganz ins Budget (#5406). */
  ask: 'summary' | 'paste';
  docs: Array<{ name: string; text: string; documentId: string | null }>;
  chars: number;
  budgetChars: number;
  /** Passt der Volltext ins Budget? Dann steht er im Prompt, sonst Map-Reduce. */
  fits: boolean;
}

/**
 * Persisted thread attachment with summary for context in subsequent messages.
 */
export interface ThreadAttachment {
  id: string;
  name: string;
  mimeType: string;
  isImage: boolean;
  /** Full extracted document text — re-injected on follow-up turns (small docs)
   *  so the file stays chattable. Kept in sync with the DB-layer ThreadAttachment
   *  in routes/chat/services/attachmentPersistenceService.ts. */
  extractedText: string | null;
  /** Qdrant document id when a large prose doc was embedded — follow-up turns
   *  retrieve it via RAG instead of re-injecting truncated full text. */
  documentId: string | null;
  summary: string | null;
  /** Ob die Originalbytes des Anhangs gespeichert sind (`file_data`): jedes PDF
   *  und Foto bis 8 MB — siehe die DB-seitige ThreadAttachment. */
  hasFileData: boolean;
  /** PDFs: beim Upload als ausfüllbares Formular erkannt (`isFillablePdf`). */
  pdfFillable: boolean;
  createdAt: Date;
}

/**
 * Input to the ChatGraph.
 * Provided by the route controller when invoking the graph.
 *
 * NOTE: Does not include req/res - HTTP streaming is handled by the controller
 * using the @ai-sdk/langchain adapter.
 */
/**
 * Open document the user is currently editing — primary conversation context for
 * the docs-editor surface. Distinct from `documentChatIds` (explicit @dokumentchat
 * retrieval scope) and `attachmentContext` (uploaded files): this IS the document
 * being talked about.
 */
export interface CurrentDocument {
  id: string;
  title: string | null;
  markdown: string;
  selectionText: string | null;
}

/**
 * Ein Stück Material, das dieser Turn mitbringt — der Text, an dem das Modell
 * arbeiten soll. Die Liste ist die Wahrheit; `attachmentContext` ist ihre
 * gerenderte Fassung (`renderTurnMaterial`) und wird nur über
 * `routes/chat/services/materialItems.ts` geschrieben (#5430).
 *
 * - `upload` / `paste`: eine Datei bzw. ein eingefügter Text. `heading` ist die
 *   Abschnittsüberschrift ohne Rauten; bei einer Datei ohne lesbaren Text trägt
 *   `text` den Platzhalter.
 * - `reference`: per `@datei` / `@text` gewählte gespeicherte Inhalte.
 * - `client`: Kontext, den der Client mitschickt (Docs-Editor, Auswahl).
 * - `sharepic`: der Stand des offenen Sharepics.
 */
export type TurnMaterialItem =
  | { kind: 'upload' | 'paste'; name: string; heading: string; text: string }
  | { kind: 'reference'; heading: 'REFERENZIERTE DOKUMENTE' | 'REFERENZIERTE TEXTE'; text: string }
  | { kind: 'client' | 'sharepic'; text: string };

export interface ChatGraphInput {
  messages: ModelMessage[];
  threadId?: string | undefined;
  agentId: string;
  /**
   * Owner of the request. Required to resolve user-created agents (the
   * `user_agents` table) and custom-generator agents (`cg-*`), which are keyed
   * by `(user_id, identifier)`. When omitted, only system agents resolve.
   */
  userId?: string | undefined;
  enabledTools: Record<string, boolean>;
  attachmentContext?: string | undefined;
  /** The items `attachmentContext` was rendered from — see `TurnMaterialItem`. */
  turnMaterial?: TurnMaterialItem[] | undefined;
  imageAttachments?: ImageAttachment[] | undefined;
  threadAttachments?: ThreadAttachment[] | undefined;
  /**
   * True when a tabular file (CSV/Excel/ODS) is attached this turn or earlier in
   * the thread. Steers respondNode to have the model compute via the in-browser
   * pandas interpreter (`df`) instead of doing arithmetic in its head.
   */
  hasTabularAttachment?: boolean | undefined;
  /**
   * True when the person attached a spreadsheet of their own (this turn or
   * earlier) — `hasTabularAttachment` minus the CSVs drawn from a PDF's tables.
   * Only such a file can be filled in; live 14.12.2026 „IBAN trag ich selbst
   * ein" next to two train tickets became a spreadsheet fill and the reply
   * claimed a finished claim without calling the claim tool.
   */
  hasSheetFile?: boolean | undefined;
  /**
   * Anzahl der aktiven eigenen Wolke-Verbindungen. Das primäre Tor für
   * `cloud_files` im Werkzeugkatalog — er wird synchron gebaut und kann die
   * Frage nicht selbst stellen. Gesetzt in `buildStreamContext` aus einem
   * 60-Sekunden-Cache; `undefined` heißt „nicht ermittelt", nicht „keine".
   */
  cloudConnectionCount?: number | undefined;
  /**
   * Welche Atlassian-Produkte (Jira/Confluence) das Konto verbunden hat — das
   * Tor für `atlassian` im Werkzeugkatalog. 60-Sekunden-Cache in
   * `buildStreamContext`; `undefined` heißt „nicht ermittelt", nicht „keine".
   */
  atlassianConnections?: { jira: boolean; confluence: boolean } | undefined;
  /** THIS turn's fillable-PDF attachments (name + base64), for the PDF form
   *  tools. Needed separately from `threadAttachments`, which carries no bytes
   *  and is only written after the turn completes — on the very first turn
   *  ("here is my form, fill it in") the DB has nothing yet. */
  pdfFormAttachments?: Array<{ name: string; data: string }> | undefined;
  /** THIS turn's tabular attachments (name + extracted text), for the pandas
   *  codegen. Same reason as `pdfFormAttachments`: `threadAttachments` is only
   *  written after the turn, and a vectorized table is gone from
   *  `attachmentContext` — the first-turn codegen had neither. */
  turnTabularTexts?:
    Array<{ name: string; text: string; mimeType?: string; data?: string }> | undefined;
  /**
   * True when the requesting client declared the run_python client tool
   * (clientTools includes 'run_python') — i.e. it can execute the pandas code
   * respondNode may steer the model to emit. Mobile/voice send no clientTools,
   * so their tabular guidance must not promise code execution.
   */
  clientCanRunPython?: boolean | undefined;
  /** The client also declared the `tabelle_auswerten` capability: it resumes a
   *  client tool after an approval. Old clients with only `run_python` cannot. */
  clientCanUseTabularTool?: boolean | undefined;
  /** The client declared the `render_sharepic` client tool — it can render a
   *  chat sharepic to an image for `check_sharepic`. Mobile/voice cannot. */
  clientCanRenderSharepic?: boolean | undefined;
  /** „Computer bedienen“ is on for this chat: the desktop app's run, which
   *  `browser_action` executes against. Absent on every other client. */
  computerUse?: ComputerUseRequest | undefined;
  /**
   * A spreadsheet result the client already computed in the browser (Pyodide).
   * Injected via formatComputedResultContext so the model treats it as ground
   * truth on follow-up turns instead of re-deriving it.
   */
  computedResult?: ComputeData | undefined;
  notebookIds?: string[] | undefined;
  /**
   * Document IDs already resolved from user-owned notebook UUIDs. The controller
   * resolves UUID notebook mentions to their backing document IDs (ownership
   * enforced there) so the graph can stay synchronous in init.
   */
  notebookDocumentIds?: string[] | undefined;
  /**
   * The user's single notebook pick from the composer (system slug). The agent's
   * own bound notebooks (`agentConfig.defaultNotebookIds`) are resolved
   * server-side in `initializeChatState` and unioned with this.
   */
  defaultNotebookId?: string | undefined;
  /**
   * Notebooks shared into the thread's project (system slugs and user-notebook
   * UUIDs), read by streamContext for active members only. Bound like an
   * agent's `defaultNotebookIds` in `initializeChatState`: the implicit gate
   * for slugs, `resolveUserNotebookDocumentIds` (read access) for UUIDs. An
   * @notebook mention still overrides.
   */
  projectNotebookIds?: string[] | undefined;
  /**
   * Document IDs from a user-owned (UUID) notebook the user picked in the
   * composer, pre-resolved by streamContext (ownership enforced there). Unioned
   * with the agent's own bound user-notebook docs. Scopes search only when the
   * user hasn't explicitly @mentioned a notebook this turn.
   */
  defaultNotebookDocumentIds?: string[] | undefined;
  /** Notebook each of the above documents came in through (`resolveUserNotebookDocumentIds`). */
  documentNotebookIds?: Record<string, string> | undefined;
  documentIds?: string[] | undefined;
  textIds?: string[] | undefined;
  documentChatIds?: string[] | undefined;
  documentChatLabels?: Record<string, string> | undefined;
  boardIds?: string[] | undefined;
  sheetIds?: string[] | undefined;
  docMentionIds?: string[] | undefined;
  wolkeFiles?: WolkeFileRef[] | undefined;
  connectFiles?: ConnectFileRef[] | undefined;
  /** None of `wolkeFiles`/`connectFiles` was picked this turn — all carried
   *  from earlier turns (#4112). Material, not a forced route (#4897). */
  cloudFilesCarriedOnly?: boolean;
  /** Notebook documents handed over from the reader, authorized this turn. */
  notebookSources?: ResolvedNotebookSource[];
  /** None of `notebookSources` was picked this turn — all carried from earlier
   *  turns. Carried material is available but does not force a route (#4861). */
  notebookSourcesCarriedOnly?: boolean;
  /** @link pages picked in earlier turns of the thread (#4861). Unlike
   *  `attachedWebpageUrls` they are only crawled when the turn retrieves anyway. */
  carriedWebpageUrls?: string[];
  /**
   * URLs explicitly attached in the composer via the @link mention. Merged with
   * the classifier's auto-detected URLs and crawled through the scrape_url path.
   */
  attachedWebpageUrls?: string[] | undefined;
  currentDocument?: CurrentDocument | undefined;
  currentBoard?: CurrentBoard | undefined;
  currentCanvas?: CurrentCanvas | undefined;
  currentSharepic?: CurrentSharepic | undefined;
  /** Katalog-id aus einem `vorlage:`-Token — ungeprüft, der Sharepic-Pfad löst sie auf. */
  sharepicVorlageId?: string | undefined;
  userLocale?: UserLocale | undefined;
  clientPlatform?: ClientPlatform | undefined;
  visualBlocks?: VisualBlockKind[] | undefined;
  /** Sizes the client declared it can show, already resolved (`resolveSharepicSizes`). */
  sharepicSizes?: SharepicSize[] | undefined;
  customSystemPrompt?: string | undefined;
  roleBausteinActive?: boolean | undefined;
  /**
   * Die Profilrollen der Person. Der Rezept-Katalog leitet daraus ab, welche
   * Landesverbands-Rezepte das Modell überhaupt kennen darf — dieselbe
   * Zuteilung, die Agentura und das Mention-Menü anwenden.
   */
  userRoles?: readonly RoleLandesverbandInput[] | undefined;
  /** Die im Turn aktive Rolle (aufgelöste `roleRef`) — Quelle des LV-Rezept-Vorzugs. */
  activeRole?: RoleLandesverbandInput | null | undefined;
  /** Ausdrücklicher Landesverband des Projekts, in dem der Chat liegt. Siehe `ChatGraphState.projectLandesverband`. */
  projectLandesverband?: string | null | undefined;
  activeSkillMention?: string | undefined;
  /** Siehe `ChatGraphState.reasoningPreference`. */
  reasoningPreference?: ReasoningPreference | undefined;
  /** Gewählte Methoden-Rezepte (`skillRole === 'methode'`). Siehe `ChatGraphState.methodSkillMentions`. */
  methodSkillMentions?: string[] | undefined;
  /** Zeilen-id der gewählten Textform. Schlägt die Mention beim Nachschlag. */
  activeRecipeId?: string | undefined;
  userInstructions?: string | undefined;
  /** Anweisungen des Projekts, in dem der Chat liegt (`group_instructions`). */
  projectInstructions?: { projectName: string; text: string } | null | undefined;
  projectDocs?: ProjectCollabDoc[] | null | undefined;
  /** Aufgaben-Board des Projekts samt offenen Karten. Siehe `ChatGraphState.projectTaskBoard`. */
  projectTaskBoard?: ProjectTaskBoard | null | undefined;
  /** Nur im Chat mit einem Friend. Siehe `ChatGraphState.friendContext`. */
  friendContext?: FriendChatContext | null | undefined;
  /** Projekt des Threads samt durchsuchbarer Dokument-IDs. Siehe `ChatGraphState.project`. */
  project?: ChatProject | null | undefined;
  /** Ins Projekt des Threads geteilte Rezepte (`user_text_forms`-Ids). Siehe `ChatGraphState.projectRecipeIds`. */
  projectRecipeIds?: string[] | undefined;
  /** Projekt-Schalter „Nur Projekt-Rezepte verwenden". Siehe `ChatGraphState.projectRecipesExclusive`. */
  projectRecipesExclusive?: boolean | undefined;
  contextWindowTokens?: number | undefined;
}

/**
 * Internal state during graph execution.
 * Contains input (immutable after init), intermediate results, and metadata.
 *
 * NOTE: Does not include req/res - the graph is decoupled from HTTP.
 * Streaming is handled by the controller via @ai-sdk/langchain adapter.
 */
/** Ein Nachschlage-Schritt eines früheren Turns, so knapp wie der Schreiber ihn braucht. */
export interface PriorLookup {
  toolName: string;
  /** `query`, ersatzweise `url` des Aufrufs. */
  query: string | null;
  resultCount: number | null;
  failed: boolean;
}

export interface SiteScope {
  siteId: string;
  subdomain: string;
  title: string;
  /** Publishing is offered only to admins of the site. */
  role: 'admin' | 'editor';
  /** What the person had selected in the editor, by id. */
  selection: { pageId?: string; blockId?: string; itemId?: string } | null;
  /** The draft outline at the start of the turn (JSON), or null when too large or unreadable. */
  outline: string | null;
  /** The blog article open in the article editor, when the turn comes from there. */
  article?: { id: string; title: string } | null;
}

export interface ChatGraphState {
  /**
   * The search query was inherited from a prior turn because this turn's ask was
   * referential ("recherchiere das jetzt im Web"). Caps the research confidence:
   * an inherited subject is an inference, not the user's literal question.
   */
  searchQueryInherited?: boolean | undefined;

  /**
   * The material of this turn (pasted text, attachment, open document) contains
   * instruction-shaped markers. Set by the classifier, consumed by the answer
   * prompts to warn the model BEFORE it acts — the classifier already noticed
   * such payloads and simply passed them on.
   */
  injectionSuspected?: boolean | undefined;

  /**
   * Counterpart for PROSE verdicts: this `agentic` turn reached the loop
   * because the classifier's prose verdict (`produktion`, `direct`, …) goes
   * through `proseGoesToLoop`. Carries that verdict so the auto policy keeps
   * the prose lane and reasoning level (`reasoning: 'off'`) — without it a
   * poem ran with the `agentic` row's `low` (E3 run B, 05.11.2026: 5.5 → 12.9 s).
   * Only the model lookup reads it; routing and tools still see `agentic`.
   */
  loopDemotedFromProse?: SearchIntent | undefined;

  /**
   * The LLM classifier itself said this turn needs research (`needsResearch:
   * true`) and then picked `direct` anyway. Its own reasoning gave the game
   * away live: „ist eine Web-Recherche (web) notwendig, um die aktuellen
   * Vorwürfe zu identifizieren" — followed by `intent: direct`, zero searches,
   * and an answer that invented the facts.
   *
   * The turn goes to the loop (`turnPlan`), where the model decides with the
   * tools at hand whether to look it up.
   */
  classifierContradictedResearch?: boolean | undefined;

  // Input (immutable after initialization)
  messages: ModelMessage[];
  threadId: string | null;
  agentConfig: AgentConfig;
  enabledTools: Record<string, boolean>;
  /**
   * Background runs only (recurring tasks with `allow_writes`): create-type
   * confirm actions (see HEADLESS_DIRECT_WRITE_TYPES) execute directly instead
   * of being refused for lack of a thread. Deletes/shares/publishes are NOT
   * in that set and stay refused. Null/absent in interactive chat turns.
   */
  headlessAllowWrites?: boolean | undefined;
  userLocale: UserLocale;
  /** Client shell ('web'/'app') — distinct from `platform`, the social-post target. */
  clientPlatform: ClientPlatform;
  /**
   * Visual-block kinds the client draws (```bars etc.). Absent or empty for a
   * client that did not say — the answer prompt then teaches none of them.
   * Optional because a state saved before the field existed (a resumed
   * interrupt) does not carry it.
   */
  visualBlocks?: VisualBlockKind[];
  /** Sharepic sizes the client can show; absent on a state saved before the field existed. */
  sharepicSizes?: SharepicSize[];
  /** Tool family the thread's last substantive turn used (see ThreadToolContext). */
  lastToolContext?: ThreadToolContext | null;
  /**
   * The thread's recent artifacts, newest first — what {@link lastToolContext}
   * would be if it were a list instead of a single slot. `last_tool_context` is
   * OVERWRITTEN by every substantive turn, so a thread that produced a document
   * and then a sharepic has forgotten the document, and "kürze die Begründung"
   * has no deterministic door back to it. Built from message metadata by
   * `listThreadArtifacts`; empty when the thread produced none.
   */
  threadArtifacts?: ThreadToolContext[];
  /**
   * The artifact the edit-target resolver (`resolveEditTarget`) picked for THIS
   * turn among several in the thread; absent when it did not run or picked none.
   * The early sharepic branches read it: a pick of another artifact keeps them
   * out, even when the previous turn made a sharepic (#6215).
   */
  resolvedEditTarget?: ThreadToolContext | null;
  /**
   * The notebook of the thread's last successful `notebook_quellen` call
   * (`notebookIdFromSteps`). A follow-up tool ask that no longer names the
   * notebook pins the tool on it; the tool resolves the same id itself.
   */
  threadNotebookId?: string | null;
  /**
   * The notebook of a successful `notebook_quellen` call in the assistant turn
   * RIGHT BEFORE this one — null when that turn ran none. A short referential
   * follow-up („nun die vorletzte") continues that turn's tool work.
   */
  lastTurnNotebookId?: string | null;
  /**
   * The assistant turn RIGHT BEFORE this one tried to retrieve something and
   * every retrieval call failed (`priorTurnRetrievalFailed`). A short follow-up
   * („finde es") is then a retry and runs the loop instead of a tool-less lane.
   */
  lastTurnRetrievalFailed?: boolean;
  /**
   * Die Nachschlage-Schritte der letzten Turns dieses Threads, älteste zuerst
   * (`priorLookups`). Der Schreiber sieht sonst nur die Werkzeuge SEINES Turns
   * und beantwortete „hast du vorhin nachgesehen?" mit „in diesem Turn nicht"
   * (#3931).
   */
  threadLookups?: PriorLookup[];
  /**
   * Was der Assistenz-Turn DIREKT vor diesem gebaut oder bearbeitet hat
   * (Sharepic, Social-Post, Bild, Dokument, Tabelle). `lastToolContext`
   * taugt dafür nicht: `chat_threads.last_tool_context` überschreibt erst das
   * NÄCHSTE Artefakt, und
   * ohne diesen Adressaten wurde Tage später „Verbesser den Antrag" zur
   * Sharepic-Bearbeitung (Beta-Audit 30.09.2026). Eine Liste statt eines
   * Schalters je Art, weil jede Bearbeitungs-Weiche dieselbe Frage stellt —
   * siehe `priorTurnEditables`.
   */
  lastTurnEditables?: EditableArtifact[];
  /**
   * Das Artefakt, das der Assistenz-Turn DIREKT davor am Ende angeboten hat
   * („Soll ich daraus eine Präsentation machen?"), gelesen aus
   * `metadata.offer` (`artifactOffer.ts`). Null ohne Angebot.
   */
  lastTurnOffer?: ArtifactKindId | null;
  /**
   * Dieser Turn ist das „ja" auf {@link lastTurnOffer}: der Klassifikator hat
   * ihn dorthin geroutet, und die Erstell- und Lizenz-Tore lassen ihn durch,
   * obwohl der Text selbst nichts bestellt.
   */
  acceptedOfferKind?: ArtifactKindId | null;
  /** Last user text with mention tokens fully REMOVED — for regex heuristics
   *  that would false-positive on labels ("Bild generieren"). The messages on
   *  state carry the label form ("@Label") instead. */
  lastUserTextNoMentions?: string;
  /**
   * The artefact family this turn asked for AND forbade in the same breath —
   * set by the router's persistent-action gate when it demotes the intent.
   *
   * The demotion itself was silent in both directions, and that is what made it
   * dangerous. The model kept the ASK ("mach eine Präsentation") and lost the
   * TOOL, with nothing in the prompt saying why, so it helped the only way left
   * to it: on 02.08.2026 it wrote a base64 `data:`-block into the chat and told
   * the user to save it as `.pptx` (252 bytes, no ZIP central directory), then
   * — asked to fix that — invented `/office/7f9a3c2b-…`, which 404'd. The user
   * meanwhile saw a broken feature rather than an honoured instruction.
   */
  forbiddenArtifactAction?: ForbiddableArtifact | null;

  // Optional progress sink. Set by the controller for tools that produce
  // multi-phase progress (deep research). Pure callback — graph stays
  // HTTP-decoupled (no Response object on state).
  onResearchProgress?: ((message: string) => void) | undefined;

  // Attachment context
  /** Rendered from `turnMaterial` — read it, never assemble it by hand. */
  attachmentContext: string | null;
  turnMaterial: TurnMaterialItem[];
  imageAttachments: ImageAttachment[];
  threadAttachments: ThreadAttachment[];
  /** Set by `enrichContext` when the turn needs whole documents — see `WholeDocumentTurn`. */
  wholeDocument?: WholeDocumentTurn | null | undefined;
  hasTabularAttachment: boolean;
  /** See the input-side field. */
  hasSheetFile: boolean;
  /** See the input-side field: the tool-catalog gate for `cloud_files`. */
  cloudConnectionCount: number;
  /** See the input-side field: the tool-catalog gate for `atlassian`. */
  atlassianConnections: { jira: boolean; confluence: boolean };
  /** See the input-side field: this turn's fillable PDFs, name + base64. */
  pdfFormAttachments: Array<{ name: string; data: string }>;
  /** See `ChatGraphInput.turnTabularTexts`. */
  turnTabularTexts?:
    Array<{ name: string; text: string; mimeType?: string; data?: string }> | undefined;
  clientCanRunPython: boolean;
  clientCanUseTabularTool: boolean;
  clientCanRenderSharepic: boolean;
  computerUse?: ComputerUseRequest | undefined;

  // Notebook scoping (from @notebook mentions)
  notebookIds: string[];
  notebookCollectionIds: string[];
  /**
   * Document IDs scoped from user-owned notebook (UUID) mentions. Used by
   * searchNode to filter Qdrant hits to documents inside the mentioned
   * personal notebook(s). Ownership is verified upstream in the controller.
   */
  notebookDocumentIds: string[];

  // Default notebook scoping (from persistent UI selection)
  defaultNotebookCollectionIds: string[];
  // Document IDs from a user-owned notebook bound to the agent as its default.
  defaultNotebookDocumentIds: string[];
  // Notebook each user-notebook document came in through — becomes the hit's
  // `collectionId`, so the reader can open a collaborator's document.
  documentNotebookIds?: Record<string, string>;

  // Document scoping (from @datei mentions)
  documentIds: string[];

  // Document chat scoping (from @dokumentchat multi-select)
  documentChatIds: string[];
  // Dateiname je vektorisiertem Dokument dieses Turns (documentId → Name).
  //
  // Ein Anhang, der in DIESEM Turn hochgeladen wurde, steht noch in keiner
  // `threadAttachments`-Zeile — die entsteht erst nach der Antwort. Ohne diese
  // Karte fällt `buildDocumentSources` auf „Dokument 1" zurück, und der Name,
  // den der*die Nutzer*in gerade hochgeladen hat, taucht weder in den Quellen
  // noch in `dokumente_lesen` auf.
  documentChatLabels?: Record<string, string> | undefined;

  // Board context (from @board mentions)
  boardIds: string[];
  boardContext: string | null;

  // Sheet context (from @sheet mentions)
  sheetIds: string[];
  sheetContext: string | null;

  // Target sheet for a Tier-2.7 follow-up edit (lastToolContext pickup) — set
  // only by classifierNode's edit_sheet branch, distinct from sheetIds' @mention
  // scoping. See ChatGraphState.docMentionIds for the document equivalent.
  sheetEditId: string | null;

  // Collaborative document context (from @doc mentions)
  docMentionIds: string[];
  documentMentionContext: string | null;

  // Der Text, den der Einfache-Sprache-Agent in DIESEM Turn übertragen soll —
  // vom Router aus `resolveOriginalText` gesetzt, sonst null.
  //
  // Er existiert, damit Übertragung und Prüfung nachweislich denselben
  // Ausgangstext meinen. Ohne ihn liefen beide auseinander: der Antwortschritt
  // sieht den ganzen Thread (`formatThreadAttachmentsContext` spielt den
  // Volltext JEDES früheren Anhangs wieder ein), die Prüfkette nur den
  // aktuellen Turn. Am 13.08.2026 übertrug Schritt 1 deshalb den Artikel aus
  // dem vorigen Turn, während Schritt 3 gegen das frisch eingefügte Material
  // prüfte — der Bericht meldete folgerichtig „Halluzination, ABLEHNUNG" für
  // eine Fassung, die nur am falschen Original gemessen worden war.
  pipelineSourceText: string | null;

  // Wolke (Nextcloud) file refs selected via @wolke mentionable.
  // Downloaded + parsed inline at searchNode time; never persisted.
  wolkeFiles: WolkeFileRef[];

  // Connected-account (Nango) file refs selected via @connect mentionable.
  // Downloaded + parsed inline at searchNode time; never persisted.
  connectFiles: ConnectFileRef[];
  // True when every cloud file was carried from an earlier turn — same rule
  // as `notebookSourcesCarriedOnly`.
  cloudFilesCarriedOnly: boolean;

  // Notebook documents handed over from the document reader (own, shared or
  // system), re-authorized every turn in streamContext and carried per thread
  // (`chat_threads.notebook_source_refs`). Retrieved like attached documents.
  notebookSources: ResolvedNotebookSource[];
  // True when every notebook source was carried from an earlier turn: then they
  // are material the turn may use, not a reason to force the search route.
  notebookSourcesCarriedOnly: boolean;

  // @link pages from earlier turns — crawled only when the turn retrieves anyway.
  carriedWebpageUrls: string[];

  // URLs attached via the @link mentionable. The classifier unions these into
  // `detectedUrls` so the existing scrape_url path crawls them.
  attachedWebpageUrls: string[];

  // Current open document in the docs editor (primary context, not retrieval scope).
  // Set when chat is embedded in a document editor surface.
  currentDocument: CurrentDocument | null;

  // Live board state when chat is embedded in the boards editor surface. Primary
  // context for board Q&A; presence + edit keywords route to edit_current_board.
  currentBoard: CurrentBoard | null;

  // Live canvas state when chat is embedded in the sharepic studio sidebar.
  // Primary context for sharepic Q&A (`text` is injected as AKTUELLES DOKUMENT)
  // and the target of the loop's `edit_document` tool on the canvas surface
  // (`snapshot`/`capabilities` feed runCanvasSuggest).
  currentCanvas: CurrentCanvas | null;

  // The chat card in Sharepic-Modus („Im Chat bearbeiten"): the default
  // target of the loop's sharepic tools. Null when no card is open.
  currentSharepic: CurrentSharepic | null;

  // Sharepic-Vorlage, die die Person per `@vorlage` gewählt hat (Katalog-id aus
  // dem Token, noch nicht gegen den Katalog geprüft). Ein frisches Sharepic
  // füllt dann dieses Layout statt frei zu entwerfen.
  sharepicVorlageId: string | null;

  // Custom system prompt (replaces entire agent system prompt when set)
  customSystemPrompt: string | null;

  // customSystemPrompt is a CATALOGUE role's baustein (server-side persona),
  // not a user-typed prompt. Keeps the loop's recipe self-loading mounted:
  // suppressing recipes protects user personas, not our own role bausteine.
  roleBausteinActive: boolean;

  // Profilrollen der Person. Quelle der Landesverbands-Zuteilung im
  // Rezept-Katalog: leer heißt „keine Landesgeschäftsstellen-Rolle" und damit
  // keine LV-Rezepte — dieselbe Regel wie in Agentura und im Mention-Menü.
  userRoles: readonly RoleLandesverbandInput[];

  // Die im Turn aktive Rolle (aufgelöste `roleRef`), `null` bei „Ohne Rolle".
  // Quelle des LV-Rezept-Vorzugs (`preferredLvRecipeMention`) — anders als
  // `userRoles`, das nur die Sichtbarkeit regelt.
  activeRole: RoleLandesverbandInput | null;

  // Ausdrücklicher Landesverband des Projekts, in dem der Chat liegt
  // (`groups.landesverband`). Schlägt `activeRole` im LV-Rezept-Vorzug.
  projectLandesverband?: string | null;

  // Mention key of the active skill (e.g. 'instagram'). When set, respondNode
  // appends the skill's `skillSystemPrompt` as an additive section.
  activeSkillMention: string | null;

  // „Nachdenken“ der Person für das Modell dieses Turns (`reasoningPreferenceOf`):
  // `on` verlangt es, `off` hält es kurz, `auto`/null überlässt es der Regel.
  // Angewendet in `resolveModel` und in der Loop-Lane.
  reasoningPreference: ReasoningPreference | null;

  // Methoden-Rezepte des Turns (Bundestag-Recherche, Rechtsstand): sie regeln
  // Recherche, Belege und Zitierweise und belegen NICHT den exklusiven
  // Textsorten-Platz `activeSkillMention` — eine Bürgeranfrage mit
  // Bundestag-Recherche braucht beide. Gesetzt aus der Wahl der Person
  // (`skill:`-Token/Composer, streamContext) und aus `activatesSkill` einer
  // Erwähnung wie `@bundestag` (forcedIntentStage). Geladen im Single-Pass von
  // `buildSystemMessage`, im Loop über die Rezept-Registry (`catalogAssembly`).
  methodSkillMentions?: string[];

  // Zeilen-id der gewählten angelernten Textform. Sie ist der stabile
  // Schlüssel: eine Umbenennung der Mention tauscht das Rezept damit nicht
  // still aus. Gesetzt schlägt sie die Mention im Nachschlag
  // (`resolveRecipeBody`) und zählt wie diese als ausdrückliche Wahl.
  activeRecipeId: string | null;

  // Nachvollziehbarkeit: die Rezepte, die diesen Turn tatsächlich geformt
  // haben. Gesetzt von `buildSystemMessage` (Prompt-Tür: explizite/implizite
  // Mention oder Agent-Default) bzw. vom Loop aus der Rezept-Registry
  // (`rezept_laden`). Wandert in die `done`-Metadaten und die persistierte
  // Nachricht, damit die Oberfläche dezent ausweisen kann, welche
  // Schreibvorgabe galt.
  // `id` ist die Zeile, die den Turn getragen hat — vorhanden nur für eine
  // angelernte Textform, weggelassen (nicht `null`) für einen Systemrumpf und
  // für die Registry-Einträge des Loops, die keine id führen.
  /** Loop turns only. Surfaces on the `done` event; the only value since #5441. */
  loopMode?: 'unified';
  usedRecipes?: { mention: string; title: string; source: 'system' | 'user'; id?: string }[];
  // Die Titel der Vorlagen, die `vorlagen_vorschlagen` in diesem Turn als
  // Galerie gezeigt hat. Der Reparatur-Schreiber erfährt davon nur hierüber
  // (`buildArtifactNotes`), und `vorlagenOffer` bietet sie nicht noch einmal an.
  vorlagenShown?: string[];
  /** Grant cards for drifted connector tools this turn (mcpCatalog), persisted
   *  as message metadata `toolGrants` so the card survives a reload. */
  toolGrants?: McpToolGrant[];

  // User profile instructions (from profiles.custom_prompt, additive to all modes)
  userInstructions: string | null;

  // Anweisungen der Projekt-Admins für alle Chats im Projekt (group_instructions).
  projectInstructions: { projectName: string; text: string } | null;
  /** Shared docs of the thread's project, titles only (`projectCollabDocs.ts`). */
  projectDocs: ProjectCollabDoc[] | null;
  /**
   * Das Aufgaben-Board des Projekts (`groups.task_board_id`) mit den fälligsten
   * offenen Karten (`projectTaskBoard.ts`). Der Prompt nennt sie, der Loop hält
   * `boards_tasks` sichtbar. `null` ohne Projekt oder ohne Board.
   */
  projectTaskBoard?: ProjectTaskBoard | null;
  /**
   * Nur im Chat mit einem Friend: offene Karten und verbundene Ordner der
   * Person für den Prompt, dazu ihr fester Konnektor (`friendChatContext.ts`).
   */
  friendContext?: FriendChatContext | null;
  /**
   * Das Projekt, in dem der Chat liegt (Zugriff wie `projectThreadScopeSql`),
   * mit den Dokument-IDs seines Suchbereichs (Dateien + indexierte Docs). Der
   * Loop hält damit die Projekt-Werkzeuge sichtbar (`catalogAssembly`) und
   * sucht gezielt (`groups` action="search"). `null` außerhalb von Projekten.
   */
  project: ChatProject | null;

  // Rezepte, die ins Projekt des Threads geteilt sind: der Loop listet sie im
  // Katalog als eigenen Block vor den übrigen (`renderRecipeCatalog`).
  projectRecipeIds?: readonly string[];
  // Projekt-Schalter `groups.recipes_exclusive`: der Katalog führt an
  // Textsorten nur die Projekt-Rezepte (`prioritizeProjectRecipes`).
  projectRecipesExclusive?: boolean;

  // The person's explicit memory for this turn (services/memory). `memoryContext`
  // is the rendered, numbered text the prompt shows; `memories` is the same
  // list as data, so the `memory` tool can resolve "Nr. 3" to a row id.
  memoryContext: string | null;
  memories: RenderedMemory[] | null;
  memoryEnabled: boolean;
  /** „Temporärer Chat": the reason `memoryEnabled` is false, named in the
   *  honesty note when the person asks to be remembered. */
  temporaryChat?: boolean;
  /** profiles.scheduled_tasks_enabled — without it no `recurring_tasks` tool and no pin. */
  scheduledTasksEnabled: boolean;
  /** Sites unlocked for the person (`isUserSitesEntitled`), read fresh per turn, web only. */
  sitesEntitled?: boolean;
  /** May create Terminumfragen (`profileMayUseSchedulePolls`), read fresh per turn. */
  schedulePollsEntitled?: boolean;
  /**
   * May set up Website Chatbots (`profileMayUseChatbots`: Sites, instance switch and, while
   * the gate stands, instance admin), read fresh per turn. Mounts the `chatbot_*` tools.
   */
  chatbotsEntitled?: boolean;
  /**
   * The site open in the Sites editor, when the turn comes from its AI sidebar
   * (`currentSite` on the request, editor role checked in `streamContext`). The
   * site tools are mounted directly and bound to it (`routes/chat/agents/siteTools.ts`).
   */
  siteScope?: SiteScope | null;
  /**
   * The turn comes from the site creator (/sites/erstellen, `siteCreate` on the request,
   * entitlement checked in `streamContext`): the loop leads through a new Website, sketches it
   * with `site_skizze` and builds it with `site_anlegen`. Never set next to `siteScope`.
   */
  siteCreate?: boolean;
  memoryRetrieveTimeMs: number;

  // Chat history context (from past conversation search, injected by controller)
  chatHistoryContext: string | null;

  // Compound query detection (notebook + skill → gather-then-apply pipeline)
  isCompound: boolean;
  gatherSources: GatherSource[];

  // Multi-document chat: every document the user is referencing this turn,
  // normalized from documentIds | documentChatIds | docMentionIds | notebookIds |
  // threadAttachments | currentDocument. Source-of-truth for per-doc retrieval.
  documentSources: DocumentSource[];
  /** Die kurzen benannten Seiten dieses Turns, schon gelesen von
   *  `ingestNamedPages` (die langen sind Dokumente geworden). Gesetzt heißt:
   *  `seedAttachedPages` holt nichts mehr selbst. Nur für diesen Turn. */
  prefetchedPages?: SearchResult[] | undefined;

  // Per-source retrieval results, keyed by DocumentSource.id. Populated by
  // searchNode when documentSources.length >= 1; consumed by rerankNode (group
  // rerank with per-source budget) and respondNode (labeled context blocks).
  perSourceResults: Record<string, SearchResult[]>;

  // How respondNode should structure the answer for multi-doc cases.
  // Null when single-doc / no-doc — preserves existing behaviour.
  synthesisMode: SynthesisMode;

  // Classification output
  intent: SearchIntent;
  secondaryIntent: SearchIntent | null;
  searchSources: SearchSource[];
  searchQuery: string | null;
  subQueries: string[] | null;
  // URLs the user pasted into the message. Set by the classifier when the active
  // agent has 'scrape' enabled; consumed by searchNode's 'scrape_url' case to crawl
  // the pages and inject their content as context/citations.
  detectedUrls: string[];
  reasoning: string;
  contentType: string | null;
  documentSubtype: string | null;
  targetGroupName: string | null;
  /**
   * What a create_* turn should be ABOUT, resolved by the classifier against the
   * conversation history.
   *
   * Single-pass generators (sharepic, image, pdf, sheet, presentation) read only
   * the last user message, so "jetzt noch ein normales sharepic" produced an
   * artifact about the instruction. The classifier already runs on exactly these
   * vague follow-ups with the history in context (`isVagueFollowup` in
   * classifierNode) — this is that call answering the question instead of the
   * subtractive word-list heuristic in referentialTopic.ts, which stays as the
   * fallback for when no LLM classification happened.
   */
  creationTopic: string | null;
  hasTemporal: boolean;
  complexity: 'simple' | 'moderate' | 'complex';

  /**
   * Output contract detected on the last user message (`detectTaskShape` in
   * routes/chat/agents/taskShape.ts): `code` for machine-readable output
   * (JSON/YAML/code/fences, incl. the sticky edit-follow-up after a code
   * answer), `strict_format` for explicitly checkable format orders ("genau
   * drei Sätze", "ohne Einleitung"). Set by the contract router after
   * classification; consumed by `resolveAutoSelection` as a lane override on
   * the neutral intents. Orthogonal to `intent` and `complexity` on purpose —
   * it describes the answer's FORM, not the task.
   */
  taskShape?: 'code' | 'strict_format' | null;

  /**
   * The user asked for a thorough/deep research in so many words — the ONLY route
   * to the engine's expensive `deep` setting (`tiefenrecherche`).
   *
   * Set deterministically in the classifier's post-pass (`isExplicitDeepRequest`),
   * not by the LLM: it gates a paid setting, so it has to be inspectable and
   * testable without a model in the loop. Deliberately NOT derived from
   * `complexity` — that used to buy the deep tier, and since `detectComplexity`
   * returns `complex` for any "vergleich"/"ausführlich" in the text, the most
   * expensive engine setting had become the default for ordinary questions.
   */
  explicitDeepRequest: boolean;

  /**
   * The user typed `@deepresearch`. The ONLY route from the chat to the research
   * agent (`deepAgentTurn`), which runs for minutes and writes a dossier — hence
   * a daily quota.
   *
   * Not a classifier output and not derivable from the wording: an intent a model
   * inferred cannot be a spending authorisation. Set in the router from the
   * mention token, checked against the quota in `intentExecutionService`.
   * Optional so existing state initialisations stay valid — absent means "not
   * requested", which is the safe reading.
   */
  deepResearchRequested?: boolean;

  /**
   * The finished `@deepresearch` answer — the agent's summary, or the notice that
   * it could not deliver — set only when the gated path ran.
   *
   * Present means the answer is ALREADY WRITTEN and must be served verbatim: the
   * router streams it as the assistant message and skips synthesis entirely.
   * Running a model over it would paraphrase it, cost a second LLM pass, and
   * break the [N]↔source-order coupling this path relies on.
   */
  deepResearchAnswer?: string | null;

  /**
   * Domains the user named for THIS turn ("such auf zeit.de und orf.at"), from the
   * deterministic `extractDomainScope` heuristic — no classifier field, no prompt
   * budget.
   *
   * Deliberately not sticky. A scope that quietly keeps applying to later questions
   * is worse than none: the user sees results going missing with no way to tell
   * why. It is also visible in the tool card, so a wrong extraction is correctable
   * rather than mysterious.
   *
   * Collides with `detectedUrls` by design and loses to it: a bare domain is a
   * search restriction, a full URL with a path is a read instruction (`scrape_url`).
   */
  webSiteScope?: { include: string[]; exclude: string[] } | null;

  /**
   * The browser session a `website_erkunden` call ran this turn (steps,
   * screenshots, summary — asset URLs only, never base64). Set by the tool,
   * persisted as `metadata.browserSession` so the session view survives a
   * reload.
   */
  browserSession?: BrowserSessionMeta;

  // Clarification (HITL interrupt)
  needsClarification: boolean;
  clarificationQuestion: string | null;
  clarificationOptions: string[] | null;
  /**
   * Which question was asked, when the ANSWER has to be routed rather than
   * merely used as a search topic. `graphic_kind` means "Sharepic, KI-Bild or
   * Diagramm?" — the answer names an artifact, so the resume must re-classify
   * the combined text instead of taking the generic ask_human path (which
   * rewrites `direct`/`image` to `search`).
   */
  clarificationKind?: 'graphic_kind' | undefined;

  // Metadata filters extracted by classifier (for Qdrant filtering)
  detectedFilters: SubcategoryFilters | null;

  // Search results (accumulated)
  searchResults: SearchResult[];
  citations: Citation[];
  searchCount: number;
  maxSearches: number;

  /**
   * The sources on this turn were REHYDRATED from earlier turns of this thread
   * (getRecentThreadSources) — nothing was searched now. Discriminates the one
   * case where a `direct` turn may cite [N] at all, and swaps the "claim no
   * research" honesty note for the carried-source variant. Without it the
   * prompt would hand the model a source block and a citation instruction next
   * to an order not to mention any sources.
   */
  sourcesCarriedFromThread?: boolean;

  // Research brief (compressed research intent for complex queries)
  researchBrief: string | null;

  // Rich examples result, kind-segmented (set by search node for examples /
  // pressemitteilung_examples intents). Persisted into the matching tool-call
  // `result.examples` so PressemitteilungExamplesCard can render title/body/lv
  // /url; the generic ToolCallUI also reads `examples`.
  examplesResult: ExamplesToolResult | null;

  // Quality gate (iterative search)
  qualityScore: number;
  qualityAssessmentTimeMs: number;
  topRerankScore: number | null;

  // Reliability flags & structured error log. Sources 'web' / 'search' /
  // 'documents:*' mean a search backend was unreachable; soft LLM-stage
  // failures (briefGenerator, qualityGate, rerank) also append here but say
  // nothing about source availability — filter with isSourceAvailabilityError
  // before telling anyone the sources were down.
  searchErrors: SearchErrorEntry[];
  briefGenerationFailed: boolean;
  rerankFailed: boolean;
  /** LLM classification failed and the heuristic took over — same turn, worse
   *  routing (no multi-source search, no metadata filters). */
  classifierDegraded?: boolean;

  /**
   * Degradations the ANSWER must own up to.
   *
   * A warning event is telemetry; it does not stop the model from confidently
   * presenting a degraded turn as a complete one. These notes are rendered into
   * the system prompt so the reply itself says what was missing — the same
   * mechanism the unreachable-sources block uses, generalised.
   */
  degradationNotes: DegradationNote[];

  // Image generation
  imagePrompt: string | null;
  imageStyle: ImageStyle | null;
  imageEditStyle: ImageEditStyle | null;
  generatedImage: GeneratedImageResult | null;
  imageTimeMs: number;
  imageEditDescriptions: { original: string | null; edited: string | null } | null;

  // Compound generation (agentic loop): mount signal for the generation fat
  // tools and their per-turn result (shared-ref merge, like generatedImage).
  compoundGeneration?: boolean;
  // Which generation fat tool to mount — derived from intent OR (for a demoted
  // `agentic` turn) the text noun, so "mach mir eine Tabelle draus" still mounts
  // create_sheet even though the intent is `agentic`, not `create_sheet`.
  // Die Art selbst ist die Registry-Union, nicht ein zweites handgeschriebenes
  // Literal: dieses Feld war der siebte Schreiber derselben Menge, und ein hier
  // fehlender Wert hätte im Katalog stumm kein Werkzeug montiert.
  compoundGenerationKind?: ArtifactKindId | null;
  // Die Art wurde bestellt, nicht nur genannt. `false` heisst: Werkzeug montiert,
  // aber `forceCompoundGeneration` holt es nicht nach — der Planer entscheidet.
  compoundGenerationOrdered?: boolean;
  // Der Thread arbeitet noch an einem Sharepic (`threadWorksOnSharepic`): die
  // dafür gewählten, inzwischen mitgeführten Wolke-Fotos gehören zum Auftrag.
  sharepicInProgress?: boolean;
  // Der Turn meint das zuletzt im Thread erzeugte Bild (`addressesThreadImage`):
  // ein Sharepic bekommt es als eigenes Foto, ein Dokument, eine Präsentation
  // oder ein PDF als Bild im Material („pack dieses Bild in ein Sharepic").
  takesThreadImage?: boolean;
  // Picked material with text (not only photos) went to the loop as material
  // (`classifyPickedMaterial`): an empty up-front seed forces the first planner
  // step onto its readers, as the forced search used to guarantee.
  readsPickedMaterial?: boolean;
  // Compound "research + edit the OPEN artefact" (editor sidebars): runs the
  // research loop, then feeds the gathered sources to the `edit_document` tool
  // as reference material. Synth writes only a short confirm.
  compoundEdit?: boolean;
  // Tool-based editor edit: the resolved editor surface whose `edit_document`
  // tool the loop mounts. Null/undefined means the turn has NO edit path at all
  // (a kill-switch in `decideEditToolLoop` held it back) — `buildArtifactNotes`
  // makes the model say so rather than answer as if it had edited.
  /** Der Klassifikator hat einen Auftrag an ein vorhandenes Artefakt mit
   *  Loop-Werkzeugen erkannt (Tabelle, Präsentation, Explainable, Dokument) —
   *  der erste Schritt muss eines davon rufen (`artifact_edit_order`). */
  artifactEditOrder?: boolean;
  /** Der Turn davor endete mit einer Werkzeug-Rückfrage (`needsConfirmation`,
   *  confirmGate) — ein knappes „ja" ist dann die Zustimmung dazu. */
  lastTurnPendingConfirm?: boolean;
  /** Werkzeug und Argumente dieser Rückfrage. Ein bestätigter Aufruf nimmt
   *  sie statt neuer — live 11.10.2026 schickte das Modell auf „ja" die
   *  Ersetzungen einer älteren Rückfrage. */
  lastTurnPendingEdit?: { toolName: string; args: Record<string, unknown> } | null;
  /** Set only by the MCP server (`makeMcpPersonalCtx`): there the client asks the person
   *  itself, so `confirm=true` is the consent and no chat thread is needed (`confirmGate`).
   *  Absent = chat. A headless run has neither and stays refused. */
  confirmMode?: 'mcp';
  /** Rückfragen der Bearbeitungswerkzeuge in DIESEM Turn (confirmGate) — der
   *  Schreiber zeigt sie knapp, statt das Artefakt neu auszuschreiben. */
  chatArtifactQuestions?: string[] | null;
  editToolSurface?: 'doc' | 'sheet' | 'presentation' | 'board' | 'canvas' | 'pdf' | null;
  // Human summary of edits the edit_document tool made THIS turn (set by
  // editorTools). Feeds the synth prompt so the model confirms the change in
  // past tense instead of writing empty text (→ fallback) or a false "I can't".
  editorEditsSummary?: string | null;
  /** pdf surface: number of `set_field` ops emitted this turn (silent-model fallback wording). */
  editorFieldFillCount?: number | null;
  // Set when the sharepic spec edit ran and came back unchanged: the sentence
  // the writer must relay instead of claiming a change it never saw.
  editorEditUnchanged?: string | null;
  // The same outcome for the person: why nothing changed, when it is known.
  editorEditUnchangedReason?: string | null;
  // Summaries of chat sharepics `edit_sharepic` revised THIS turn. The repair
  // writer has no tool returns — without the note it fed, the writer denied
  // an edit that had landed (live 11.10.2026).
  chatSharepicEdits?: string[] | null;
  // What the last `edit_sharepic` call's redraft itself reported it did NOT carry out of
  // the wish (the draft's `offen`; model text): the writer names it in one sentence instead
  // of confirming the whole wish. Each call sets or clears it.
  chatSharepicUnmet?: string | null;
  /** Erfolgreiche Änderungen der Loop-Werkzeuge an Tabelle, Präsentation,
   *  Explainable oder Dokument in diesem Turn — die Sätze, die der Schreiber
   *  bestätigen muss (artifactNotes). Der werkzeuglose Schreiber sieht keine
   *  Werkzeug-Ergebnisse; ohne sie schrieb er live „kann ich nicht vornehmen". */
  chatArtifactEdits?: string[] | null;
  // The `check_sharepic` review of THIS turn (set by the client-tool resume).
  // Feeds the writer note and answers a repeated call without a second pause
  // (live 11.10.2026: the resumed loop checked again, and a writer without
  // tool returns said it had not checked anything).
  sharepicCheck?: Record<string, unknown> | null;
  sharepicVariants?: SharepicVariant[] | null;
  // Presentation/sheet/text-doc fat tool result (compound turns) — lifted by the
  // router into the persisted assistant message's `createdDocument` metadata.
  createdDocument?: CreatedDocument | null;
  // The spec the `create_pdf` tool rendered from this turn. A PDF ships as
  // finished bytes, so this is the only thing a later edit can build on —
  // lifted by postResponseService into the message's `pdfSpec` metadata.
  createdPdfSpec?: unknown;
  // Board fat tool result (compound turns) — boards have no `document_created`
  // card path, so this is lifted into the loop's `done` event (boardId +
  // boardGeneratedStructure) the way the single-pass board handler does.
  createdBoard?: { boardId: string; title: string; boardGeneratedStructure: unknown } | null;

  // Document summarization
  summaryContext: string | null;
  summaryTimeMs: number;

  // Scopes the agentic tool-loop to one connected server (its `mcp_servers.id`),
  // set by a `@notion`/`@brevo` mention (router) or a conservative classifier
  // hint. Null = run over all enabled servers.
  mcpServerScope?: string | null | undefined;

  // Das WERKZEUG, das eine @-Erwähnung dieses Turns festgezurrt hat. Gesetzt von
  // `forcedIntentStage` neben `mcpServerScope` und aus demselben Grund: der Loop
  // muss wissen, was die Person GEWÄHLT hat, und `state.intent` allein sagt das
  // nicht — ein Klassifikator-Verdikt sieht dort genauso aus.
  //
  // Zwei Leser, beide im Loop: das Werkzeug wird dem Modell beim NAMEN
  // angekündigt (`buildPinnedToolNote`, nicht erzwungen), und der Pin selbst
  // zwingt den Turn in die Schleife (`turnPlan`) — dort und nur dort gibt es
  // Werkzeuge. Ein Werkzeugname und keine `ChatIntentId`, damit eine Erwähnung
  // eine Fähigkeit festzurren kann, deren Intent stillgelegt ist (`@umfragen`).
  // Null/abwesend = niemand hat gewählt.
  mentionPinnedTool?: string | null | undefined;

  // Die ARTEFAKTART, die eine `@…-erstellen`-Erwähnung dieses Turns festgezurrt
  // hat. Zweite Hälfte desselben Gedankens wie `mentionPinnedTool`, für die eine
  // Erwähnungsfamilie, die kein Werkzeug benennt, sondern eine Art.
  //
  // Warum sie nötig ist: keines der fünf Token setzt `forcedTool`, weil ein
  // Verbund-Turn („recherchiere X und mach eine Tabelle daraus") gerade NICHT
  // die direkte Erstellroute nehmen soll. Ohne diesen Pin leitet `turnPlan` die
  // Art dann neu aus dem Substantiv im Text ab — `@sheet-erstellen` ergab eine
  // Tabelle also nur, solange das Wort „Tabelle" auch dastand.
  mentionPinnedArtifactKind?: ArtifactCreateKind | null | undefined;

  // Ein Auftrag, ein Rezept oder einen Grünerator-Agenten ANZULEGEN — gesetzt
  // vom Klassifikator (`tier2_agentura_create`) neben `intent: 'agentic'`.
  // Gegenstück zu `mentionPinnedTool` ohne dessen zweite Hälfte: der Turn MUSS
  // in die Schleife (nur dort sind `recipes`/`user_agents` montiert, `agentic`
  // hat keinen Einzeldurchlauf), auch mit gewähltem Notebook — aber der erste
  // Aufruf wird NICHT erzwungen. Ein Pin erzwänge ihn, und dann legte ein
  // Fehlalarm ohne Rückfrage ein Rezept an, bzw. das Rezept entstünde, bevor
  // das gewählte Notebook gelesen ist.
  agenturaCreateOrder?: boolean | undefined;

  // Deterministic computation (set by computeNode; null when nothing computable)
  computedResult: ComputeData | null;
  computedResultTimeMs: number;
  /** True when computedResult answers THIS turn's question (run_python resume /
   *  computeNode) — respondNode then suppresses code-emission guidance. A
   *  computedResult forwarded from the previous turn (lastComputeStore) leaves
   *  this unset so a new follow-up computation can still emit code. */
  computedResultFresh?: boolean | undefined;

  // Chart generation
  chartData: ChartData | null;

  // Response generation
  responseText: string;
  streamingStarted: boolean;

  // Context window awareness (from model registry)
  contextWindowTokens: number;

  // Metadata for observability
  startTime: number;
  classificationTimeMs: number;
  searchTimeMs: number;
  rerankTimeMs: number;
  searchedCollections: string[];
  responseTimeMs: number;
  error: string | null;
}

/**
 * Output from the ChatGraph after completion.
 * This is what the controller receives after graph execution.
 */
export interface ChatGraphOutput {
  success: boolean;
  threadId: string | null;
  responseText: string;
  citations: Citation[];
  generatedImage?: GeneratedImageResult | null | undefined;
  metadata: {
    intent: SearchIntent;
    searchCount: number;
    totalTimeMs: number;
    classificationTimeMs: number;
    searchTimeMs: number;
    rerankTimeMs?: number | undefined;
    searchedCollections?: string[] | undefined;
    appliedFilters?: SubcategoryFilters | null | undefined;
    imageTimeMs?: number | undefined;
    memoryRetrieveTimeMs?: number | undefined;
    responseTimeMs: number;
  };
  error?: string | undefined;
}

/**
 * Gather sources for compound queries.
 * When a user combines a data source (@notebook) with a skill (@pressemitteilung),
 * the classifier returns which sources to gather context from before response generation.
 */
export type GatherSource = 'notebook-search' | 'web-search' | 'research';

/**
 * Classification result from the classifier node.
 */
export interface ClassificationResult {
  intent: SearchIntent;
  secondaryIntent?: SearchIntent | null | undefined;
  searchSources?: SearchSource[] | undefined;
  searchQuery: string | null;
  subQueries?: string[] | null | undefined;
  filters?: SubcategoryFilters | null | undefined;
  reasoning: string;
  contentType?: string | null | undefined;
  /**
   * The classifier's own verdict on whether facts have to be looked up. Was
   * requested from the model, logged once and then dropped on the floor for the
   * field's entire lifetime — see `classifierContradictedResearch` in
   * ChatGraphState for what that cost.
   */
  needsResearch?: boolean | undefined;
  needsClarification?: boolean | undefined;
  clarificationQuestion?: string | undefined;
  clarificationOptions?: string[] | undefined;
  clarificationKind?: 'graphic_kind' | undefined;
  gatherSources?: GatherSource[] | undefined;
  documentSubtype?: string | null | undefined;
  targetGroupName?: string | null | undefined;
  /** See ChatGraphState.creationTopic. Null whenever no LLM classification ran. */
  creationTopic?: string | null | undefined;
}

/**
 * Chart data for visualization (SSE `chart_data`). Derived from the canonical
 * Zod schema in @gruenerator/contracts (chatStreamEvents) — the single source of
 * truth shared with the frontend parser.
 */
export type ChartData = ChartPayload;

/**
 * Generic renderable HTML/SVG artifact (SSE `artifact`), rendered in a sandboxed
 * side panel. Derived from the canonical contracts schema — no hand-duplication.
 */
export type ArtifactData = ArtifactPayload;

/**
 * Deterministic calculation result (SSE `compute`). Produced by computeEngine in
 * plain JS — never by the LLM — and rendered as a transparent "Berechnung" card.
 * Derived from the canonical contracts schema — no hand-duplication.
 */
export type ComputeData = ComputePayload;

/**
 * Confirm action types for HITL (Human-In-The-Loop) confirmation.
 * Used when the agent wants to perform a side-effect that requires user approval.
 */
// Wire enum shared with the chat clients — single source in @gruenerator/contracts.
export type { ConfirmActionType };

/**
 * Type-safe payloads for each confirm action type.
 */
export interface SaveAsDocPayload {
  content: string;
  title: string;
  subtype: string;
}

export interface ModifyDocPayload {
  docId: string;
  newContent: string;
}

/** `edit_document_text` behind a confirm card: exactly the replacements the person saw. */
export interface EditDocTextPayload {
  documentId: string;
  ersetzungen: Array<{ alt: string; neu: string }>;
}

export interface ModifyBoardPayload {
  boardId: string;
  /** Read back from the stored action — `confirmController` re-checks each with `isNewBoardCard`. */
  rows: NewBoardCard[];
  responseText: string;
}

export interface ShareDocPayload {
  docId: string;
  docTitle: string;
  groupId: string;
  groupName: string;
  permissionLevel: 'viewer' | 'editor';
}

export interface CreateGroupPayload {
  name: string;
  description: string | null;
}

/** Projekt des Chats (`ChatGraphState.project`). */
export interface ChatProject {
  id: string;
  /** Name des Projekts — das Werkzeug `memory` nennt ihn dem Modell für die Bestätigung. */
  name?: string;
  /** Suchbereich: fertige Dateien + indexierte Docs, nach Zugriff geprüft. */
  documentIds: string[];
}

/** Bestätigter Text, den der Chat als Datei ins Projekt legt (`groups` action="add_text"). */
export interface AddProjectTextPayload {
  groupId: string;
  groupName: string;
  title: string;
  content: string;
}

/** Eine Antragsgrün-Seite auf antragsgruen.de (`services/antragsgruen/hosting/`). */
export interface CreateAntragsgruenSitePayload {
  title: string;
  organization: string;
  subdomain: string;
  agenda?: AntragsgruenAgendaEntry[] | null;
}

/** Ein Tagesordnungspunkt, wie ihn `services/antragsgruen/hosting/agenda.ts` setzt. */
export interface AntragsgruenAgendaEntry {
  code: string | null;
  title: string;
  time: string | null;
  motions: boolean;
}

export interface SetAntragsgruenAgendaPayload {
  subdomain: string;
  entries: AntragsgruenAgendaEntry[];
}

/** Ein Antrag auf einer über den Grünerator angelegten Antragsgrün-Seite. */
export interface CreateAntragsgruenMotionPayload {
  subdomain: string;
  title: string;
  text: string;
  reason: string | null;
  organization: string | null;
  agendaItem?: string | null;
}

export interface JoinGroupPayload {
  joinToken: string;
  groupName: string;
}

/**
 * Eine Wolke-Verbindung anlegen. Der Link IST das Zugangsmittel, deshalb liegt
 * er bis zur Zustimmung nur im Redis-Pending-Eintrag und nie in einer
 * Modellantwort.
 */
export interface AddCloudConnectionPayload {
  shareLink: string;
  label: string | null;
  host: string;
  /** Einträge in der Wurzel zum Zeitpunkt der Prüfung — die Karte zeigt sie. */
  entryCount: number | null;
}

/**
 * Umbenennen, Verschieben und Aufräumen in einer Wolke-Verbindung, nach
 * Bestätigung ausgeführt von `NextcloudShareWriter.reorganize`. Die Schritte
 * stehen hier, damit die Karte genau das ausführt, was sie gezeigt hat.
 */
export interface WolkeReorganizePayload {
  connectionId: string;
  connectionLabel: string;
  operations: CloudWriteOp[];
}

/**
 * Einen Wolke-Ordner an ein Notebook hängen und die erste Charge importieren.
 * `collectionId === null` heißt: das Notebook wird beim Bestätigen erst
 * angelegt (`create` mit `wolkeFolder`). `audience` kommt aus der Sitzung des
 * Werkzeugs, weil `executeAction` keinen Request mit Profil-Locale hat.
 */
export interface AttachWolkeFolderPayload {
  collectionId: string | null;
  notebookName: string;
  description: string | null;
  audience: UserLocale;
  shareLinkId: string;
  shareLabel: string;
  folderPath: string;
  folderName: string;
  includeSubfolders: boolean;
  /** Stand der Vorschau — die Karte zeigt sie, der Import zählt selbst neu. */
  fileCount: number;
  alreadyImported: number;
}

/** Der Patch geht unverändert an `applyNotebookVisibility`. */
export interface SetNotebookVisibilityPayload {
  collectionId: string;
  notebookName: string;
  share_mode?: NotebookShareMode;
  edit_policy?: NotebookEditPolicy;
  is_public?: boolean;
  public_ownership?: PublicOwnership | null;
}

export interface ShareNotebookPayload {
  collectionId: string;
  notebookName: string;
  groupId: string;
  groupName: string;
}

/**
 * Ein Projekt öffentlich listen oder wieder privat stellen — geht unverändert
 * an `setGroupVisibility`. Öffentlich heißt: in „Projekte entdecken" sichtbar
 * und Beitrittsanfragen möglich, deshalb eine Karte.
 */
export interface SetGroupVisibilityPayload {
  groupId: string;
  groupName: string;
  is_public: boolean;
  audience: GroupAudience;
}

/**
 * Eine wiederkehrende Aufgabe einrichten — der Body geht unverändert an
 * `createRecurringTask`. Eine Karte, weil die Aufgabe danach selbstständig
 * handelt und je Lauf kostet; `agentTitle` ist nur für die Vorschau und die
 * Bestätigungsmeldung (der Identifier allein sagt der Person nichts).
 */
export type CreateRecurringTaskPayload = CreateRecurringTaskBody & { agentTitle: string | null };

/**
 * Einen eigenen Grünerator-Agent anlegen. Seit 11/2026 entsteht diese Karte
 * nicht mehr (neue Agents sind geschlossen); der Typ bleibt, damit eine noch
 * offene, gespeicherte Karte gelesen und beim Bestätigen abgelehnt wird.
 */
export interface CreateUserAgentPayload {
  input: UserAgentInput;
}

/**
 * Einen eigenen Grünerator-Agent mit einem Projekt teilen. `agentId` ist die
 * UUID (der Schlüssel in `group_content_shares`), `identifier` und
 * `agentTitle` sind für Meldung und Link.
 */
export interface ShareUserAgentPayload {
  identifier: string;
  agentTitle: string;
  agentId: string;
  groupId: string;
  groupName: string;
}

/**
 * Ein eigenes Rezept mit einem Projekt teilen. `mention` ist der Schlüssel,
 * über den `shareTextFormWithGroup` die Zeile der Eigentümer*in findet;
 * `title` ist für Meldung und Karte.
 */
export interface ShareTextFormPayload {
  mention: string;
  title: string;
  groupId: string;
  groupName: string;
}

/**
 * Bestätigte Folien-Löschung in einem Canvas-Foliensatz. `operations` sind die
 * geplanten Operationen (Foliennummern gelten für die Reihenfolge `basePageIds`).
 */
export interface ApplyCanvasDeckEditPayload {
  canvasId: string;
  title: string;
  summary: string;
  operations: SlideDeckOperation[];
  basePageIds: string[];
}

/**
 * Pending action stored in Redis while awaiting user confirmation.
 * Discriminated union ensures type-safe payload access per action type.
 */
export type PendingAction = {
  actionId: string;
  threadId: string;
  userId: string;
  title: string;
  preview: string;
  createdAt: number;
} & (
  | { type: 'save_as_doc'; payload: SaveAsDocPayload }
  | { type: 'modify_doc'; payload: ModifyDocPayload }
  | { type: 'modify_board'; payload: ModifyBoardPayload }
  | { type: 'share_doc'; payload: ShareDocPayload }
  | { type: 'create_group'; payload: CreateGroupPayload }
  | { type: 'join_group'; payload: JoinGroupPayload }
  | { type: 'add_cloud_connection'; payload: AddCloudConnectionPayload }
  | { type: 'attach_wolke_folder'; payload: AttachWolkeFolderPayload }
  | { type: 'wolke_reorganize'; payload: WolkeReorganizePayload }
  | {
      type: 'change_friend_settings';
      payload: { friendId: FriendId; patch: FriendSettingsBody };
    }
  | { type: 'set_notebook_visibility'; payload: SetNotebookVisibilityPayload }
  | { type: 'share_notebook'; payload: ShareNotebookPayload }
  | { type: 'set_group_visibility'; payload: SetGroupVisibilityPayload }
  | { type: 'add_project_text'; payload: AddProjectTextPayload }
  | { type: 'create_recurring_task'; payload: CreateRecurringTaskPayload }
  | { type: 'create_user_agent'; payload: CreateUserAgentPayload }
  | { type: 'share_user_agent'; payload: ShareUserAgentPayload }
  | { type: 'share_text_form'; payload: ShareTextFormPayload }
  | { type: 'apply_canvas_deck_edit'; payload: ApplyCanvasDeckEditPayload }
  | { type: 'create_antragsgruen_site'; payload: CreateAntragsgruenSitePayload }
  | { type: 'create_antragsgruen_motion'; payload: CreateAntragsgruenMotionPayload }
  | { type: 'set_antragsgruen_agenda'; payload: SetAntragsgruenAgendaPayload }
  | { type: 'edit_doc_text'; payload: EditDocTextPayload }
);

/**
 * Chat search result from searching past conversations.
 */
export interface ChatSearchResult {
  threadId: string;
  threadTitle: string | null;
  /** Stable tail of the pretty `/chat/<slug>` URL; null for pre-backfill threads. */
  threadSlugSuffix: string | null;
  agentId: string;
  snippet: string;
  messageRole: 'user' | 'assistant';
  matchedAt: string;
  threadUpdatedAt: string;
  /**
   * Archive state of the matched thread. Required, not optional: every producer
   * has to say it out loud, because a consumer that shows archived hits (the
   * sidebar search) must be able to mark them, and one that does not must not
   * silently inherit a default that says "regular" for a thread nobody checked.
   */
  threadStatus: 'regular' | 'archived';
}
