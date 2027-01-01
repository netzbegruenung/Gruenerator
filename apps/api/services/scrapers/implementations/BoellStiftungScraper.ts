/**
 * Böll Stiftung Scraper
 * Scrapes Heinrich Böll Stiftung website (boell.de)
 * Focuses on political topics, articles, dossiers, and atlases
 */

import * as cheerio from 'cheerio';

import { getQdrantInstance } from '../../../database/services/QdrantService/index.js';
import {
  scrollDocuments,
  batchUpsert,
  batchDelete,
  getCollectionStats,
  setPayload,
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
import { extractMainContent, extractDate } from '../utils/contentExtractor.js';
import {
  type DeadLinkTarget,
  GONE_SINCE_FIELD,
  GoneTracker,
  type GoneSkipReasons,
} from '../utils/goneTracker.js';
import {
  extractTitle,
  extractMetaDescription,
  removeUnwantedElements,
} from '../utils/htmlCleaner.js';

import type { QdrantService } from '../../../database/services/QdrantService/index.js';
import type { ScraperResult } from '../types.js';

/**
 * Content type classification
 */
export type BoellContentType = 'atlas' | 'dossier' | 'schwerpunkt' | 'artikel';

/**
 * Region classification
 */
export type BoellRegion =
  | 'afrika'
  | 'asien'
  | 'europa'
  | 'lateinamerika'
  | 'nahost'
  | 'nordamerika'
  | 'transatlantisch'
  | null;

/**
 * Extracted content from article
 */
interface ExtractedContent {
  title: string;
  description: string;
  text: string;
  publishedAt: string | null;
  contentType: BoellContentType;
  topics: string[];
  topic: string | null;
  region: BoellRegion;
  authors: string[];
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
  published_at: string | null;
}

/**
 * boell.de pages carry no date meta tag or `<time>` — only a German text date
 * („21. Januar 2026“) — but every article URL has `/de/YYYY/MM/DD/`.
 */
export function dateFromBoellUrl(url: string): string | null {
  const match = /\/(?:de|en)\/(\d{4})\/(\d{2})\/(\d{2})\//.exec(url);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

/**
 * Crawl options
 */
export interface BoellCrawlOptions {
  /** Force update even if content hasn't changed */
  forceUpdate?: boolean;
  /** Maximum number of articles to process */
  maxArticles?: number | null;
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
export interface BoellCrawlResult extends DeadLinkTarget {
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
    excluded: SkipReason;
    fetch_error: SkipReason;
  } & GoneSkipReasons;
}

/**
 * Search options
 */
export interface BoellSearchOptions {
  contentType?: BoellContentType | null;
  topic?: string | null;
  limit?: number;
  threshold?: number;
}

/**
 * Article search result
 */
export interface BoellArticleResult {
  id: string;
  score: number;
  title: string;
  content_type: BoellContentType;
  primary_category: string | null;
  subcategories: string[];
  source_url: string;
  matchedChunk: string;
}

/**
 * Collection statistics
 */
export interface BoellStats {
  collection: string;
  vectors_count?: number;
  points_count?: number;
  status?: string;
  error?: string;
}

/**
 * Böll Stiftung website scraper
 */
export class BoellStiftungScraper extends BaseScraper {
  private baseUrl: string;
  private crawlDelay: number;
  private batchSize: number;
  private maxDepth: number;
  private timeout: number;
  private maxRetries: number;
  private userAgent: string;
  private topicSlugs: readonly string[];
  private regionMapping: Record<string, BoellRegion>;
  private excludePatterns: readonly RegExp[];
  private qdrantService: QdrantService | null;

  constructor() {
    super({
      collectionName: 'boell_stiftung_documents',
      verbose: true,
    });

    this.baseUrl = 'https://www.boell.de';
    this.crawlDelay = 300;
    this.batchSize = 10;
    this.maxDepth = 2;
    this.timeout = 30000;
    this.maxRetries = 3;
    this.userAgent = BRAND?.botUserAgent || 'Gruenerator-Bot/1.0';
    this.qdrantService = null;

    // Comprehensive topic list for Böll Stiftung
    this.topicSlugs = [
      'afrika',
      'arbeit',
      'asien',
      'aussen-sicherheitspolitik',
      'bildung',
      'buergerbeteiligung',
      'commons',
      'digitalisierung',
      'energiewende',
      'europaeische-union',
      'europapolitik',
      'familienpolitik',
      'feminismus',
      'finanzen',
      'film',
      'geoengineering',
      'geschlechterdemokratie',
      'gruene-geschichte',
      'heinrich-boell',
      'hochschule',
      'infrastruktur',
      'inklusion',
      'klima',
      'kohleausstieg',
      'kommunalpolitik',
      'kuenstliche-intelligenz',
      'landwirtschaft',
      'lateinamerika',
      'literatur',
      'lsbtiq',
      'medienpolitik',
      'menschenrechte',
      'migration',
      'mobilitaet',
      'naher-osten',
      'nordafrika',
      'nordamerika',
      'oeffentliche-raeume',
      'ost-suedosteuropa',
      'plastik',
      'politikforschung',
      'populismus',
      'ressourcen',
      'schule',
      'sozialpolitik',
      'stadtentwicklung',
      'teilhabe',
      'theater',
      'transatlantische-beziehungen',
      'verkehrswende',
      'waermewende',
      'weltwirtschaft',
      'zeitdiagnose',
      'zeitgeschichte',
    ] as const;

    // Topic to region mapping
    this.regionMapping = {
      afrika: 'afrika',
      asien: 'asien',
      'europaeische-union': 'europa',
      europapolitik: 'europa',
      lateinamerika: 'lateinamerika',
      'naher-osten': 'nahost',
      nordafrika: 'nahost',
      nordamerika: 'nordamerika',
      'ost-suedosteuropa': 'europa',
      'transatlantische-beziehungen': 'transatlantisch',
    };

    // URL patterns to exclude
    this.excludePatterns = [
      /\/publikationen(\/)?$/i,
      /\/publikationen\?/i,
      /\/veranstaltungen(\/)?$/i,
      /\/stipendien(\/)?$/i,
      /\/en\//i,
      /\/presse(\/)?$/i,
      /\/podcast(s)?(\/)?$/i,
      /\.(pdf|jpg|jpeg|png|gif|mp3|mp4|zip)$/i,
      /\/person\//i,
      /\/kontakt(\/)?$/i,
      /\/newsletter(\/)?$/i,
      /\/spenden(\/)?$/i,
      /\/service(\/)?$/i,
      /\/ueber-uns(\/)?$/i,
      /\/weltweit(\/)?$/i,
      /\/referate-institute(\/)?$/i,
      /\/themen(\/)?$/i,
      /\/suche(\/)?$/i,
      /\/archiv(\/)?$/i,
      /\/mediathek(\/)?$/i,
      /\/shop(\/)?$/i,
      /\/login(\/)?$/i,
      /\/register(\/)?$/i,
    ] as const;
  }

  private get qdrant(): QdrantService {
    if (!this.qdrantService) {
      throw new Error('BoellStiftungScraper not initialized. Call init() first.');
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
      duration: result.duration * 1000, // Convert to ms
    };
  }

  /**
   * Check if URL should be excluded
   */
  #isExcludedUrl(url: string): boolean {
    return this.excludePatterns.some((pattern) => pattern.test(url));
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
    if (!contentType.includes('text/html')) {
      return null;
    }

    return { html: await response.text(), finalUrl: response.url || null };
  }

  /**
   * Extract content from HTML
   */
  #extractContent(html: string, url: string): ExtractedContent {
    const $ = cheerio.load(html);

    // Remove unwanted elements using shared utility
    const removeSelectors = [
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
      '.breadcrumb-nav',
      '[aria-label*="Breadcrumb"]',
      '.social-share',
      '.share-buttons',
      '.related-content',
      '.author-info',
      '.author-bio',
    ];
    removeUnwantedElements($, removeSelectors);

    // Extract metadata using shared utilities
    const title = extractTitle(html) || '';
    const description = extractMetaDescription(html) || '';
    const publishedAt = dateFromBoellUrl(url) ?? extractDate(html);

    // Content extraction selectors (Böll-specific)
    const contentSelectors = [
      '.field--name-body',
      '.node__content',
      'article .content',
      '.article-content',
      '.main-content',
      'main article',
      '.text-content',
      '[role="main"]',
    ];

    // Extract main content using shared utility
    const extraction = extractMainContent(html, {
      contentSelectors,
      removeSelectors,
    });
    const contentText = extraction.content;

    // Extract domain-specific metadata
    const contentType = this.#detectContentType(url, $);
    const topics = this.#extractTopics($, url);
    const region = this.#detectRegion(url, topics);
    const authors = this.#extractAuthors($);

    return {
      title: title.substring(0, 500),
      description: description.substring(0, 1000),
      text: contentText,
      publishedAt,
      contentType,
      topics,
      topic: topics[0] || null,
      region,
      authors,
    };
  }

  /**
   * Detect content type from URL and HTML
   */
  #detectContentType(url: string, $: cheerio.CheerioAPI): BoellContentType {
    const urlLower = url.toLowerCase();

    if (urlLower.includes('atlas') || urlLower.includes('grafiken-und-lizenzbestimmungen')) {
      return 'atlas';
    }
    if (urlLower.includes('dossier')) {
      return 'dossier';
    }
    if (urlLower.includes('schwerpunkt')) {
      return 'schwerpunkt';
    }

    const bodyClass = $('body').attr('class') || '';
    if (bodyClass.includes('node-type-atlas')) return 'atlas';
    if (bodyClass.includes('node-type-dossier')) return 'dossier';
    if (bodyClass.includes('node-type-schwerpunkt')) return 'schwerpunkt';

    return 'artikel';
  }

  /**
   * Extract topics from URL and HTML
   */
  #extractTopics($: cheerio.CheerioAPI, url: string): string[] {
    const topics: string[] = [];

    // Extract from URL
    for (const slug of this.topicSlugs) {
      if (url.includes(`/themen/${slug}`) || url.includes(`/${slug}/`)) {
        topics.push(slug);
      }
    }

    // Extract from tags/taxonomy
    $('.field--name-field-tags a, .tags a, .taxonomy a').each((_, el) => {
      const tag = $(el)
        .text()
        .trim()
        .toLowerCase()
        .replace(
          /[äöü]/g,
          (match) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[match as 'ä' | 'ö' | 'ü'] || match
        )
        .replace(/\s+/g, '-');
      if ((this.topicSlugs as readonly string[]).includes(tag) && !topics.includes(tag)) {
        topics.push(tag);
      }
    });

    return topics.slice(0, 5);
  }

  /**
   * Detect region from topics and URL
   */
  #detectRegion(url: string, topics: string[]): BoellRegion {
    // Check topics first
    for (const topic of topics) {
      if (this.regionMapping[topic]) {
        return this.regionMapping[topic];
      }
    }

    // Check URL
    for (const [slug, region] of Object.entries(this.regionMapping)) {
      if (url.includes(slug)) {
        return region;
      }
    }

    return null;
  }

  /**
   * Extract authors from HTML
   */
  #extractAuthors($: cheerio.CheerioAPI): string[] {
    const authors: string[] = [];

    $('.field--name-field-author a, .author a, .byline a').each((_, el) => {
      const name = $(el).text().trim();
      if (name && name.length > 2 && name.length < 100) {
        authors.push(name);
      }
    });

    return authors.slice(0, 5);
  }

  /**
   * Extract article links from a page
   */
  #extractArticleLinks($: cheerio.CheerioAPI, _baseUrl: string): string[] {
    const links = new Set<string>();
    const datePattern = /\/de\/\d{4}\/\d{2}\/\d{2}\//;
    const themenPattern = /\/de\/themen\/[^/]+\/.+/;

    $('a[href]').each((_, el) => {
      let href = $(el).attr('href');
      if (!href) return;

      // Make absolute
      if (href.startsWith('/')) {
        href = `${this.baseUrl}${href}`;
      }

      // Same domain only
      if (!href.startsWith(this.baseUrl)) return;
      if (!href.includes('/de/')) return;
      if (this.#isExcludedUrl(href)) return;

      // Clean URL
      const cleanUrl = href.split('#')[0].split('?')[0];

      // Must match article patterns
      if (datePattern.test(cleanUrl) || themenPattern.test(cleanUrl)) {
        links.add(cleanUrl);
      }
    });

    return Array.from(links);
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
          published_at: (payload.published_at as string | null | undefined) ?? null,
          goneSince: payload[GONE_SINCE_FIELD],
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * An unchanged text writes no points, so a date the extractor learned later
   * would never reach the stored article — set it on its points directly.
   */
  async #backfillPublishedAt(
    url: string,
    existing: ExistingArticle,
    content: ExtractedContent
  ): Promise<void> {
    if (existing.published_at || !content.publishedAt) return;
    await setPayload(
      this.qdrant.writeClient(this.config.collectionName),
      this.config.collectionName,
      { published_at: content.publishedAt },
      { must: [{ key: 'source_url', match: { value: url } }] }
    );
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
      await this.#backfillPublishedAt(url, existing, content);
      return { stored: false, reason: 'unchanged' };
    }

    if (existing) {
      await this.#deleteArticle(url);
    }

    const chunks = await smartChunkDocument(content.text, {
      baseMetadata: {
        title: content.title,
        source: 'boell_stiftung',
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

    const subcategories = [...(content.topics || [])];
    if (content.region && !subcategories.includes(content.region)) {
      subcategories.push(content.region);
    }

    const points = chunks.map((chunk, index) => ({
      id: generatePointId('boell', url, index),
      vector: embeddings[index],
      payload: {
        article_id: `boell_${contentHash}`,
        source_url: url,
        content_hash: contentHash,
        chunk_index: index,
        chunk_text: chunkTexts[index],
        ...structurePayload(chunk),
        ...embeddingPayload(),
        ...offsetPayload(chunk),
        quality_score: chunkQualityService.calculateQualityScore(chunkTexts[index]),
        content_type: content.contentType,
        primary_category: content.topic,
        subcategories: subcategories,
        title: content.title,
        description: content.description,
        authors: content.authors,
        published_at: content.publishedAt,
        source: 'boell_stiftung',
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
      sourceGroupId: 'boell-stiftung',
      sourceName: 'Heinrich-Böll-Stiftung',
      excerpt: toExcerpt(content.description || content.text),
      landesverband: null,
      collection: this.config.collectionName,
      eventType: existing ? 'updated' : 'stored',
      publishedAt: content.publishedAt,
    });

    return { stored: true, chunks: chunks.length, vectors: points.length, updated: !!existing };
  }

  /**
   * Discover article URLs from topic pages
   */
  async discoverFromTopicPages(): Promise<string[]> {
    const allUrls = new Set<string>();

    this.log(`Discovering URLs from ${this.topicSlugs.length} topic pages...`);

    for (const slug of this.topicSlugs) {
      const topicUrl = `${this.baseUrl}/de/themen/${slug}`;

      try {
        const html = (await this.#fetchPage(topicUrl))?.html;
        if (!html) continue;

        const $ = cheerio.load(html);
        const links = this.#extractArticleLinks($, topicUrl);

        links.forEach((link) => allUrls.add(link));
        this.log(`Topic "${slug}": found ${links.length} links`);

        await this.delay(this.crawlDelay);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`[BoellStiftung] Failed to crawl topic "${slug}": ${errorMessage}`);
      }
    }

    this.log(`Total unique URLs discovered: ${allUrls.size}`);
    return Array.from(allUrls);
  }

  /**
   * Full crawl of all topics
   */
  async fullCrawl(options: BoellCrawlOptions = {}): Promise<BoellCrawlResult> {
    const { forceUpdate = false, maxArticles = null } = options;
    const startTime = Date.now();

    this.log('\n═══════════════════════════════════════');
    this.log('Starting full crawl');
    this.log(`Force update: ${forceUpdate}`);
    if (maxArticles) this.log(`Max articles: ${maxArticles}`);
    this.log('═══════════════════════════════════════\n');

    const result: BoellCrawlResult = {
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
        excluded: { count: 0, examples: [] },
        fetch_error: { count: 0, examples: [] },
      },
    };

    try {
      const urls = await this.discoverFromTopicPages();
      result.totalUrls = urls.length;

      const urlsToProcess = (maxArticles ? urls.slice(0, maxArticles) : urls).filter((url) => {
        if (this.visitedUrls.has(url)) return false;
        this.visitedUrls.add(url);
        if (this.#isExcludedUrl(url)) {
          result.skipped++;
          result.skipReasons.excluded.count++;
          return false;
        }
        return true;
      });

      this.log(`Prefetching ${urlsToProcess.length} pages (concurrency: 3)...`);
      const fetched = await batchProcess(urlsToProcess, (url) => this.#fetchPage(url), {
        concurrency: 3,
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
          const content = this.#extractContent(html, url);

          if (!forceUpdate) {
            const existing = await this.#articleExists(url);
            if (existing) {
              if (existing.goneSince != null) await gone.clear(url);
              const contentHash = this.generateHash(content.text || '');
              if (existing.content_hash === contentHash) {
                await this.#backfillPublishedAt(url, existing, content);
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
          console.error(`[BoellStiftung] Error processing ${url}: ${errorMessage}`);
          result.errors++;
        }

        if (i % 50 === 0 && i > 0) {
          this.log(
            `Progress: ${result.stored} stored, ${result.updated} updated, ${result.skipped} skipped`
          );
        }
      }

      gone.settle(result, urlsToProcess.length);
      await gone.flush(urlsToProcess.length);
      Object.assign(result.skipReasons, gone.skipReasons);
      for (const failure of gone.failures) {
        console.error(`[BoellStiftung] ${failure}`);
        result.errors++;
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[BoellStiftung] Crawl failed:', errorMessage);
      throw error;
    }

    result.duration = Math.round((Date.now() - startTime) / 1000);

    this.log('\n═══════════════════════════════════════');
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
      if (sr.unchanged.count > 0) this.log(`  • Unchanged: ${sr.unchanged.count}`);
      if (sr.too_short.count > 0) this.log(`  • Too short: ${sr.too_short.count}`);
      if (sr.no_chunks.count > 0) this.log(`  • No chunks: ${sr.no_chunks.count}`);
      if (sr.excluded.count > 0) this.log(`  • Excluded URL: ${sr.excluded.count}`);
      if (sr.fetch_error.count > 0) this.log(`  • Fetch errors: ${sr.fetch_error.count}`);
    }

    this.log('═══════════════════════════════════════');

    return result;
  }

  /**
   * Incremental update (only new/changed content)
   */
  async incrementalUpdate(): Promise<BoellCrawlResult> {
    return this.fullCrawl({ forceUpdate: false });
  }

  /**
   * Search articles by semantic query
   */
  async searchArticles(
    query: string,
    options: BoellSearchOptions = {}
  ): Promise<{ results: BoellArticleResult[]; total: number }> {
    const { contentType = null, topic = null, limit = 10, threshold = 0.35 } = options;

    const queryVector = await mistralEmbeddingService.generateQueryEmbedding(query);

    const filter: { must: Array<Record<string, unknown>> } = { must: [] };
    if (contentType) {
      filter.must.push({ key: 'content_type', match: { value: contentType } });
    }
    if (topic) {
      filter.must.push({ key: 'primary_category', match: { value: topic } });
    }

    const searchResult = await this.qdrant
      .readClient(this.config.collectionName)
      .query(this.config.collectionName, {
        query: queryVector,
        ...(filter.must.length > 0 ? { filter } : {}),
        limit: limit * 3,
        score_threshold: threshold,
        with_payload: true,
      });

    const articlesMap = new Map<string, BoellArticleResult>();
    for (const hit of searchResult.points) {
      const payload = hit.payload as Record<string, unknown> | null;
      if (!payload) continue;
      const articleId = String(payload.article_id ?? '');
      if (!articlesMap.has(articleId)) {
        articlesMap.set(articleId, {
          id: articleId,
          score: hit.score,
          title: String(payload.title ?? ''),
          content_type: (payload.content_type as BoellContentType) ?? 'artikel',
          primary_category: (payload.primary_category as string) ?? null,
          subcategories: Array.isArray(payload.subcategories)
            ? (payload.subcategories as string[])
            : [],
          source_url: String(payload.source_url ?? ''),
          matchedChunk: String(payload.chunk_text ?? ''),
        });
      }

      if (articlesMap.size >= limit) break;
    }

    return {
      results: Array.from(articlesMap.values()),
      total: articlesMap.size,
    };
  }

  /**
   * Get collection statistics
   */
  async getStats(): Promise<BoellStats> {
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

  /**
   * Get all unique topics
   */
  async getTopics(): Promise<string[]> {
    try {
      const topics = new Set<string>();

      const points = await scrollDocuments(
        this.qdrant.readClient(this.config.collectionName),
        this.config.collectionName,
        {},
        {
          limit: 100,
          withPayload: true,
          withVector: false,
        }
      );

      for (const point of points) {
        const subcategories = point.payload.subcategories;
        if (Array.isArray(subcategories)) {
          subcategories.forEach((t: unknown) => {
            if (typeof t === 'string') {
              topics.add(t);
            }
          });
        }
      }

      return Array.from(topics).sort();
    } catch (_error) {
      return [];
    }
  }

  /**
   * Clear entire collection
   */
  async clearCollection(): Promise<void> {
    this.log('Clearing all documents...');
    try {
      const points = await scrollDocuments(
        this.qdrant.readClient(this.config.collectionName),
        this.config.collectionName,
        undefined,
        {
          limit: 100,
          withPayload: false,
          withVector: false,
        }
      );

      if (points.length > 0) {
        const pointIds = points.map((p) => p.id);
        await this.qdrant
          .writeClient(this.config.collectionName)
          .delete(this.config.collectionName, { points: pointIds });
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[BoellStiftung] Clear failed:', errorMessage);
    }
    this.log('Collection cleared');
  }
}

// Singleton instance for backward compatibility
export const boellStiftungScraperService = new BoellStiftungScraper();
export default boellStiftungScraperService;
