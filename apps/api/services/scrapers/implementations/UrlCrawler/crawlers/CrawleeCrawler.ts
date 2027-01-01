/**
 * Crawlee Crawler
 * Crawlee integration with CheerioCrawler and PlaywrightCrawler fallback
 */

import {
  type CheerioCrawler as CheerioCrawlerClass,
  type CheerioCrawlingContext,
} from '@crawlee/cheerio';
import {
  type Configuration as CrawleeConfiguration,
  type Log,
  type MemoryStorageBackend as MemoryStorageBackendClass,
} from '@crawlee/core';
import {
  type PlaywrightCrawler as PlaywrightCrawlerClass,
  type PlaywrightCrawlingContext,
} from '@crawlee/playwright';

import { type CrawlerConfig, type RawCrawlResult, type CrawlOptions } from '../types.js';

import { type GuardedHttpClient as GuardedHttpClientClass } from './guardedHttpClient.js';

interface CrawleeModule {
  CheerioCrawler: typeof CheerioCrawlerClass;
  PlaywrightCrawler: typeof PlaywrightCrawlerClass;
  Configuration: typeof CrawleeConfiguration;
  MemoryStorageBackend: typeof MemoryStorageBackendClass;
  GuardedHttpClient: typeof GuardedHttpClientClass;
  log: Log;
}

/**
 * Why the three scoped packages and not the `crawlee` barrel.
 *
 * `crawlee/index.js` re-exports ELEVEN sub-packages eagerly, `@crawlee/jsdom`
 * among them, and `@crawlee/jsdom/internals/jsdom-crawler.js:87` builds a
 * `new ResourceLoader({...})` at module top level. jsdom 27 dropped that export.
 * The root `pnpm.overrides` pin `"jsdom": "30.0.1"` (f453965bc, 31.07.2026)
 * applies to `@crawlee/jsdom` too — it declares `^26.0.0`, but an override
 * replaces the declared range instead of being checked against it. So since
 * that commit `await import('crawlee')` throws on the very first line, in every
 * container, for every URL. Every crawl has silently run on the naive
 * FetchCrawler since: hence the 403 from consilium.europa.eu and the unreadable
 * EUR-Lex hit on 03.08.2026.
 *
 * We use CheerioCrawler and PlaywrightCrawler; neither `@crawlee/cheerio`,
 * `@crawlee/playwright` nor `@crawlee/core` depends on jsdom at all. Importing
 * them directly means the broken module is never loaded and the override can
 * stay where the security bump put it.
 */
let cachedModule: CrawleeModule | null = null;
let importFailure: Error | null = null;

async function loadCrawlee(): Promise<CrawleeModule> {
  if (cachedModule) return cachedModule;
  if (importFailure) throw importFailure;

  try {
    const [cheerio, core, playwright, guarded] = await Promise.all([
      import('@crawlee/cheerio'),
      import('@crawlee/core'),
      import('@crawlee/playwright'),
      import('./guardedHttpClient.js'),
    ]);
    cachedModule = {
      CheerioCrawler: cheerio.CheerioCrawler,
      PlaywrightCrawler: playwright.PlaywrightCrawler,
      Configuration: core.Configuration,
      MemoryStorageBackend: core.MemoryStorageBackend,
      GuardedHttpClient: guarded.GuardedHttpClient,
      log: core.log,
    };
    return cachedModule;
  } catch (error) {
    // Loud, and exactly once per process. A missing crawler is a deployment
    // defect, not a property of the page being fetched — the previous wording
    // ("Crawlee not available: …") arrived at `console.log` next to genuine
    // remote failures and read like one for three days.
    importFailure =
      error instanceof Error ? error : new Error(String(error ?? 'Unknown import error'));
    console.error(
      '[CrawleeCrawler] Crawlee konnte nicht geladen werden — alle Crawls laufen ab jetzt auf dem einfachen fetch-Pfad (kein JavaScript, keine Bot-Umgehung). Das ist ein Installationsfehler, kein Seitenproblem:',
      importFailure.message
    );
    throw importFailure;
  }
}

interface CrawlerServices {
  configuration: CrawleeConfiguration;
  storageBackend: MemoryStorageBackendClass;
}

interface CrawlerRunOptions {
  crawlerMode: string;
  maxConcurrency: number;
  maxRetries: number;
  timeout: number;
  maxContentLength: number;
  userAgent: string;
  requestTimeoutSecs: number;
  enhancedMetadata?: boolean | undefined;
  headless?: boolean | undefined;
  metadataOnly?: boolean | undefined;
}

