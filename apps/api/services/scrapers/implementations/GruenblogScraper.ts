/**
 * Grünblog Scraper
 * Scrapes gruenblog.com — the online magazine of the German Green Party
 * Categories: Wissen, Meinen, Machen
 */

import * as cheerio from 'cheerio';
import { type AnyNode } from 'domhandler';

import { getQdrantInstance } from '../../../database/services/QdrantService/index.js';
import {
  scrollDocuments,
  batchUpsert,
  batchDelete,
  getCollectionStats,
} from '../../../database/services/QdrantService/operations/batchOperations.js';
import { BRAND } from '../../../utils/domainUtils.js';
import { generatePointId } from '../../../utils/validation/index.js';
import { chunkQualityService } from '../../ChunkQualityService/index.js';
import {
  smartChunkDocument,
  buildEmbeddingTextsForChunks,
  structurePayload,
  embeddingPayload,
  offsetPayload,
} from '../../document-services/index.js';
import { mistralEmbeddingService } from '../../mistral/index.js';
import { BaseScraper } from '../base/BaseScraper.js';
import { recordSyncEvent, toExcerpt } from '../syncEventRecorder.js';
import { batchProcess } from '../utils/batchFetch.js';
import {
  type DeadLinkTarget,
  GONE_SINCE_FIELD,
  GoneTracker,
  type GoneSkipReasons,
} from '../utils/goneTracker.js';
import { htmlToStructuredText, removeUnwantedElements } from '../utils/htmlCleaner.js';

import type { QdrantService } from '../../../database/services/QdrantService/index.js';
import type { ScraperResult } from '../types.js';

/**
 * Extracted content from a Grünblog article
 */
interface ExtractedContent {
  title: string;
  description: string;
  text: string;
  publishedAt: string | null;
  authors: string[];
  primaryCategory: string | null;
  subcategories: string[];
}

/**
 * Process result for an article
 */
interface ProcessResult {
  stored: boolean;
  reason?: string;
  chunks?: number;
  vectors?: number;
  updated?: boolean;
}

/**
 * Existing article check result
 */
interface ExistingArticle {
  content_hash: string;
  goneSince: unknown;
  indexed_at: string;
}

/**
 * Skip reason tracking
 */
interface SkipReason {
  count: number;
  examples: string[];
}

/**
 * Full crawl result
 */
export interface GruenblogCrawlResult extends DeadLinkTarget {
  totalUrls: number;
  stored: number;
  updated: number;
  skipped: number;
  totalVectors: number;
  duration: number;
  skipReasons: {
    too_short: SkipReason;
    no_chunks: SkipReason;
    unchanged: SkipReason;
    fetch_error: SkipReason;
  } & GoneSkipReasons;
}

/**
 * Crawl options
 */
export interface GruenblogCrawlOptions {
  forceUpdate?: boolean;
  maxArticles?: number | null;
}

/**
 * Extract content from HTML using Rank Math JSON-LD and .entry-content
 */
