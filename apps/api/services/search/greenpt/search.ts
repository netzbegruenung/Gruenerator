/**
 * GreenPT's link-search endpoint (`POST /v1/tools/search/web`). Which searches
 * reach it is decided by the provider chain in `web/webSearch.ts`, not here.
 *
 * Two GreenPT endpoints exist and they are not interchangeable. The other one,
 * `/v1/tools/websearch`, scrapes pages and returns `relevant_content`; it was
 * measured and rejected twice (31.07. and 29.09.2026: 2–3 hits whatever
 * `count` says, 5–15s, `site:` stripped, navigation chrome inside the
 * "LLM-ready" content). THIS one returns ranked links with a ~230-char
 * `description` each, up to 20 hits, ~1.2–1.4s p50 — on par with Linkup, and
 * for factual lookups sourced at least as well (29.09.2026: answer in the top
 * five 16/16 against Linkup's 15/16, with ministries and Wikipedia where Linkup
 * returned SEO calculator pages).
 *
 * ── The failure mode this module exists to contain ─────────────────────────
 *
 * The endpoint periodically stops searching and answers `HTTP 200` with
 * `{"results": []}`. No 429, no error body, no header movement. In July this
 * tracked sustained load (a token bucket: ≥1 req/5s was clean); by September it
 * no longer did — the same queries came back 15/24 empty in one minute and
 * 30/30 full the next, at the same rate, and twelve parallel calls were fine.
 * A client-side spacing gate therefore buys nothing and was removed; what
 * contains it is:
 *
 *   1. An empty result set is a FAILURE, not an answer (`GreenPTEmptyError`).
 *      It is the only observable signal, and passed through as "the web has
 *      nothing on this" the chat would answer ungrounded with nothing in the
 *      logs to say why. The provider chain moves on to the next engine.
 *   2. The circuit breaker: two failures in a row and GreenPT rests for five
 *      minutes, so an empty window is not re-paid by every search in it.
 */

import { recordOperation } from '../../usage/UsageTrackingService.js';
import { CircuitBreaker } from '../searchRetryStrategy.js';

import { greenptPost } from './client.js';

/**
 * Short by design. Another engine stands before GreenPT in the chain, so a slow
 * fallback is strictly worse than none. Healthy calls land at 1.1–1.6s.
 */
const GREENPT_SEARCH_TIMEOUT_MS = 5_000;

/**
 * The endpoint's real ceiling. The docs advertise `maxResults` 1–50; until
 * August anything above 10 came back as 10, on 29.09.2026 20 came back as 20.
 */
export const GREENPT_MAX_RESULTS = 20;

const searchCircuit = new CircuitBreaker({
  failureThreshold: 2,
  resetTimeMs: 5 * 60 * 1000,
  label: 'GreenPTSearch',
});

/** An empty `results` array — the outage's only tell. See the header. */
export class GreenPTEmptyError extends Error {
  constructor() {
    super('GreenPT returned zero results (throttled or genuinely empty)');
    this.name = 'GreenPTEmptyError';
  }
}

export interface GreenPTSearchResult {
  url: string;
  title: string;
  /** The snippet. Averages ~230 chars. Never absent in practice, but the API
   *  does not promise it, and an entry without one is useless as a source. */
  description?: string;
  position?: number;
  favicon?: string;
}

interface GreenPTSearchResponse {
  results?: GreenPTSearchResult[];
}

/**
 * A result without a URL cannot be cited; one without a description is an empty
 * numbered source in the registry. Both are dropped before the emptiness check,
 * so it sees what the caller could actually use.
 */
function usableResults(body: GreenPTSearchResponse): GreenPTSearchResult[] {
  return (body.results ?? []).filter(
    (r) => typeof r.url === 'string' && r.url.length > 0 && (r.description ?? '').length > 0
  );
}

/** Ranked links for a query. Throws rather than returning an empty list — see `GreenPTEmptyError`. */
export async function greenptWebSearch(params: {
  query: string;
  maxResults?: number;
  /**
   * Lower-case ISO country code (`'de'`, `'at'`). Upper case is a 400, and a
   * locale like `'de-DE'` is accepted and silently ignored. Moves only queries
   * whose terms are already regional ("Richtwertmieten": 1 → 9 AT hosts of 10);
   * a generic query needs the country in its text, see `localizeQuery`.
   */
  country?: 'de' | 'at';
}): Promise<GreenPTSearchResult[]> {
  recordOperation({ unit: 'searches', provider: 'greenpt', model: 'search-web' });
  const body = await greenptPost<GreenPTSearchResponse>('/tools/search/web', {
    body: {
      query: params.query,
      maxResults: Math.min(params.maxResults ?? 5, GREENPT_MAX_RESULTS),
      ...(params.country ? { country: params.country } : {}),
    },
    timeoutMs: GREENPT_SEARCH_TIMEOUT_MS,
    breaker: searchCircuit,
    validate: (b) => (usableResults(b).length === 0 ? new GreenPTEmptyError() : null),
  });
  return usableResults(body);
}

/** Test-only: reset the circuit. */
export function _resetGreenPTSearchForTests(): void {
  searchCircuit.reset();
}
