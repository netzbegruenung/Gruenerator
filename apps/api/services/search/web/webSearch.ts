/**
 * Web search — the one door every caller goes through.
 *
 * Callers describe WHAT they need (depth, count, domain scope, time window,
 * locale); which engine serves it is decided here, from the ordered chain in
 * `WEB_SEARCH_CHAIN` (env). Swapping or reordering engines is a config change,
 * not a code change — the same split `AI_LANES` makes for models. Engine code
 * lives in `providers/`, one file per engine.
 *
 * The rule: the first provider in the chain that is configured AND can honour
 * every constraint of the request gets it. A provider that fails (throws) hands
 * the request to the next eligible one. A provider that cannot express a
 * constraint is skipped rather than asked — engines accept unknown parameters
 * silently, so "ask and hope" would return a narrower search than the caller
 * commissioned without anything failing.
 */

import { env } from '../../../config/env.js';
import { createLogger } from '../../../utils/logger.js';

import { localizeQuery } from './localize.js';
import { greenptAdapter } from './providers/greenpt.js';
import { staanAdapter } from './providers/staan.js';
import {
  type ProviderAdapter,
  type WebSearchProviderId,
  type WebSearchRequest,
  type WebSearchResponse,
} from './types.js';

export { localizeQuery } from './localize.js';
export type {
  WebSearchDepth,
  WebSearchHit,
  WebSearchLocale,
  WebSearchProviderId,
  WebSearchRequest,
  WebSearchResponse,
} from './types.js';

const log = createLogger('WebSearch');

/** No configured provider can serve this request — nothing was asked of anyone. */
export class NoWebSearchProviderError extends Error {
  constructor(reason: string) {
    super(`No web search provider can serve this request (${reason})`);
    this.name = 'NoWebSearchProviderError';
  }
}

const ADAPTERS: Readonly<Record<WebSearchProviderId, ProviderAdapter>> = {
  staan: staanAdapter,
  greenpt: greenptAdapter,
};

/** The engines of the chain that have a key here, in chain order. */
export function configuredWebSearchEngines(): WebSearchProviderId[] {
  return env.WEB_SEARCH_CHAIN.filter((id) => ADAPTERS[id].available());
}

/** Whether some configured engine in the chain could serve this request. */
export function canWebSearch(request: WebSearchRequest): boolean {
  return env.WEB_SEARCH_CHAIN.some(
    (id) => ADAPTERS[id].available() && ADAPTERS[id].unsupported(request) === null
  );
}

export async function webSearch(request: WebSearchRequest): Promise<WebSearchResponse> {
  const req: WebSearchRequest = {
    ...request,
    query: localizeQuery(request.query, request.locale, request.includeDomains),
  };
  const skipped: string[] = [];
  let lastError: unknown = null;

  for (const id of env.WEB_SEARCH_CHAIN) {
    const adapter = ADAPTERS[id];
    if (!adapter.available()) {
      skipped.push(`${id}: not configured`);
      continue;
    }
    const reason = adapter.unsupported(req);
    if (reason) {
      skipped.push(`${id}: ${reason}`);
      continue;
    }
    try {
      const hits = await adapter.search(req);
      log.info(
        `[WebSearch] ${id} → ${hits.length} hits for "${req.query}"${skipped.length ? ` (skipped ${skipped.join('; ')})` : ''}`
      );
      return { provider: id, hits: hits.slice(0, req.maxResults) };
    } catch (error) {
      lastError = error;
      skipped.push(`${id}: ${error instanceof Error ? error.message : String(error)}`);
      // A warning, not info: with Staan first, every line here is a search that
      // ran on the weaker fallback — repeated ones mean Staan is down or unpaid.
      log.warn(`[WebSearch] ${id} failed — trying next provider: ${skipped.at(-1)}`);
    }
  }

  if (lastError) throw lastError instanceof Error ? lastError : new Error(String(lastError));
  throw new NoWebSearchProviderError(skipped.join('; ') || 'empty chain');
}
