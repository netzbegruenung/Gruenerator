/**
 * State of one `/suche` request (`routes/search/searchGraphContractRouter.ts`).
 *
 * A superset of the fields the reused chat steps read (`rerankNode`,
 * `qualityGateNode`), plus what the search page adds (follow-up suggestions,
 * sources preview). The router runs the steps in order and merges each one's
 * partial result; there is no graph.
 *
 * NOTE: req/res are NOT part of the state — the router handles HTTP.
 */

import type {
  SearchResult as ChatSearchResult,
  Citation as ChatCitation,
  SearchSource,
  UserLocale,
} from '../../../agents/langgraph/ChatGraph/types.js';
import type { SubcategoryFilters } from '../../../config/systemCollectionsConfig.js';
import type { AgentConfig } from '../../../routes/chat/agents/types.js';
import type { SearchMode } from '@gruenerator/contracts';
import type { ModelMessage } from 'ai';

// Re-export shared types
export type { SearchSource, UserLocale, ChatSearchResult, ChatCitation };

/**
 * Search mode determines the pipeline depth.
 * - 'web': Hybrid document + web search with AI summary
 * - 'deep': Whole pages from a wider candidate set, written up as a dossier
 *
 * Defined by `searchModeSchema` in the contracts package — the same schema that
 * validates the value on the /api/search-graph/stream request body — so the
 * closed set lives in one place for API, web and mobile.
 */
export type { SearchMode };

/**
 * Query type classification for search strategy selection.
 */
export type QueryType = 'definitional' | 'comparative' | 'how-to' | 'news' | 'person' | 'general';

/**
 * State of one `/suche` request. Fields are grouped by the step that sets them:
 * 1. Input (set by the router, immutable afterwards)
 * 2. Query plan (`planQuery`)
 * 3. Search (`searchSources` / `deepResearch`)
 * 4. Rerank & quality (reused chat steps)
 * 5. Answer prompt (`answerPrompt`)
 * 6. Follow-up suggestions (`suggestFollowUps`)
 * 7. Metadata (timing, observability)
 */
export interface SucheState {
  // ── Input (immutable after initialization) ──
  messages: ModelMessage[];
  threadId: string | null;
  searchMode: SearchMode;
  userLocale: UserLocale;
  agentConfig: AgentConfig;

  // ── Query optimization ──
  searchQuery: string | null;
  subQueries: string[] | null;
  hasTemporal: boolean;
  complexity: 'simple' | 'moderate' | 'complex';
  queryType: QueryType;

  // ── Search scoping ──
  /** Override intent for ChatGraph search helpers. Always 'search' or 'web'. */
  intent: 'search' | 'web';
  searchSources: SearchSource[];
  notebookCollectionIds: string[];
  defaultNotebookCollectionIds: string[];
  detectedFilters: SubcategoryFilters | null;
  /** Enabled tools (needed by reused nodes, always all-true for search) */
  enabledTools: Record<string, boolean>;

  // ── Search results (shared with reused nodes) ──
  searchResults: ChatSearchResult[];
  citations: ChatCitation[];
  searchCount: number;
  maxSearches: number;

  // ── Quality gate ──
  qualityScore: number;
  qualityAssessmentTimeMs: number;

  // ── Response generation ──
  responseText: string;

  // ── Follow-up suggestions ──
  followUpSuggestions: string[];

  // ── Metadata ──
  startTime: number;
  queryOptimizeTimeMs: number;
  searchTimeMs: number;
  rerankTimeMs: number;
  searchedCollections: string[];
  responseTimeMs: number;
  error: string | null;
}

/** What the router hands `initializeSucheState`. */
export interface SucheInput {
  query: string;
  messages?: ModelMessage[] | undefined;
  threadId?: string | undefined;
  searchMode: SearchMode;
  userLocale?: UserLocale | undefined;
  locale?: string | undefined;
}
