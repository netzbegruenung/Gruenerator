/**
 * Staan (European Perspective SAS, Paris; European index developed by Qwant and
 * Ecosia) is the first engine of the chain.
 * `POST /v2/search/web` uses the "Search for AI" variant except
 * on `fast`: Staan fetches the result pages itself and returns the passages
 * that answer the query, so the chat needs no crawl of its own for them.
 *
 * Measured 16.12.2026 on 16 DE/AT queries: plain list 0.93 s median (p90
 * 1.04 s), with passages 1.7 s (p90 3.5 s, Staan's own fetch budget is 4 s);
 * passages for 6–7 of 10 hits, 10–20k characters per search.
 *
 * What the API does NOT do, and how each gap is closed here:
 * - **No Austrian market.** `de-at` is a 400; `de-de` plus `localizeQuery`.
 * - **No date filter.** Unknown parameters are silently ignored, so a window
 *   is applied here on `published_date`, which only exists once Staan fetched
 *   the page — a dated search therefore never runs as a plain list. Hits without
 *   a date stay: an undated page is not evidence of an old one.
 * - **Reordering.** With passages on, Staan reranks by them and moves pages it
 *   could not fetch to the end — often the official ones (bundestag.de,
 *   klimaticket.at). The caller still gets every hit; the order is Staan's.
 * - **10 results per page, offset ≤ 30, query ≤ 400 chars,** include and
 *   exclude lists mutually exclusive and ≤ 20 entries each.
 *
 * The account is prepaid. An empty balance has not been observed yet; any
 * 401/402/403 is logged as an error naming the key and the balance, because the
 * chain would otherwise fall back to GreenPT silently.
 */

import { env } from '../../../../config/env.js';
import { createLogger } from '../../../../utils/logger.js';
import { recordOperation } from '../../../usage/UsageTrackingService.js';
import { postJson, ProviderHttpError } from '../../providerHttp.js';
import { CircuitBreaker } from '../../searchRetryStrategy.js';
import { excludedBy } from '../hosts.js';
import { type ProviderAdapter, type WebSearchHit, type WebSearchRequest } from '../types.js';

const log = createLogger('Staan');

const STAAN_SEARCH_URL = 'https://api.staan.ai/v2/search/web';
const PAGE_SIZE = 10;
const MAX_PAGES = 4;
const MAX_QUERY_CHARS = 400;
const MAX_DOMAINS = 20;
const PASSAGES_PER_HIT = 3;

/** Staan recommends 8–10 s with enrichment; a plain list answers in ~1 s. */
const TIMEOUT_MS = { plain: 5_000, passages: 8_000, fullText: 10_000 } as const;

const staanCircuit = new CircuitBreaker({
  failureThreshold: 2,
  resetTimeMs: 5 * 60 * 1000,
  label: 'Staan',
});

type Mode = keyof typeof TIMEOUT_MS;

interface StaanResult {
  title: string;
  url: string;
  snippet?: string;
  published_date?: string;
  extra_snippets?: Array<{ chunk: string; score: number }>;
  full_content?: { text: string; length: number };
}

interface StaanResponse {
  web?: { results?: StaanResult[] };
}

function modeFor(req: WebSearchRequest): Mode {
  if (req.depth === 'deep') return 'fullText';
  if (req.depth === 'fast' && !req.fromDate && !req.toDate) return 'plain';
  return 'passages';
}

function pagesFor(req: WebSearchRequest, mode: Mode): number {
  const wanted = Math.ceil(req.maxResults / PAGE_SIZE);
  const breadth = mode === 'fullText' || req.adjacentSearches ? 2 : 1;
  return Math.min(Math.max(wanted, breadth), MAX_PAGES);
}

/** Cut at the last word boundary — Staan rejects anything longer. */
function fitQuery(query: string): string {
  if (query.length <= MAX_QUERY_CHARS) return query;
  const cut = query.slice(0, MAX_QUERY_CHARS);
  const space = cut.lastIndexOf(' ');
  return space > MAX_QUERY_CHARS / 2 ? cut.slice(0, space) : cut;
}

function requestBody(req: WebSearchRequest, mode: Mode, offset: number): Record<string, unknown> {
  const include = req.includeDomains ?? [];
  return {
    q: fitQuery(req.query),
    market: 'de-de',
    offset,
    ...(mode !== 'plain' ? { extra_snippets: true, max_snippets: PASSAGES_PER_HIT } : {}),
    ...(mode === 'fullText' ? { full_content: 'markdown' } : {}),
    // Mutually exclusive upstream. An include scope wins (naming sites is the
    // positive instruction); excludes beyond 20 are filtered after the call.
    ...(include.length
      ? { include_domains: include }
      : req.excludeDomains?.length
        ? { exclude_domains: req.excludeDomains.slice(0, MAX_DOMAINS) }
        : {}),
  };
}