export function extractGruenblogArticle(html: string): ExtractedContent {
  const $ = cheerio.load(html);

  let jsonLdData: Record<string, unknown> | null = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const raw: unknown = JSON.parse($(el).html() || '');
      const data = raw as Record<string, unknown>;
      if (Array.isArray(data['@graph'])) {
        const nodes = data['@graph'] as Record<string, unknown>[];
        const found = nodes.find(
          (node) =>
            node['@type'] === 'Article' ||
            node['@type'] === 'BlogPosting' ||
            node['@type'] === 'NewsArticle'
        );
        if (found) jsonLdData = found;
      } else if (data['@type'] === 'Article' || data['@type'] === 'BlogPosting') {
        jsonLdData = data;
      }
    } catch {
      // Ignore parse errors
    }
  });

  const title =
    (jsonLdData?.['headline'] as string | undefined) ||
    $('h1.entry-title').text().trim() ||
    $('h1').first().text().trim() ||
    $('title').text().trim() ||
    '';

  const description =
    (jsonLdData?.['description'] as string | undefined) ||
    $('meta[property="og:description"]').attr('content') ||
    $('meta[name="description"]').attr('content') ||
    '';

  const publishedAt =
    (jsonLdData?.['datePublished'] as string | undefined) ||
    $('meta[property="article:published_time"]').attr('content') ||
    $('time[datetime]').first().attr('datetime') ||
    null;

  const authors: string[] = [];
  if (jsonLdData?.['author']) {
    const authorRaw = jsonLdData['author'];
    const authorData = Array.isArray(authorRaw) ? (authorRaw as unknown[]) : [authorRaw];
    for (const a of authorData) {
      const name = typeof a === 'string' ? a : (a as Record<string, unknown> | null)?.['name'];
      if (typeof name === 'string' && name.length > 1) authors.push(name);
    }
  }
  if (authors.length === 0) {
    $('.author-name, .entry-author a, .author a').each((_, el) => {
      const name = $(el).text().trim();
      if (name && name.length > 1 && !authors.includes(name)) {
        authors.push(name);
      }
    });
  }

  // Extract categories
  const categories: string[] = [];
  $('a[rel="category tag"], .cat-links a, .entry-categories a').each((_, el) => {
    const cat = $(el).text().trim();
    if (cat && !categories.includes(cat)) categories.push(cat);
  });
  const primaryCategory = categories[0] || null;
  const subcategories = categories.slice(1);

  // Remove unwanted elements before extracting text
  removeUnwantedElements($, [
    'script',
    'style',
    'noscript',
    'iframe',
    'nav',
    'header',
    'footer',
    '.navigation',
    '.sidebar',
    '.cookie-banner',
    '.cookie-notice',
    '.popup',
    '.modal',
    '[role="navigation"]',
    '[role="banner"]',
    '[role="contentinfo"]',
    '.breadcrumb',
    '.social-share',
    '.share-buttons',
    '.related-content',
    '.author-info',
    '.author-bio',
    '.elementor-widget-container .elementor-icon-list',
    '.elementor-menu-toggle',
    '.wp-block-separator',
    '.post-navigation',
    '.comments-area',
    // `.entry-content` umschließt hier das ganze Elementor-Template, nicht nur
    // den Artikel: Merken-Knopf samt Login-Formular, Like-Zähler, Social-Icons
    // und die drei Teaser fremder Artikel unter „Das könnte dich auch
    // interessieren" (#4280).
    '.cbxwpbkmarkwrap',
    '.oacs-spl-like-button-wrapper',
    '.elementor-widget-social-icons',
    '.blog-3col',
  ]);

  // Extract article body from .entry-content
  // `.html()` liefert nur das erste Element der Auswahl; `.text()` hatte
  // alle verkettet. Deshalb über die Auswahl mappen, wie GrueneAtScraper.
  const structuredTextOf = (selection: cheerio.Cheerio<AnyNode>): string =>
    htmlToStructuredText(
      selection
        .map((_, node) => $(node).html() ?? '')
        .get()
        .join('\n')
    );
  const contentEl = $('.entry-content');
  const text = contentEl.length > 0 ? structuredTextOf(contentEl) : structuredTextOf($('article'));

  return {
    title: title.substring(0, 500),
    description: (description || '').substring(0, 1000),
    text,
    publishedAt,
    authors: authors.slice(0, 5),
    primaryCategory,
    subcategories,
  };
}

/**
 * Grünblog website scraper
 */
export class GruenblogScraper extends BaseScraper {
  private baseUrl: string;
  private crawlDelay: number;
  private timeout: number;
  private maxRetries: number;
  private userAgent: string;
  private qdrantService: QdrantService | null;

  constructor() {
    super({
      collectionName: 'gruenblog_documents',
      verbose: true,
    });

    this.baseUrl = 'https://gruenblog.com';
    this.crawlDelay = 300;
    this.timeout = 30000;
    this.maxRetries = 3;
    this.userAgent = BRAND?.botUserAgent || 'Gruenerator-Bot/1.0';
    this.qdrantService = null;
  }

