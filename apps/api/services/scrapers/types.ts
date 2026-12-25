/**
 * Shared TypeScript types for all scrapers
 * Common interfaces for scraping configuration, results, and data structures
 */

/**
 * Base scraper configuration
 */
export interface ScraperConfig {
  /** Collection name in Qdrant for storing vectors */
  collectionName: string;
  /** Base URL to scrape */
  baseUrl?: string | undefined;
  /** Maximum concurrent requests */
  maxConcurrent?: number | undefined;
  /** Delay between requests in milliseconds */
  delayMs?: number | undefined;
  /** Enable verbose logging */
  verbose?: boolean | undefined;
  /** Additional custom configuration */
  [key: string]: unknown;
}

/**
 * Scraping result statistics
 */
export interface ScraperResult {
  /** Number of documents processed */
  documentsProcessed: number;
  /** Number of chunks created from documents */
  chunksCreated: number;
  /** Number of vectors stored in Qdrant */
  vectorsStored: number;
  /** Errors encountered during scraping */
  errors: string[];
  /** Processing time in milliseconds */
  duration: number;
  /** Optional additional statistics */
  [key: string]: unknown;
}

/**
 * HTML extraction options
 */
export interface HtmlExtractionOptions {
  /** CSS selectors for content extraction */
  contentSelectors?: string[] | undefined;
  /** CSS selectors for elements to remove */
  removeSelectors?: string[] | undefined;
  /** Convert HTML to markdown */
  toMarkdown?: boolean | undefined;
  /** Remove scripts and styles */
  removeScriptsStyles?: boolean | undefined;
  /** Preserve specific attributes */
  preserveAttributes?: string[] | undefined;
}

/**
 * MediaWiki API response structure
 */
export interface MediaWikiPage {
  /** Page ID */
  pageid: number;
  /** Page title */
  title: string;
  /** Page content */
  revisions?: Array<{ slots?: { main?: { '*'?: string } }; timestamp?: string; '*'?: string }>;
  /** Categories */
  categories?: Array<{ title: string }>;
  /** Page URL */
  fullurl?: string | undefined;
}

/**
 * Content extraction result
 */
export interface ExtractionResult {
  /** Extracted text content */
  content: string;
  /** Extracted title */
  title?: string | undefined;
  /** Extracted metadata */
  metadata?: Record<string, unknown> | undefined;
  /** Success status */
  success: boolean;
  /** Error message if failed */
  error?: string | undefined;
}