export class CrawleeCrawler {
  constructor(private config: CrawlerConfig) {}

  /**
   * Crawls URL using Crawlee with memory-only storage
   */
  async crawlWithCrawlee(url: string, options: CrawlOptions = {}): Promise<RawCrawlResult> {
    const crawlee = await loadCrawlee();
    const { log } = crawlee;

    // Reduce Crawlee log verbosity - only show warnings and errors
    log.setLevel(log.LEVELS.WARNING);

    // Per-crawler in-memory storage to avoid shared disk storage races. Each
    // crawler gets its own backend: a shared one would remember the URL as
    // handled and the Playwright fallback would skip it.
    const crawlerServices = (): CrawlerServices => ({
      configuration: new crawlee.Configuration({ persistStorage: false }),
      storageBackend: new crawlee.MemoryStorageBackend(),
    });

    const crawlOptions: CrawlerRunOptions = {
      ...this.config,
      ...options,
      requestTimeoutSecs: Math.floor((options.timeout || this.config.timeout) / 1000),
    } as CrawlerRunOptions;

    // Try CheerioCrawler first
    try {
      return await this.runCheerioCrawler(
        url,
        crawlOptions,
        crawlee.CheerioCrawler,
        crawlerServices(),
        new crawlee.GuardedHttpClient()
      );
    } catch (cheerioError) {
      console.log(
        `[CrawleeCrawler] CheerioCrawler failed, trying PlaywrightCrawler:`,
        cheerioError instanceof Error ? cheerioError.message : 'Unknown error'
      );

      // Check if error suggests JavaScript requirement
      if (this.requiresJavaScript(cheerioError)) {
        try {
          return await this.runPlaywrightCrawler(
            url,
            crawlOptions,
            crawlee.PlaywrightCrawler,
            crawlerServices()
          );
        } catch (playwrightError) {
          console.error(
            '[CrawleeCrawler] Both crawlers failed for %s:',
            url,
            playwrightError instanceof Error ? playwrightError.message : 'Unknown error'
          );
          throw playwrightError;
        }
      } else {
        throw cheerioError;
      }
    }
  }

  /**
   * Runs CheerioCrawler with in-memory storage
   */
  private async runCheerioCrawler(
    url: string,
    options: CrawlerRunOptions,
    CheerioCrawler: typeof CheerioCrawlerClass,
    services: CrawlerServices,
    httpClient: GuardedHttpClientClass
  ): Promise<RawCrawlResult> {
    const results: RawCrawlResult[] = [];

    const crawler = new CheerioCrawler({
      ...services,
      httpClient,
      ...(options.maxRetries != null && { maxRequestRetries: options.maxRetries }),
      requestHandlerTimeoutSecs: options.requestTimeoutSecs,
      maxConcurrency: 1, // Single URL crawl
      maxRequestsPerCrawl: 1,
      saveResponseCookies: false,

      requestHandler: async ({ request, response, $ }: CheerioCrawlingContext) => {
        try {
          // Redirects are not followed here (see GuardedHttpClient). Failing
          // hands the URL to the fetch fallback, which validates every hop.
          if (response.status >= 300 && response.status < 400) {
            request.noRetry = true;
            throw new Error(`HTTP ${response.status}: redirect not followed`);
          }

          // Validate response
          if (response.status >= 400) {
            throw new Error(`HTTP ${response.status}: ${response.statusText || 'Request failed'}`);
          }

          // Check content type
          const contentType = response.headers.get('content-type') || '';
          if (!contentType.includes('text/html')) {
            throw new Error(`Unsupported content type: ${contentType}`);
          }

          // Check content length
          const contentLength = response.headers.get('content-length');
          if (contentLength && parseInt(contentLength) > options.maxContentLength) {
            throw new Error(`Content too large: ${contentLength} bytes`);
          }

          const html = $.html();

          // Basic check for JavaScript requirement
          if (this.detectJavaScriptRequired($, html)) {
            throw new Error('JavaScript required for this page');
          }

          results.push({
            html,
            finalUrl: request.loadedUrl || request.url,
            statusCode: response.status,
          });
        } catch (error) {
          console.error(
            `[CrawleeCrawler] CheerioCrawler request handler error for ${request.url}:`,
            error instanceof Error ? error.message : 'Unknown error'
          );
          throw error;
        }
      },

      errorHandler: (ctx, error) => {
        console.error(
          `[CrawleeCrawler] CheerioCrawler error for ${ctx.request.url}:`,
          error.message
        );
      },

      // Custom headers
      preNavigationHooks: [
        // Redirects and address checks live in GuardedHttpClient.
        async ({ request }: CheerioCrawlingContext) => {
          request.headers = {
            ...request.headers,
            ...(options.userAgent != null && { 'User-Agent': options.userAgent }),
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Accept-Encoding': 'gzip, deflate, br',
            DNT: '1',
            Connection: 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
          };
        },
      ],
    });

    try {
      await crawler.run([url]);

      if (results.length === 0) {
        throw new Error('No content extracted from the page');
      }

      return results[0];
    } finally {
      try {
        await crawler.teardown();
      } catch (cleanupError) {
        console.warn(
          '[CrawleeCrawler] Failed to cleanup CheerioCrawler:',
          cleanupError instanceof Error ? cleanupError.message : 'Unknown error'
        );
      }
    }
  }