  private get qdrant(): QdrantService {
    if (!this.qdrantService) {
      throw new Error('GruenblogScraper not initialized. Call init() first.');
    }
    return this.qdrantService;
  }

  /**
   * Initialize services
   */
  async init(): Promise<void> {
    this.qdrantService = getQdrantInstance();
    await this.qdrantService.init();
    await mistralEmbeddingService.init();
    this.log('Service initialized');
  }

  /**
   * Main scraping method (implements abstract method from BaseScraper)
   */
  async scrape(): Promise<ScraperResult> {
    const result = await this.fullCrawl();
    return {
      documentsProcessed: result.stored + result.updated,
      chunksCreated: result.totalVectors,
      vectorsStored: result.totalVectors,
      errors: result.skipReasons.fetch_error.examples,
      duration: result.duration * 1000,
    };
  }

  /**
   * Fetch page with retry logic
   */
  async #fetchPage(url: string): Promise<{ html: string; finalUrl: string | null } | null> {
    const response = await this.fetchWithRetry(url, {
      timeout: this.timeout,
      maxRetries: this.maxRetries,
      userAgent: this.userAgent,
    });

    const contentType = response.headers.get('content-type') || '';
    if (
      !contentType.includes('text/html') &&
      !contentType.includes('text/xml') &&
      !contentType.includes('application/xml')
    ) {
      return null;
    }

