import { getImplicitSearchCollectionIds } from '../../../config/notebookCollectionMap.js';
import { getDefaultAgentId, getAgent } from '../../../routes/chat/agents/agentLoader.js';

import type { SucheInput, SucheState, UserLocale } from './types.js';

/** The state a `/suche` request starts from. */
export async function initializeSucheState(input: SucheInput): Promise<SucheState> {
  const agentConfig = await getAgent(getDefaultAgentId());

  if (!agentConfig) {
    throw new Error('Default agent not found');
  }

  // Extract query from messages or input
  const lastMessage = input.messages?.[input.messages.length - 1];
  const query =
    input.query || (typeof lastMessage?.content === 'string' ? lastMessage.content : '');

  return {
    messages: input.messages || [{ role: 'user', content: query }],
    threadId: input.threadId || null,
    searchMode: input.searchMode,
    userLocale: (input.userLocale || input.locale || 'de-DE') as UserLocale,
    agentConfig,

    searchQuery: query,
    subQueries: null,
    hasTemporal: false,
    complexity: input.searchMode === 'deep' ? 'complex' : 'simple',
    queryType: 'general',

    intent: 'search',
    searchSources: ['documents', 'web'],
    notebookCollectionIds: getImplicitSearchCollectionIds(),
    defaultNotebookCollectionIds: [],
    detectedFilters: null,
    enabledTools: { search: true, web: true, research: true },

    searchResults: [],
    citations: [],
    searchCount: 0,
    maxSearches: input.searchMode === 'deep' ? 3 : 2,

    qualityScore: 0,
    qualityAssessmentTimeMs: 0,

    responseText: '',
    followUpSuggestions: [],

    startTime: Date.now(),
    queryOptimizeTimeMs: 0,
    searchTimeMs: 0,
    rerankTimeMs: 0,
    searchedCollections: [],
    responseTimeMs: 0,
    error: null,
  };
}
