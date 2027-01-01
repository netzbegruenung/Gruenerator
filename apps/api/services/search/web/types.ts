import { type WebSearchProviderId } from '../../../config/env.js';

export type { WebSearchProviderId };

export type WebSearchLocale = 'de-DE' | 'de-AT';

/**
 * How much an engine does per call:
 * - `fast`     — the ranked list with search snippets, nothing fetched.
 * - `standard` — the list plus the passages of each page that answer the query.
 * - `deep`     — the full text of each page, from a wider candidate set.
 */
export type WebSearchDepth = 'fast' | 'standard' | 'deep';

export interface WebSearchRequest {
  query: string;
  maxResults: number;
  /** Default `standard`. */
  depth?: WebSearchDepth;
  locale?: WebSearchLocale;
  /** Breadth: choose the hits from a larger candidate set. A hint — engines
   *  without it run the plain search. */
  adjacentSearches?: boolean;
  /** Bare hosts. A HARD scope — only engines that enforce it are eligible. */
  includeDomains?: readonly string[];
  /** Bare hosts. Engines without native support filter them out after the call. */
  excludeDomains?: readonly string[];
  /** ISO YYYY-MM-DD. */
  fromDate?: string;
  toDate?: string;
}

export interface WebSearchHit {
  title: string;
  url: string;
  /** The passages that answer the query, else the engine's snippet. Never empty. */
  content: string;
  /** `deep` only: the whole page as markdown, so nobody has to fetch it again. */
  fullText: string | null;
  /** As delivered by the engine; not guaranteed parseable. */
  date: string | null;
}

export interface WebSearchResponse {
  provider: WebSearchProviderId;
  hits: WebSearchHit[];
}

export interface ProviderAdapter {
  available(): boolean;
  /** Why this engine cannot honour the request, or null when it can. */
  unsupported(req: WebSearchRequest): string | null;
  search(req: WebSearchRequest): Promise<WebSearchHit[]>;
}
