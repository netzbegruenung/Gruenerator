/**
 * GreenPT's scraper (`POST /v1/tools/crawl/scrape`): one page, fetched from
 * GreenPT's side, as markdown or raw HTML. For pages our own crawler cannot
 * reach — trends24.in answers the production server with 403, some sites block
 * our IP range — not as the first way to read a page.
 *
 * Measured 16.12.2026: trends24 1.4 s with every trend in the HTML, the
 * Grüne Regierungsprogramm PDF (405k chars) 1.0 s, a Bundestag Drucksache PDF
 * 0.7 s. A client-rendered app returned only its cookie banner, so a JS page is
 * not reliably rescued. Melious' `scrape-url` was compared and failed on both
 * PDFs.
 */

import { createLogger } from '../../../utils/logger.js';
import { recordOperation } from '../../usage/UsageTrackingService.js';
import { CircuitBreaker } from '../searchRetryStrategy.js';

import { greenptConfigured, greenptPost } from './client.js';

const log = createLogger('GreenPTScrape');

const SCRAPE_TIMEOUT_MS = 30_000;

const scrapeCircuit = new CircuitBreaker({
  failureThreshold: 2,
  resetTimeMs: 5 * 60 * 1000,
  label: 'GreenPTScrape',
});

export type ScrapeFormat = 'markdown' | 'rawHtml';

interface ScrapeResponse {
  success?: boolean;
  data?: {
    markdown?: string;
    rawHtml?: string;
    metadata?: { statusCode?: number };
  };
}

export class ScrapeEmptyError extends Error {
  constructor(url: string) {
    super(`GreenPT scrape returned no content for ${url}`);
    this.name = 'ScrapeEmptyError';
  }
}

export function scrapeAvailable(): boolean {
  return greenptConfigured();
}

/**
 * The page in the requested format. `markdown` is the main content only
 * (navigation and footer dropped); `rawHtml` is the untouched document, for
 * callers that parse it themselves.
 */
export async function scrapePage(url: string, format: ScrapeFormat): Promise<string> {
  recordOperation({ unit: 'searches', provider: 'greenpt', model: 'scrape' });
  const body = await greenptPost<ScrapeResponse>('/tools/crawl/scrape', {
    body: { url, formats: [format], onlyMainContent: format === 'markdown' },
    timeoutMs: SCRAPE_TIMEOUT_MS,
    breaker: scrapeCircuit,
  });
  const content = body.data?.[format]?.trim() ?? '';
  if (!content) throw new ScrapeEmptyError(url);
  log.info(`[Scrape] ${url} → ${content.length} chars (${format})`);
  return content;
}

/** Test-only: reset the circuit. */
export function _resetGreenPTScrapeForTests(): void {
  scrapeCircuit.reset();
}