    return { html: await response.text(), finalUrl: response.url || null };
  }

  /**
   * Discover article URLs from the sitemap
   */
  async discoverFromSitemap(): Promise<string[]> {
    const sitemapUrl = `${this.baseUrl}/post-sitemap.xml`;
    this.log(`Fetching sitemap: ${sitemapUrl}`);

    try {
      const xml = (await this.#fetchPage(sitemapUrl))?.html;
      if (!xml) {
        this.log('Failed to fetch sitemap');
        return [];
      }

      const $ = cheerio.load(xml, { xmlMode: true });
      const urls: string[] = [];

      $('url > loc').each((_, el) => {
        const loc = $(el).text().trim();
        if (loc) urls.push(loc);
      });

      this.log(`Discovered ${urls.length} URLs from sitemap`);
      return urls;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(`[Gruenblog] Failed to fetch sitemap: ${errorMessage}`);
      return [];
    }
  }

  /**
   * Check if article exists in Qdrant
   */
  async #articleExists(url: string): Promise<ExistingArticle | null> {
    try {
      const points = await scrollDocuments(
        this.qdrant.readClient(this.config.collectionName),
        this.config.collectionName,
        {
          must: [{ key: 'source_url', match: { value: url } }],
        },
        {
          limit: 1,
          withPayload: true,
          withVector: false,
        }
      );

      if (points.length > 0) {
        const payload = points[0].payload;
        return {
          content_hash: payload.content_hash as string,
          indexed_at: payload.indexed_at as string,
          goneSince: payload[GONE_SINCE_FIELD],
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Delete article from Qdrant
   */
  async #deleteArticle(url: string): Promise<void> {
    await batchDelete(
      this.qdrant.writeClient(this.config.collectionName),
      this.config.collectionName,
      {
        must: [{ key: 'source_url', match: { value: url } }],
      }
    );
  }

  /**
   * Process and store article
   */
  async #processAndStoreArticle(url: string, content: ExtractedContent): Promise<ProcessResult> {
    if (!content.text || content.text.length < 100) {
      return { stored: false, reason: 'too_short' };
    }

    const contentHash = this.generateHash(content.text);

    const existing = await this.#articleExists(url);
    if (existing && existing.content_hash === contentHash) {
      return { stored: false, reason: 'unchanged' };
    }

    if (existing) {
      await this.#deleteArticle(url);
    }

    const chunks = await smartChunkDocument(content.text, {
      baseMetadata: {
        title: content.title,
        source: 'gruenblog',
        source_url: url,
      },
    });

    if (chunks.length === 0) {
      return { stored: false, reason: 'no_chunks' };
    }

    const chunkTexts = chunks.map((c) => c.text);
    const embeddings = await mistralEmbeddingService.generateBatchEmbeddings(
      buildEmbeddingTextsForChunks(chunks, content.title)
    );

    const points = chunks.map((chunk, index) => ({
      id: generatePointId('gruenblog', url, index),
      vector: embeddings[index],
      payload: {
        article_id: `gruenblog_${contentHash}`,
        source_url: url,
        content_hash: contentHash,
        chunk_index: index,
        chunk_text: chunkTexts[index],
        ...structurePayload(chunk),
        ...embeddingPayload(),
        ...offsetPayload(chunk),
        quality_score: chunkQualityService.calculateQualityScore(chunkTexts[index]),
        content_type: 'artikel',
        primary_category: content.primaryCategory,
        subcategories: content.subcategories,
        title: content.title,
        description: content.description,
        authors: content.authors,
        published_at: content.publishedAt,
        source: 'gruenblog',
        indexed_at: new Date().toISOString(),
        ...(index === 0 ? { full_text: content.text } : {}),
      },
    }));

    for (let i = 0; i < points.length; i += 10) {
      const batch = points.slice(i, i + 10);
      await batchUpsert(
        this.qdrant.writeClient(this.config.collectionName),
        this.config.collectionName,
        batch
      );
    }

    recordSyncEvent({
      title: content.title,
      sourceUrl: url,
      sourceGroupId: 'gruenblog',
      sourceName: 'Grünblog',
      excerpt: toExcerpt(content.description || content.text),
      landesverband: null,
      collection: this.config.collectionName,
      eventType: existing ? 'updated' : 'stored',
      publishedAt: content.publishedAt,
    });

    return { stored: true, chunks: chunks.length, vectors: points.length, updated: !!existing };
  }

  /**
   * Full crawl of all articles
   */
  async fullCrawl(options: GruenblogCrawlOptions = {}): Promise<GruenblogCrawlResult> {
    const { forceUpdate = false, maxArticles = null } = options;
    const startTime = Date.now();

    this.log('\n===================================');
    this.log('Starting Gruenblog full crawl');
    this.log(`Force update: ${forceUpdate}`);
    if (maxArticles) this.log(`Max articles: ${maxArticles}`);
    this.log('===================================\n');

    const result: GruenblogCrawlResult = {
      totalUrls: 0,
      stored: 0,
      updated: 0,
      skipped: 0,
      errors: 0,
      deadLinks: 0,
      deadLinkSamples: [],
      totalVectors: 0,
      duration: 0,
      skipReasons: {
        too_short: { count: 0, examples: [] },
        no_chunks: { count: 0, examples: [] },
        unchanged: { count: 0, examples: [] },
        fetch_error: { count: 0, examples: [] },
      },
    };

    try {
      const urls = await this.discoverFromSitemap();
      result.totalUrls = urls.length;

      const urlsToProcess = (maxArticles ? urls.slice(0, maxArticles) : urls).filter((url) => {
        if (this.visitedUrls.has(url)) return false;
        this.visitedUrls.add(url);
        return true;
      });

      this.log(`Prefetching ${urlsToProcess.length} pages (concurrency: 5)...`);
      const fetched = await batchProcess(urlsToProcess, (url) => this.#fetchPage(url), {
        concurrency: 5,
        delayMs: this.crawlDelay,
      });
      const gone = new GoneTracker(this.qdrant, this.config.collectionName);

      for (let i = 0; i < fetched.length; i++) {
        const entry = fetched[i];
        const url = entry.item;

        if ('error' in entry) {
          if (await gone.rejected(url, entry.reason)) continue;
          result.errors++;
          result.skipReasons.fetch_error.count++;
          if (result.skipReasons.fetch_error.examples.length < 5) {
            result.skipReasons.fetch_error.examples.push(url);
          }
          continue;
        }

        const page = entry.result;
        if (!page || !(await gone.answered(url, page.finalUrl))) {
          result.skipped++;
          continue;
        }
        const { html } = page;

        try {
          const content = extractGruenblogArticle(html);

          if (!forceUpdate) {
            const existing = await this.#articleExists(url);
            if (existing) {
              if (existing.goneSince != null) await gone.clear(url);
              const contentHash = this.generateHash(content.text || '');
              if (existing.content_hash === contentHash) {
                result.skipped++;
                result.skipReasons.unchanged.count++;
                if (result.skipReasons.unchanged.examples.length < 5) {
                  result.skipReasons.unchanged.examples.push(url);
                }
                continue;
              }
            }
          }

          const processResult = await this.#processAndStoreArticle(url, content);

          if (processResult.stored) {
            if (processResult.updated) {
              result.updated++;
            } else {
              result.stored++;
            }
            result.totalVectors += processResult.vectors || 0;
            this.log(
              `[${i + 1}/${fetched.length}] "${content.title?.substring(0, 50)}" (${processResult.chunks} chunks)`
            );
          } else {
            result.skipped++;
            const reason = processResult.reason;
            const skipReason = reason
              ? result.skipReasons[reason as keyof typeof result.skipReasons]
              : null;
            if (skipReason) {
              skipReason.count++;
              if (skipReason.examples.length < 5) {
                skipReason.examples.push(url);
              }
            }
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';
          console.error(`[Gruenblog] Error processing ${url}: ${errorMessage}`);
          result.errors++;
        }
      }

      gone.settle(result, urlsToProcess.length);
      await gone.flush(urlsToProcess.length);
      Object.assign(result.skipReasons, gone.skipReasons);
      for (const failure of gone.failures) {
        console.error(`[Gruenblog] ${failure}`);
        result.errors++;
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[Gruenblog] Crawl failed:', errorMessage);
      throw error;
    }

    result.duration = Math.round((Date.now() - startTime) / 1000);

    this.log('\n===================================');
    this.log(
      `COMPLETED: ${result.stored} new, ${result.updated} updated (${result.totalVectors} vectors)`
    );
    this.log(
      `Skipped: ${result.skipped}, Errors: ${result.errors}, Dead links: ${result.deadLinks}`
    );
    this.log(`Duration: ${result.duration}s`);

    if (result.skipped > 0) {
      this.log('\nSkip Breakdown:');
      const sr = result.skipReasons;
      if (sr.unchanged.count > 0) this.log(`  Unchanged: ${sr.unchanged.count}`);
      if (sr.too_short.count > 0) this.log(`  Too short: ${sr.too_short.count}`);
      if (sr.no_chunks.count > 0) this.log(`  No chunks: ${sr.no_chunks.count}`);
      if (sr.fetch_error.count > 0) this.log(`  Fetch errors: ${sr.fetch_error.count}`);
    }

    this.log('===================================');

    return result;
  }

  /**
   * Incremental update (only new/changed content)
   */
  async incrementalUpdate(): Promise<GruenblogCrawlResult> {
    return this.fullCrawl({ forceUpdate: false });
  }

  /**
   * Get collection statistics
   */
  async getStats(): Promise<{
    collection: string;
    vectors_count?: number;
    points_count?: number;
    status?: string;
    error?: string;
  }> {
    try {
      const stats = await getCollectionStats(
        this.qdrant.readClient(this.config.collectionName),
        this.config.collectionName
      );
      return {
        collection: this.config.collectionName,
        ...(stats.vectors_count !== undefined && { vectors_count: stats.vectors_count }),
        ...(stats.points_count !== undefined && { points_count: stats.points_count }),
        ...(stats.status !== undefined && { status: stats.status }),
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return { collection: this.config.collectionName, error: errorMessage };
    }
  }
}

export const gruenblogScraperService = new GruenblogScraper();
export default gruenblogScraperService;
