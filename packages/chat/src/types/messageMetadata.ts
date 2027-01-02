import type { AdditionalSource } from '../components/message-parts/SearchResultsSection';
import type {
  ChatProgress,
  Citation,
  GeneratedImage,
  SharepicData,
  ChartData,
  ComputeData,
  SearchResult,
  SearchImage,
  StreamMetadata,
} from '../hooks/useChatGraphStream';
import type { ElicitationCard } from '../lib/mcpElicitation';
import type { Citation as RawCitation, Source, LinkConfig } from '../runtime/NotebookModelAdapter';
import type { CodeArtifact } from '../stores/artifactLiveStore';
import type {
  ConfirmActionType,
  DocumentCreatedEvent,
  NotebookSourceTier,
  SocialPostPayload,
  BahnPayload,
  SharepicVorlagenSuggestions,
  SiteFormProposal,
  BrowserSessionMeta,
  RecipeUsed,
} from '@gruenerator/contracts';

// Wire enum lives in @gruenerator/contracts (chatStreamEvents); the
// confirm_action event's optionals are normalized to this required UI shape
// by parseSSEStream before it reaches a card.
export type { ConfirmActionType };

export interface ConfirmActionData {
  actionId: string;
  type: ConfirmActionType;
  title: string;
  description: string;
  icon: string;
  metadata: Array<{ key: string; value: string }>;
  confirmLabel: string;
  cancelLabel: string;
  threadId: string;
  /**
   * Serverseitig persistierter Entscheidungsstand (#6838) — nur auf der
   * Reload-Hälfte gesetzt (aus `chat_messages.tool_results.confirmActions`),
   * nie auf der Live-SSE-Karte. Der Session-Store hat Vorrang, solange er
   * einen Eintrag kennt; danach rendert die Karte aus diesem Feld.
   */
  status?: 'open' | 'confirmed' | 'rejected' | 'expired';
  /** Ergebnis-Link einer bestätigten Karte (Reload-Hälfte, #6838). */
  resultUrl?: string | null;
  /** Only for `create_site_form`: what the design card draws. */
  siteForm?: SiteFormProposal;
}

export type DocumentCreatedData = DocumentCreatedEvent;

export type ChatMessageMetadata = {
  progress?: ChatProgress;
  citations?: Citation[];
  additionalSources?: AdditionalSource[];
  // Skill/agent that generated this message
  agentId?: string;
  agentMention?: string;
  /**
   * Live half of the recipe chips: what the server put into the prompt
   * (`recipes_applied`). `streamMetadata.recipesUsed` takes over at the end of
   * the turn and is what a reload restores.
   */
  recipesUsed?: RecipeUsed[];
  // Regular chat specific
  searchResults?: SearchResult[];
  /**
   * Image hits from the web search, rendered as named links by
   * `SearchImagesSection`. Separate from `searchResults` because an image carries
   * no text: as a search result it would become a numbered source with an empty
   * snippet.
   */
  searchImages?: SearchImage[];
  /** Sharepic-Vorlagen picked for the post (`vorlagen_vorschlagen`), shown as a gallery. */
  vorlagenSuggestions?: SharepicVorlagenSuggestions;
  generatedImage?: GeneratedImage;
  sharepicData?: SharepicData;
  /** Text half of the EXPERIMENTAL combined social post (SocialPostCard). */
  socialPostData?: SocialPostPayload;
  chartData?: ChartData;
  artifactData?: CodeArtifact;
  computeData?: ComputeData;
  /** `website_erkunden`: live/persisted browser session (asset URLs, no base64). */
  browserSession?: BrowserSessionMeta;
  bahnData?: BahnPayload;
  streamMetadata?: StreamMetadata;
  threadId?: string;
  followUpSuggestions?: string[];
  /** All confirm cards of the answer, in arrival order (one per actionId). */
  confirmActions?: ConfirmActionData[];
  /** Questions of connected servers in this answer, open or settled. Not persisted. */
  elicitations?: ElicitationCard[];
  createdDocument?: DocumentCreatedData;
  /** Turn was interrupted mid-stream (row still status='streaming' on reload);
   *  the partial text renders normally plus a subtle marker. */
  interrupted?: boolean;
  /** Wall time of the turn in ms — live from the stream, after a reload from the
   *  finalized row. Drives `selectRunActivity`; absent on older turns. */
  turnDurationMs?: number;
  /**
   * Das Notebook hat zur Frage wenig Passendes gefunden (`evidence_weak`).
   * Trägt den SERVER-Text, keinen booleschen Schalter: der Satz lebt in
   * `CHAT_WARNINGS.evidence_weak.message` und soll genau eine Quelle behalten.
   *
   * Bewusst NICHT in PASSTHROUGH_METADATA_FIELDS — der Hinweis ist
   * zugscheibenlokal, siehe threadMessageConversion.ts.
   */
  evidenceWeak?: string;
  /** „Von selbst merken" changed the memory after this answer (reload half; live:
   *  memoryUpdateStore). */
  memoryUpdated?: boolean;
  /** Server id of the assistant row, once the turn is saved. */
  persistedMessageId?: string;
  // Notebook specific
  rawCitations?: RawCitation[];
  sources?: Source[];
  question?: string;
  resultId?: string;
  answerText?: string;
  linkConfig?: LinkConfig;
  sourcesByCollection?: Record<string, unknown>;
  /** Set when the turn ran with `documents-first`; live answers only, not persisted. */
  sourceTier?: NotebookSourceTier;
  [key: string]: unknown;
};