  /**
   * Runs PlaywrightCrawler with in-memory storage
   */
  private async runPlaywrightCrawler(
    url: string,
    options: CrawlerRunOptions,
    PlaywrightCrawler: typeof PlaywrightCrawlerClass,
    services: CrawlerServices
  ): Promise<RawCrawlResult> {
    const results: RawCrawlResult[] = [];

    const crawler = new PlaywrightCrawler({
      ...services,
      ...(options.maxRetries != null && { maxRequestRetries: options.maxRetries }),
      requestHandlerTimeoutSecs: options.requestTimeoutSecs * 2, // More time for browser
      maxConcurrency: 1,
      maxRequestsPerCrawl: 1,
      headless: options.headless !== false, // Default to headless
      saveResponseCookies: false,

      ...(options.userAgent != null && {
        launchContext: {
          userAgent: options.userAgent,
        },
      }),

      requestHandler: async ({ request, page }: PlaywrightCrawlingContext) => {
        try {
          // Wait for page to load
          await page.waitForLoadState('domcontentloaded');

          // Get final URL after redirects
          const finalUrl = page.url();

          // Get HTML content
          const html = await page.content();

          // Check content length
          if (html.length > options.maxContentLength) {
            throw new Error(`Content too large: ${html.length} characters`);
          }

          results.push({
            html,
            finalUrl,
            statusCode: 200, // Playwright doesn't provide direct access to status code
          });
        } catch (error) {
          console.error(
            `[CrawleeCrawler] PlaywrightCrawler request handler error for ${request.url}:`,
            error instanceof Error ? error.message : 'Unknown error'
          );
          throw error;
        }
      },

      errorHandler: (ctx, error) => {
        console.error(
          `[CrawleeCrawler] PlaywrightCrawler error for ${ctx.request.url}:`,
          error.message
        );
      },
    });

    try {
      await crawler.run([url]);

      if (results.length === 0) {
        throw new Error('No content extracted from the page');
      }

      return results[0];
    } finally {
      try {
        await crawler.teardown();
      } catch (cleanupError) {
        console.warn(
          '[CrawleeCrawler] Failed to cleanup PlaywrightCrawler:',
          cleanupError instanceof Error ? cleanupError.message : 'Unknown error'
        );
      }
    }
  }

  /**
   * Determines if a page requires JavaScript
   */
  private requiresJavaScript(error: unknown): boolean {
    if (!(error instanceof Error)) return false;

    const msg = error.message.toLowerCase();
    return (
      msg.includes('javascript required') ||
      msg.includes('javascript is required') ||
      msg.includes('javascript is disabled') ||
      msg.includes('please enable javascript') ||
      msg.includes('cloudflare') ||
      msg.includes('bot protection') ||
      msg.includes('captcha')
    );
  }

  /**
   * Basic detection for JavaScript-heavy pages
   */
  private detectJavaScriptRequired($: CheerioCrawlingContext['$'], html: string): boolean {
    // Check for common indicators of JavaScript requirement
    const indicators = [
      // Text content indicating JS requirement
      /enable\s+javascript/i,
      /javascript\s+(is\s+)?required/i,
      /javascript\s+(is\s+)?disabled/i,
      /please\s+enable\s+javascript/i,

      // Very minimal content (potential SPA)
      html.length < 1000 && $('script').length > 5,

      // No meaningful text content
      $('body').text().trim().length < 50 && $('script').length > 0,

      // Common framework indicators with minimal content
      (html.includes('ng-app') ||
        html.includes('data-reactroot') ||
        html.includes('__NEXT_DATA__')) &&
        $('body').text().trim().length < 100,
    ];

    return indicators.some((indicator) =>
      typeof indicator === 'boolean' ? indicator : indicator.test(html)
    );
  }
}
