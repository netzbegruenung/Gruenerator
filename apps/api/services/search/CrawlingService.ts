/**
 * Crawling Service
 *
 * Selective URL crawling for the chat, the research agent and the board agent:
 * crawls the top N results by relevance, with GreenPT's scraper as the rescue
 * for pages our own crawler cannot read. A result that already carries
 * `fullContent` (the search engine read the page) is not fetched again.
 */

import { createLogger } from '../../utils/logger.js';
import { urlCrawlerService } from '../scrapers/implementations/UrlCrawler/index.js';

import { scrapeAvailable, scrapePage } from './greenpt/scrape.js';
import { distillPassages } from './PassageDistiller.js';

import type { DistilledChunk, DistillMode } from './PassageDistiller.js';

const log = createLogger('CrawlingService');

export interface CrawlableResult {
  url?: string;
  title?: string;
  content?: string;
  snippet?: string;
  relevance?: number;
  [key: string]: unknown;
}

export interface CrawledResult extends CrawlableResult {
  fullContent?: string;
  crawled: boolean;
  crawlError?: string;
  /** `<title>` der gelesenen Seite, wenn der Crawler sie gelesen hat (nicht bei
   *  der Rettung über GreenPT). */
  pageTitle?: string;
}

export interface CrawlOptions {
  maxUrls: number;
  timeout: number;
  /** `fullContent` als Markdown mit Überschriften und Absätzen statt als
   *  plattgedrückter Text — für eine Seite, die als Dokument gelesen wird
   *  (`namedPages`). Fehlt dem Crawler das Markdown, bleibt es beim Text. */
  structured?: boolean;
}

/**
 * How many failed URLs per batch may be retried through GreenPT's scraper.
 *
 * Each rescue spends from the GreenPT account budget (600 requests / 15 min,
 * shared with web search and reranking). Two is enough for the case this exists
 * for — one blocked page and one served in a format our crawler mis-reads — and
 * low enough that a batch where every crawl fails (a network outage, a wedged
 * container) cannot drain that budget.
 */
const MAX_SCRAPE_RECOVERIES = 2;

/**
 * Last resort for a URL OUR crawler could not read: GreenPT fetches it from its
 * side. Runs only after a concrete failure — the 403 that consilium.europa.eu
 * returned on 03.08.2026, or the EUR-Lex response that yielded zero words — and
 * only for the first {@link MAX_SCRAPE_RECOVERIES} of them. Never fatal: this is
 * already the fallback of a fallback, and the scraper's circuit breaker keeps a
 * dead provider from costing time.
 */
async function recoverViaScrape(url: string): Promise<string | null> {
  if (!scrapeAvailable()) return null;
  try {
    const content = await scrapePage(url, 'markdown');
    log.info(`[Crawl] Recovered via GreenPT scrape: ${url} (${content.length} chars)`);
    return content;
  } catch (error) {
    log.warn(
      `[Crawl] Scrape recovery failed for ${url}: ${error instanceof Error ? error.message : error}`
    );
    return null;
  }
}

/**
 * Select the top URLs by relevance and crawl them for full content.
 * Returns the merged results with crawled content replacing snippets where successful.
 */