function bestScore(r: StaanResult): number {
  return r.extra_snippets?.[0]?.score ?? -1;
}

function toHit(r: StaanResult, mode: Mode): WebSearchHit | null {
  const passages = (r.extra_snippets ?? []).map((s) => s.chunk.trim()).filter(Boolean);
  const fullText = (mode === 'fullText' && r.full_content?.text?.trim()) || null;
  const content = passages.join('\n\n') || r.snippet?.trim() || fullText?.slice(0, 1500) || '';
  if (!r.url || !content) return null;
  return { title: r.title, url: r.url, content, fullText, date: r.published_date ?? null };
}

function withinWindow(req: WebSearchRequest): (hit: WebSearchHit) => boolean {
  const from = req.fromDate ? Date.parse(req.fromDate) : null;
  // `toDate` is a calendar day: the whole day counts.
  const to = req.toDate ? Date.parse(req.toDate) + 86_400_000 : null;
  if (from === null && to === null) return () => true;
  return (hit) => {
    const time = hit.date ? Date.parse(hit.date) : Number.NaN;
    if (Number.isNaN(time)) return true;
    return (from === null || time >= from) && (to === null || time < to);
  };
}

async function fetchPage(
  req: WebSearchRequest,
  mode: Mode,
  offset: number
): Promise<StaanResult[]> {
  try {
    const body = await postJson<StaanResponse>({
      provider: 'Staan',
      url: STAAN_SEARCH_URL,
      apiKey: env.STAAN_API_KEY ?? '',
      body: requestBody(req, mode, offset),
      timeoutMs: TIMEOUT_MS[mode],
      breaker: staanCircuit,
    });
    return body.web?.results ?? [];
  } catch (error) {
    if (error instanceof ProviderHttpError && [401, 402, 403].includes(error.status ?? 0)) {
      log.error(`[Staan] ${error.message} — STAAN_API_KEY und Guthaben im Staan-Konto prüfen`);
    }
    throw error;
  }
}

export const staanAdapter: ProviderAdapter = {
  available: () => Boolean(env.STAAN_API_KEY),
  unsupported(req) {
    if ((req.includeDomains?.length ?? 0) > MAX_DOMAINS) return `>${MAX_DOMAINS} domains`;
    if (req.maxResults > PAGE_SIZE * MAX_PAGES) return `>${PAGE_SIZE * MAX_PAGES} results`;
    return null;
  },
  async search(req) {
    const mode = modeFor(req);
    const pages = pagesFor(req, mode);
    recordOperation({ unit: 'searches', provider: 'staan', model: mode, count: pages });

    // The first page decides success; a later one only adds breadth.
    const [first, ...rest] = await Promise.allSettled(
      Array.from({ length: pages }, (_, i) => fetchPage(req, mode, i * PAGE_SIZE))
    );
    if (first?.status === 'rejected') throw first.reason;
    const results = [first, ...rest].flatMap((p) => (p?.status === 'fulfilled' ? p.value : []));
    if (results.length === 0) throw new Error('Staan returned zero results');

    // Several pages are each reranked on their own; merging by passage score
    // picks the best hits across all of them instead of page 1 first.
    const merged =
      mode !== 'plain' && pages > 1
        ? [...results].sort((a, b) => bestScore(b) - bestScore(a))
        : results;

    const excluded = excludedBy(req.excludeDomains);
    const inWindow = withinWindow(req);
    const hits = new Map<string, WebSearchHit>();
    let blocked = 0;
    for (const result of merged) {
      const hit = toHit(result, mode);
      if (!hit || hits.has(hit.url)) continue;
      if (excluded(hit.url)) blocked++;
      else if (inWindow(hit)) hits.set(hit.url, hit);
    }
    // Only MAX_DOMAINS excludes reach Staan; the rest are filtered here. If
    // that empties the page, the next engine may still have hits, so throw
    // (as the GreenPT adapter does). An empty date window stays an empty
    // answer: "nothing in that period" is true, and no fallback filters dates.
    if (hits.size === 0 && blocked > 0) throw new Error('Staan: every hit was on the block list');
    return [...hits.values()];
  },
};

/** Test-only: reset the circuit. */
export function _resetStaanForTests(): void {
  staanCircuit.reset();
}
