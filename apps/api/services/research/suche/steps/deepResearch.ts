/**
 * Step 2 of `/suche` (`deep` mode): one `depth: 'deep'` web search — whole
 * pages from a wider candidate set — beside the party's Grundsatz documents.
 *
 * When no engine in the chain can serve `deep` (Staan not configured) or the
 * deep search fails, the same request runs at the default depth: the user
 * asked for a thorough answer, and passages from the fallback engine are
 * better than Grundsatz alone.
 */

import { buildCitations } from '../../../../agents/langgraph/ChatGraph/nodes/searchNode.js';
import { createLogger } from '../../../../utils/logger.js';
import {
  canWebSearch,
  webSearch,
  type WebSearchRequest,
  type WebSearchResponse,
} from '../../../search/web/webSearch.js';

import { searchGrundsatz } from './grundsatz.js';

import type { ChatSearchResult, SucheState } from '../types.js';

const log = createLogger('Suche:DeepResearch');

const MAX_SOURCES = 12;

/** Progress events for the stream, one per phase. */
export type ResearchProgress = (step: string, message: string) => void;

async function searchWeb(request: WebSearchRequest): Promise<WebSearchResponse | null> {
  if (canWebSearch(request)) {
    try {
      return await webSearch(request);
    } catch (error) {
      log.warn(
        `[DeepResearch] Deep search failed: ${error instanceof Error ? error.message : error}`
      );
    }
  } else {
    log.info('[DeepResearch] No engine for depth deep — searching at the default depth');
  }
  const fallback: WebSearchRequest = { ...request, depth: 'standard' };
  if (!canWebSearch(fallback)) return null;
  return webSearch(fallback).catch((error: unknown) => {
    log.warn(
      `[DeepResearch] Fallback search failed: ${error instanceof Error ? error.message : error}`
    );
    return null;
  });
}

export async function deepResearch(
  state: SucheState,
  onProgress: ResearchProgress = () => {}
): Promise<Partial<SucheState>> {
  const start = Date.now();
  if (!state.searchQuery) {
    log.warn('[DeepResearch] No search query, skipping');
    return { searchTimeMs: Date.now() - start };
  }

  onProgress('searching', 'Recherchiere im Web...');
  onProgress('grundsatz', 'Durchsuche Parteiprogramme...');
  const [web, grundsatz] = await Promise.all([
    searchWeb({
      query: state.searchQuery,
      depth: 'deep',
      maxResults: 20,
      ...(state.userLocale === 'de-AT' ? { locale: 'de-AT' as const } : {}),
    }),
    searchGrundsatz(state.searchQuery),
  ]);

  onProgress('aggregating', 'Aggregiere Ergebnisse...');
  const webSources: ChatSearchResult[] = (web?.hits ?? []).map((hit) => ({
    source: 'deep-research',
    title: hit.title || 'Unbekannt',
    content: hit.content,
    url: hit.url,
    relevance: 0.85,
    // The page the engine read; `answerPrompt` picks the passages from it.
    ...(hit.fullText ? { fullContent: hit.fullText } : {}),
  }));

  const byUrl = new Map<string, ChatSearchResult>();
  for (const r of [...grundsatz, ...webSources]) {
    const key = r.url || `${r.source}:${r.title}`;
    if (!byUrl.has(key)) byUrl.set(key, r);
  }
  const searchResults = [...byUrl.values()]
    .sort((a, b) => (b.relevance ?? 0) - (a.relevance ?? 0))
    .slice(0, MAX_SOURCES);

  const searchTimeMs = Date.now() - start;
  log.info(
    `[DeepResearch] ${web ? web.provider : 'no web'}: ${searchResults.length} sources in ${searchTimeMs}ms`
  );

  return {
    searchResults,
    citations: buildCitations(searchResults),
    searchCount: 1,
    searchTimeMs,
    searchedCollections: [...(web ? [`${web.provider}-web`] : []), 'grundsatz'],
  };
}