export async function selectAndCrawlTopUrls<T extends CrawlableResult>(
  results: T[],
  query: string,
  options: CrawlOptions = { maxUrls: 2, timeout: 3000 }
): Promise<(T & CrawledResult)[]> {
  const { maxUrls, timeout, structured = false } = options;

  // Select top URLs by relevance that have valid URLs
  const crawlCandidates = results
    .filter((r) => r.url && r.url.startsWith('http'))
    .sort((a, b) => (b.relevance || 0) - (a.relevance || 0))
    .slice(0, maxUrls);

  if (crawlCandidates.length === 0) {
    log.info('[Crawl] No crawlable URLs found in results');
    return results.map((r) => ({ ...r, crawled: false }));
  }

  log.info(
    `[Crawl] Crawling top ${crawlCandidates.length} URLs for query: "${query.slice(0, 50)}..."`
  );

  const crawlUrlSet = new Set(crawlCandidates.map((c) => c.url));

  // Crawl selected URLs in parallel. A candidate that already carries the page
  // (the search engine read it on the deep tier) is not fetched a second time.
  const crawlPromises = crawlCandidates.map(async (candidate) => {
    const prefetched =
      typeof candidate.fullContent === 'string' ? candidate.fullContent.trim() : '';
    if (prefetched) return { url: candidate.url!, fullContent: prefetched, crawled: true };
    try {
      const crawlResult = await urlCrawlerService.crawlUrl(candidate.url!, {
        timeout,
        maxRetries: 1,
      });

      if (crawlResult.success && crawlResult.data?.content) {
        const markdown = structured ? crawlResult.data.markdownContent?.trim() : undefined;
        const fullContent = markdown || crawlResult.data.content;
        log.info(`[Crawl] Success: ${candidate.url} (${fullContent.length} chars)`);
        return {
          url: candidate.url!,
          fullContent,
          crawled: true,
          ...(crawlResult.data.title ? { pageTitle: crawlResult.data.title } : {}),
        };
      } else {
        log.warn(`[Crawl] Failed: ${candidate.url}: ${crawlResult.error || 'no content'}`);
        return {
          url: candidate.url!,
          crawled: false,
          crawlError: crawlResult.error || 'No content extracted',
        };
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.warn(`[Crawl] Error: ${candidate.url}: ${msg}`);
      return {
        url: candidate.url!,
        crawled: false,
        crawlError: msg,
      };
    }
  });

  const crawlResults: Array<{
    url: string;
    fullContent?: string;
    crawled: boolean;
    crawlError?: string;
    pageTitle?: string;
  }> = await Promise.all(crawlPromises);

  // Recovery pass — sequential and budgeted, so the cost is bounded by
  // MAX_SCRAPE_RECOVERIES no matter how many crawls failed. Runs after our own
  // attempts, never instead of them.
  const failures = crawlResults.filter((r) => !r.crawled).slice(0, MAX_SCRAPE_RECOVERIES);
  const skipped = crawlResults.filter((r) => !r.crawled).length - failures.length;
  if (skipped > 0) {
    log.info(`[Crawl] ${skipped} further failure(s) not retried via GreenPT (budget)`);
  }
  for (const failure of failures) {
    const recovered = await recoverViaScrape(failure.url);
    if (recovered) {
      failure.fullContent = recovered;
      failure.crawled = true;
      delete failure.crawlError;
    }
  }

  const crawlMap = new Map(crawlResults.map((r) => [r.url, r]));

  const successCount = crawlResults.filter((r) => r.crawled).length;
  log.info(`[Crawl] Complete: ${successCount}/${crawlCandidates.length} successful`);

  // Merge crawled content back into results
  const mergedResults: (T & CrawledResult)[] = results.map((result) => {
    if (result.url && crawlUrlSet.has(result.url)) {
      const crawled = crawlMap.get(result.url);
      if (crawled?.crawled && crawled.fullContent) {
        const successResult: T & CrawledResult = {
          ...result,
          fullContent: crawled.fullContent,
          crawled: true,
          ...(crawled.pageTitle ? { pageTitle: crawled.pageTitle } : {}),
        } as T & CrawledResult;
        return successResult;
      }
      const failedResult: T & CrawledResult = {
        ...result,
        crawled: false,
        ...(crawled?.crawlError ? { crawlError: crawled.crawlError } : {}),
      };
      return failedResult;
    }
    const uncrawledResult: T & CrawledResult = { ...result, crawled: false } as T & CrawledResult;
    return uncrawledResult;
  });
  return mergedResults;
}

export interface DistilledCrawlResult extends CrawledResult {
  distilled?: boolean;
  distilledChunks?: DistilledChunk[];
  sourceChars?: number;
}

export interface CrawlAndDistillOptions extends CrawlOptions {
  mode: DistillMode;
  targetChars: number;
  /** @see DistillArgs.condense */
  condense?: boolean;
}

/**
 * Crawl, then keep the part of the page that answers the question.
 *
 * Added ALONGSIDE `selectAndCrawlTopUrls` rather than replacing it: the board
 * agent's scrapeSource and `namedPages` depend on that function's exact contract.
 *
 * Unlike the raw crawler this sets `content` — the crawler only ever adds
 * `fullContent` and leaves the merge to its caller, which is how one of the two
 * ChatGraph crawl sites ended up never setting `crawled` at all.
 */
export async function crawlAndDistill<T extends CrawlableResult>(
  results: T[],
  query: string,
  options: CrawlAndDistillOptions
): Promise<(T & DistilledCrawlResult)[]> {
  const crawled = await selectAndCrawlTopUrls(results, query, {
    maxUrls: options.maxUrls,
    timeout: options.timeout,
  });

  const distilled = await Promise.all(
    crawled.map(async (result) => {
      const raw = result.fullContent;
      if (!result.crawled || !raw) return result as T & DistilledCrawlResult;

      const out = await distillPassages({
        text: raw,
        query,
        mode: options.mode,
        targetChars: options.targetChars,
        ...(result.url ? { url: result.url } : {}),
        ...(options.condense ? { condense: true } : {}),
      });

      return {
        ...result,
        content: out.digest || result.content || '',
        crawled: true,
        distilled: out.method !== 'disabled' && out.method !== 'passthrough',
        distilledChunks: out.chunks,
        sourceChars: out.sourceChars,
      } as T & DistilledCrawlResult;
    })
  );

  const kept = distilled.filter((r) => r.distilled);
  if (kept.length > 0) {
    const from = kept.reduce((sum, r) => sum + (r.sourceChars ?? 0), 0);
    const to = kept.reduce((sum, r) => sum + (r.content?.length ?? 0), 0);
    log.info(`[Crawl] Distilled ${kept.length}/${crawled.length} pages: ${from}→${to} chars`);
  }
  return distilled;
}
