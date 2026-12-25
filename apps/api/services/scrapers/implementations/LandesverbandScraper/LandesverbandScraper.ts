/**
 * Landesverband Scraper - Main Orchestrator
 * Scrapes German Green Party state associations (Landesverbände) and parliamentary groups
 * Delegates to specialized modules for focused responsibilities
 */

import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';

import { env } from '../../../../config/env.js';
import {
  DEFAULT_MAX_AGE_YEARS,
  getSourceById,
  getSourcesByType,
  getSourcesByLandesverband,
  LANDESVERBAENDE_CONFIG,
  type SourceType,
  type ContentPath,
  type LandesverbandSource,
} from '../../../../config/landesverbaendeConfig.js';
import { getDisabledLandesverbandShortNames } from '../../../../config/notebookCollectionMap.js';
import {
  getQdrantInstance,
  type QdrantService,
} from '../../../../database/services/QdrantService/index.js';
import {
  scrollDocuments,
  batchDelete,
  setPayload,
} from '../../../../database/services/QdrantService/operations/batchOperations.js';
import { BRAND } from '../../../../utils/domainUtils.js';
import { parallelLimit } from '../../../../utils/parallelLimit.js';
import { sendLvSyncNotificationEmail } from '../../../email/emailService.js';
import { mistralEmbeddingService } from '../../../mistral/index.js';
import { ocrService } from '../../../OcrService/index.js';
import { BaseScraper, HttpStatusError, isGoneStatus } from '../../base/BaseScraper.js';
import {
  recordExtraction,
  recordExtractionSkip,
  recordRedundantExtraction,
} from '../../extractionRecorder.js';
import {
  CACHEABLE_REJECTION_REASON,
  loadRejectedUrls,
  rememberRejection,
} from '../../rejectedUrlGate.js';
import {
  conditionalHeaders,
  fingerprintResponse,
  isSameFile,
} from '../../utils/binaryFingerprint.js';
import { scrubThirdPartyContacts } from '../../utils/contactScrub.js';
import {
  allowGoneDeletes,
  classifyFetch,
  goneVerdict,
  type FetchOutcome,
} from '../../utils/goneState.js';
import { getPushActiveSourceIds } from '../../../pushIngestion/pushHeartbeat.js';
import { collectWolkeShareFiles, extractWolkeFileText } from '../../utils/wolkeShareHandler.js';
import {
  buildLegacyWolkeFileUrl,
  redactShareTokens,
  resolveWolkeShareLink,
} from '../../utils/wolkeShareSecrets.js';

import { staleDocumentsFilter } from './archiveFilter.js';
import { ContentExtractor } from './extractors/ContentExtractor.js';
import { DateExtractor } from './extractors/DateExtractor.js';
import { isGenericLinkText, LinkExtractor } from './extractors/LinkExtractor.js';
import { findUnknownWpCategories, WpApiExtractor } from './extractors/WpApiExtractor.js';
import { SearchOperations } from './operations/SearchOperations.js';
import { fetchPdfDocument } from './pdfResponse.js';
import { DocumentProcessor } from './processors/DocumentProcessor.js';
import { isFreshlyIndexed } from './recheckSchedule.js';
import {
  addDeadLinkSamples,
  addErrorSamples,
  foldDeadLinksIfNothingWorked,
  mergeQualityFlags,
  mergeSkipReasons,
} from './resultSamples.js';
import { decideWolkeUrlMigration } from './wolkeUrlMigration.js';

import type { ScraperResult } from '../../types.js';
import type {
  SourceResult,
  LandesverbandScrapeOptions,
  LandesverbandFullResult,
  ContentPathResult,
  LandesverbandSearchOptions,
  ProcessResult,
} from './types.js';

/**
 * Cold archive collection for documents past their source's maxAgeYears. Stale
 * points are moved here (see #archiveStaleDocuments) instead of being deleted,
 * so notebooks/agents — which only ever query landesverbaende_documents — never
 * surface them, while historical/research functions can opt in explicitly.
 * Created at boot from COLLECTION_SCHEMAS in qdrantCollectionsSchema.ts.
 */
const LANDESVERBAENDE_ARCHIVE_COLLECTION = 'landesverbaende_archive';

/**
 * Per-content-path article processing concurrency. The article loop is purely
 * I/O-bound per item (Qdrant skip-check → HTTP fetch → embed → store), so a
 * worker pool collapses the wall-clock of multi-thousand-link archives that
 * previously ran serially and pushed big LVs (HE) past the 50-minute sync
 * timeout. Kept modest so that, combined with up to LV_CONCURRENCY sources in
 * flight (and HE serving two of them off one host), request pressure on any
 * single site stays polite — replacing the old per-item crawlDelay, which a
 * worker pool makes meaningless.
 */
const ARTICLE_CONCURRENCY = 6;
/** Per-source samples in the run history: enough to read the cause, small over 60 days of rows. */
const SOURCE_STAT_SAMPLES = 5;

/**
 * Main scraper class - orchestrates all modules
 * Reduced from 1,139 lines to ~400 lines through modularization
 */
export class LandesverbandScraper extends BaseScraper {
  private qdrant!: QdrantService; // assigned in init()
  private searchOps!: SearchOperations;
  private documentProcessor!: DocumentProcessor;
  private linkExtractor!: LinkExtractor;
  private wpApiExtractor!: WpApiExtractor;

  private crawlDelay: number;
  private batchSize: number;
  private timeout: number;
  private maxRetries: number;
  private userAgent: string;

  constructor() {
    super({
      collectionName: 'landesverbaende_documents',
      verbose: true,
    });

    this.crawlDelay = 300;
    this.batchSize = 10;
    this.timeout = 60000;
    this.maxRetries = 3;
    this.userAgent = BRAND?.botUserAgent || 'Gruenerator-Bot/1.0';
  }

  /**
   * Initialize services & compose dependencies
   * Dependency injection pattern for testability
   */
  async init(): Promise<void> {
    const qdrant = getQdrantInstance();
    await qdrant.init();
    await mistralEmbeddingService.init();

    // Store Qdrant client
    this.qdrant = qdrant;

    // Compose operations
    this.searchOps = new SearchOperations(qdrant, this.config.collectionName);
    this.documentProcessor = new DocumentProcessor(
      this.qdrant,
      this.config.collectionName,
      this.generateHash.bind(this),
      this.#generatePointId.bind(this),
      { batchSize: this.batchSize }
    );
    this.linkExtractor = new LinkExtractor(
      this.#fetchUrl.bind(this),
      this.#normalizeUrl.bind(this),
      this.#shouldExcludeUrl.bind(this),
      this.delay.bind(this)
    );
    this.wpApiExtractor = new WpApiExtractor(this.#fetchUrl.bind(this), this.delay.bind(this));

    this.log('Service initialized');
  }

  /**
   * Main scraping method (implements abstract method from BaseScraper)
   */
  async scrape(): Promise<ScraperResult> {
    const result = await this.scrapeAllSources({});
    return {
      documentsProcessed: result.stored + result.updated,
      chunksCreated: result.totalVectors,
      vectorsStored: result.totalVectors,
      errors: [],
      duration: result.duration * 1000,
    };
  }

  /**
   * Scrape a content path (articles or PDFs)
   * Delegates to specialized processors based on content type
   */
  async #scrapeContentPath(
    source: LandesverbandSource,
    contentPath: ContentPath,
    options: LandesverbandScrapeOptions = {}
  ): Promise<ContentPathResult> {
    const { forceUpdate = false, maxDocuments = null, dryRun = false, recent = false } = options;
    // Incremental hourly window (see --recent): WP REST discovery gets a
    // modified_after filter; HTML listings are capped to their first pages. The
    // nightly run leaves `recent` off for a full walk. A 2-day lookback is
    // stateless and gap-proof across the overnight pause, and re-seeing an
    // already-indexed item is a cheap freshness-gated Qdrant skip.
    const RECENT_LOOKBACK_MS = 2 * 24 * 60 * 60 * 1000;
    const RECENT_MAX_PAGES = 2;
    const modifiedAfter = recent ? new Date(Date.now() - RECENT_LOOKBACK_MS) : null;
    const targetCollection = source.qdrantCollection || this.config.collectionName;
    const result: ContentPathResult = {
      contentType: contentPath.type,
      stored: 0,
      updated: 0,
      skipped: 0,
      errors: 0,
      errorMessages: [],
      deadLinks: 0,
      deadLinkMessages: [],
      totalVectors: 0,
      skipReasons: {},
      qualityFlags: {},
      newArticles: [],
    };

    this.log(`\nScraping ${source.name} - ${contentPath.type} from ${contentPath.path}`);

    // Incremental hourly runs skip heavy PDF/OCR/Wolke paths (recentSkip) — those
    // only run in the nightly full crawl, so PDFs aren't re-fetched every hour.
    if (recent && contentPath.recentSkip) {
      this.log(`Incremental run: skipping ${contentPath.type} (${contentPath.path}) — recentSkip`);
      return result;
    }

    if (contentPath.isPdfArchive) {
      // PDF archive processing with cost optimization
      const pdfLinks = await this.linkExtractor.extractPdfLinks(source, contentPath);
      this.log(`Found ${pdfLinks.length} PDF links`);

      const ageLimit = source.maxAgeYears ?? DEFAULT_MAX_AGE_YEARS;
      const ageExempt = contentPath.ageExempt === true;

      // Extract dates BEFORE expensive OCR (cost optimization)
      const pdfLinksWithDates = pdfLinks.map((pdf) => {
        const dateInfo = DateExtractor.extractDateFromPdfInfo(
          pdf.url,
          pdf.title,
          pdf.context,
          ageLimit
        );
        return {
          ...pdf,
          dateInfo: ageExempt && dateInfo.isTooOld ? { ...dateInfo, isTooOld: false } : dateInfo,
        };
      });

      // No rejectedUrlGate here (unlike the HTML branch): DocumentProcessor's
      // own too_old check (STEP 2) can never fire for a PDF that reaches it —
      // it re-evaluates the exact same dateInfo.dateString against the exact
      // same ageLimit computed above, and an undated PDF passes publishedAt:
      // null, which skips that check entirely. A pre-filtered too_old PDF is
      // also rejected here, before any download, so there is nothing to save
      // by remembering it. See #3576 review round 2.
      const recentPdfs = pdfLinksWithDates.filter((pdf) => pdf.dateInfo.isTooOld === false);
      const oldPdfs = pdfLinksWithDates.filter((pdf) => pdf.dateInfo.isTooOld === true);
      const undatedPdfs = pdfLinksWithDates.filter((pdf) => pdf.dateInfo.isTooOld === null);

      if (oldPdfs.length > 0) {
        this.log(`Skipping ${oldPdfs.length} PDFs older than ${ageLimit} years`);
        result.skipped += oldPdfs.length;
        result.skipReasons['too_old'] = (result.skipReasons['too_old'] || 0) + oldPdfs.length;
      }

      if (undatedPdfs.length > 0) {
        if (contentPath.processUndatedPdfs) {
          this.log(`Found ${undatedPdfs.length} PDFs without detectable dates (will process)`);
        } else {
          this.log(`Skipping ${undatedPdfs.length} PDFs without detectable dates`);
          result.skipped += undatedPdfs.length;
          result.skipReasons['no_date'] = (result.skipReasons['no_date'] || 0) + undatedPdfs.length;
        }
      }

      const processable = contentPath.processUndatedPdfs
        ? [...recentPdfs, ...undatedPdfs]
        : recentPdfs;
      const toProcess = maxDocuments ? processable.slice(0, maxDocuments) : processable;

      // Dry run: check Qdrant for existing PDFs, report counts, skip processing
      if (dryRun) {
        let newCount = 0;
        let existingCount = 0;
        for (const pdf of toProcess) {
          const points = await scrollDocuments(
            this.qdrant.readClient(targetCollection),
            targetCollection,
            { must: [{ key: 'source_url', match: { value: pdf.url } }] },
            { limit: 1, withPayload: false, withVector: false }
          );
          if (points.length > 0) {
            existingCount++;
          } else {
            newCount++;
          }
        }
        result.stored = newCount;
        result.skipped += existingCount;
        this.log(`[DRY RUN] ${newCount} new PDFs, ${existingCount} already stored`);
        return result;
      }

      this.log(`Processing ${toProcess.length} recent PDFs`);

      for (let i = 0; i < toProcess.length; i++) {
        const pdf = toProcess[i];
        try {
          const stored = forceUpdate ? null : await this.#storedPayload(pdf.url, targetCollection);
          // Backfill for points stored before the path was exempt: the gates
          // below skip an unchanged PDF before it reaches the store, so the
          // marker would otherwise never land and the archive pass would still
          // age it out (#3606).
          if (ageExempt && stored && stored.age_exempt !== true) {
            await setPayload(
              this.qdrant.writeClient(targetCollection),
              targetCollection,
              { age_exempt: true },
              { must: [{ key: 'source_url', match: { value: pdf.url } }] }
            );
          }
          if (isFreshlyIndexed(pdf.url, stored, Date.now())) {
            result.skipped++;
            recordExtractionSkip('freshly_indexed');
            continue;
          }

          // Layer 2: bedingter GET. Bestätigt der Server den gespeicherten ETag
          // bzw. Last-Modified mit 304, entfällt schon der Download.
          const fetched = await fetchPdfDocument(
            pdf.url,
            conditionalHeaders(stored),
            this.#fetchUrl.bind(this)
          );

          if (fetched.kind === 'not_modified') {
            result.skipped++;
            result.skipReasons['unchanged'] = (result.skipReasons['unchanged'] || 0) + 1;
            recordExtractionSkip('not_modified');
            continue;
          }

          if (fetched.kind === 'not_pdf') {
            result.skipped++;
            result.skipReasons['not_pdf'] = (result.skipReasons['not_pdf'] || 0) + 1;
            continue;
          }

          const { bytes: pdfBuffer, response } = fetched;
          const title =
            isGenericLinkText(pdf.title) && fetched.landingTitle ? fetched.landingTitle : pdf.title;

          // Layer 3: Byte-Fingerprint. Server ohne brauchbare Validatoren liefern
          // die Datei erneut aus; identische Bytes heißen aber, dass Extraktion
          // (bei gescannten PDFs ein seitenweise abgerechneter OCR-Lauf) und
          // Einbettung nichts Neues ergeben könnten.
          const fingerprint = fingerprintResponse(pdfBuffer, response);
          if (isSameFile(stored, fingerprint)) {
            result.skipped++;
            result.skipReasons['unchanged'] = (result.skipReasons['unchanged'] || 0) + 1;
            recordExtractionSkip('same_bytes');
            continue;
          }

          const rawFilename =
            new URL(pdf.url).pathname.replace(/\/$/, '').split('/').pop() || 'document';
          const filename = rawFilename.endsWith('.pdf') ? rawFilename : `${rawFilename}.pdf`;

          // Write PDF to temp file for OcrService
          const tempPath = path.join(os.tmpdir(), `landesverband_${Date.now()}_${filename}`);
          let text = '';

          try {
            await fs.writeFile(tempPath, pdfBuffer);
            this.log(`Processing PDF with OcrService: ${filename}`);

            // Scans über GreenPTs Docling statt Mistral OCR — wie die Parlamente (`parliament/pdfText.ts`).
            // Mit Seitenmarken (#6088): die Chunks bekommen `page_number`, Zitate ihr „S. N"
            // und der PDF-Viewer springt direkt auf die Seite. Unveränderte PDFs halten die
            // Byte-Gatter oben vor der Extraktion an, die Marken erreichen also nur neue und
            // geänderte Dateien; der Bestand bleibt ohne Seiten, bis sich eine Datei ändert.
            const result = await ocrService.extractTextFromDocument(tempPath, 'docling', {
              pageMarkers: true,
            });
            text = result.text || '';
            recordExtraction({
              method: result.extractionMethod || result.method,
              pages: result.pageCount,
              tablePages: result.tablePages,
            });

            this.log(
              `OcrService extracted ${text.length} chars from ${filename} (${result.extractionMethod || 'unknown'})`
            );
          } finally {
            // Clean up temp file
            try {
              await fs.unlink(tempPath);
            } catch (_e) {
              // Ignore cleanup errors
            }
          }

          const storeResult = await this.documentProcessor.processAndStoreDocument(
            source,
            contentPath.type,
            pdf.url,
            {
              title,
              text,
              publishedAt: pdf.dateInfo.dateString,
              categories: [],
              bodyFallback: false,
            },
            {
              isFile: true, // PDF archive
              collectionOverride: targetCollection,
              maxAgeYears: source.maxAgeYears,
              // date_precision: 'year' heißt, das -06-15 ist geraten (#3575)
              extraPayload: {
                ...fingerprint,
                date_precision: pdf.dateInfo.precision,
                ...(ageExempt ? { age_exempt: true } : {}),
              },
              ignoreMaxAge: ageExempt,
            }
          );

          if (storeResult.stored) {
            if (storeResult.updated) result.updated++;
            else {
              result.stored++;
              result.newArticles.push({ title, url: pdf.url, type: contentPath.type });
            }
            result.totalVectors += storeResult.vectors || 0;
            mergeQualityFlags(result, storeResult.qualityFlags ?? {});
            this.log(
              `✓ PDF [${i + 1}/${toProcess.length}] ${title} (${pdf.dateInfo.dateString || 'no date'})`
            );
          } else {
            result.skipped++;
            result.skipReasons[storeResult.reason || 'unknown'] =
              (result.skipReasons[storeResult.reason || 'unknown'] || 0) + 1;
            // Ausgelesen und danach doch unverändert — kein Gatter hat gegriffen.
            if (storeResult.reason === 'unchanged') recordRedundantExtraction();
          }

          await this.delay(this.crawlDelay);
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';
          console.error(
            `[Landesverband] ✗ PDF error in ${source.id} (${pdf.url}): ${errorMessage}`
          );
          result.errors++;
          addErrorSamples(result, `PDF ${pdf.url}: ${errorMessage}`);
        }
      }
    } else if (contentPath.wolkeShare) {
      // Public Nextcloud "Wolke" share as a content source. etag dedup skips
      // download+OCR for unchanged files (so this stays cheap on re-runs).
      const { shareKey, recursive = true, excludeNames } = contentPath.wolkeShare;
      const shareLink = resolveWolkeShareLink(shareKey);
      if (!shareLink) {
        console.warn(
          `[Landesverband] Wolke share "${shareKey}" (${source.id}) is missing from ` +
            `<INTERN_CONTENT_DIR>/wolke-shares.json — skipping`
        );
        result.skipReasons.wolke_share_missing = (result.skipReasons.wolke_share_missing ?? 0) + 1;
        return result;
      }
      let collected: Awaited<ReturnType<typeof collectWolkeShareFiles>>;
      try {
        collected = await collectWolkeShareFiles(
          shareLink,
          shareKey,
          recursive,
          this.log.bind(this),
          excludeNames
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        console.error(
          `[Landesverband] Wolke share list failed for ${source.id} (${shareKey}): ${msg}`
        );
        result.errors++;
        addErrorSamples(result, `Wolke-Share ${shareKey}: ${msg}`);
        return result;
      }

      const { client, files, excludedByName } = collected;
      if (excludedByName > 0) {
        result.skipped += excludedByName;
        result.skipReasons.wolke_excluded_name =
          (result.skipReasons.wolke_excluded_name ?? 0) + excludedByName;
      }
      const toProcess = maxDocuments ? files.slice(0, maxDocuments) : files;

      // Dry run: report new vs already-stored, don't download/OCR/store.
      // A file stored only under its legacy url counts as stored — the real
      // run would migrate it, not read it again.
      if (dryRun) {
        let newCount = 0;
        let existingCount = 0;
        let wouldMigrate = 0;
        for (const file of toProcess) {
          const stored = await this.#wolkeStored(
            targetCollection,
            file.url,
            buildLegacyWolkeFileUrl(shareLink, file.rel)
          );
          if (decideWolkeUrlMigration(stored) === 'migrate') wouldMigrate++;
          if (stored.newExists || stored.legacyExists) existingCount++;
          else newCount++;
        }
        result.stored = newCount;
        result.skipped += existingCount;
        this.log(
          `[DRY RUN] ${newCount} new Wolke files, ${existingCount} already stored` +
            (wouldMigrate > 0 ? ` (${wouldMigrate} under the legacy url, would migrate)` : '')
        );
        return result;
      }

      this.log(`Processing ${toProcess.length} Wolke file(s)`);

      for (let i = 0; i < toProcess.length; i++) {
        const file = toProcess[i];
        try {
          // Before the etag gate: a file still stored under its legacy
          // (token-bearing) url is moved to the wolke:// url, so the gate
          // below finds it and skips the download+OCR.
          const legacyUrl = buildLegacyWolkeFileUrl(shareLink, file.rel);
          const urlAction = decideWolkeUrlMigration(
            await this.#wolkeStored(targetCollection, file.url, legacyUrl)
          );
          if (urlAction === 'migrate') {
            await this.qdrant.writeClient(targetCollection).setPayload(targetCollection, {
              payload: { source_url: file.url },
              filter: { must: [{ key: 'source_url', match: { value: legacyUrl } }] },
              wait: true,
            });
            result.qualityFlags.wolke_url_migrated =
              (result.qualityFlags.wolke_url_migrated ?? 0) + 1;
          } else if (urlAction === 'duplicate') {
            result.qualityFlags.wolke_url_duplicate =
              (result.qualityFlags.wolke_url_duplicate ?? 0) + 1;
          }

          // Layer-1 dedup: skip the download+OCR when the stored etag matches.
          // Only applies to files that stored successfully (the etag is persisted
          // on the point). Files that failed to store (OCR error, or <100-char
          // text) carry no stored etag, so they are retried each full run — which
          // is intended for transient OCR errors (e.g. a .docx that succeeds once
          // Docling is reachable) and bounded to the nightly crawl via recentSkip.
          // Files with a null WebDAV etag (rare on Nextcloud) also fall through.
          if (!forceUpdate && file.etag) {
            const existing = await scrollDocuments(
              this.qdrant.readClient(targetCollection),
              targetCollection,
              { must: [{ key: 'source_url', match: { value: file.url } }] },
              { limit: 1, withPayload: true, withVector: false }
            );
            if (existing.length > 0 && existing[0].payload?.wolke_etag === file.etag) {
              result.skipped++;
              result.skipReasons['unchanged'] = (result.skipReasons['unchanged'] || 0) + 1;
              recordExtractionSkip('not_modified');
              continue;
            }
          }

          const extraction = await extractWolkeFileText(client, file);
          recordExtraction({ method: extraction.method, pages: extraction.pages });
          // Wolke files carry third-party contact data (e.g. Wahlprüfsteine
          // respondents' private e-mails/phones) that HTML pages never do —
          // scrub before storing, not the public web-page path.
          const { text, redactions } = scrubThirdPartyContacts(extraction.text);
          const title = file.name.replace(/\.[^.]+$/, '');
          // Der WebDAV-mtime ist kein Veröffentlichungsdatum, aber der
          // Dateiname trägt oft ein echtes Datum (LPT 08.11.2025 samt
          // Anhang.pdf, 2026-03-22-…). Nur Tages-Genauigkeit zählt (siehe
          // DateExtractor.extractWolkeFileNameDate) — alles andere bleibt null
          // statt geraten (#3564).
          const dateInfo = DateExtractor.extractWolkeFileNameDate(file.name);
          const storeResult = await this.documentProcessor.processAndStoreDocument(
            source,
            contentPath.type,
            file.url,
            { title, text, publishedAt: dateInfo.dateString, categories: [], bodyFallback: false },
            {
              isFile: true, // Wolke share
              collectionOverride: targetCollection,
              maxAgeYears: source.maxAgeYears,
              extraPayload: {
                ...(file.etag ? { wolke_etag: file.etag } : {}),
                date_precision: dateInfo.precision,
                // Marks the point for staleDocumentsFilter (#archiveStaleDocuments):
                // ignoreMaxAge below only protects ingestion, the archive pass runs
                // later and re-derives staleness from published_at on its own, so
                // without this marker a dated Wolke point would survive ingestion
                // and then get archived on the very same scrapeSource run (#3564).
                // Set unconditionally — not every Wolke file has an etag to key
                // wolke_etag off, but every Wolke point must carry this.
                age_exempt: true,
              },
              // Wolke shares are curated folders, shared on purpose — the file's
              // own date must never age it out, same as `publishedAt: null` did
              // before dating existed (#3564).
              ignoreMaxAge: true,
            }
          );

          if (storeResult.stored) {
            if (storeResult.updated) result.updated++;
            else {
              result.stored++;
              result.newArticles.push({ title, url: file.url, type: contentPath.type });
            }
            result.totalVectors += storeResult.vectors || 0;
            mergeQualityFlags(result, storeResult.qualityFlags ?? {});
            if (redactions > 0) {
              result.qualityFlags.pii_redacted = (result.qualityFlags.pii_redacted ?? 0) + 1;
            }
            this.log(`✓ Wolke [${i + 1}/${toProcess.length}] ${title}`);
          } else {
            result.skipped++;
            result.skipReasons[storeResult.reason || 'unknown'] =
              (result.skipReasons[storeResult.reason || 'unknown'] || 0) + 1;
            if (storeResult.reason === 'unchanged') recordRedundantExtraction();
          }

          await this.delay(this.crawlDelay);
        } catch (error) {
          const msg = error instanceof Error ? error.message : 'Unknown error';
          console.error(
            `[Landesverband] ✗ Wolke error in ${source.id} (${redactShareTokens(file.url)}): ${msg}`
          );
          result.errors++;
          addErrorSamples(result, `Wolke ${file.url}: ${msg}`);
        }
      }
    } else {
      // HTML article processing - use static URLs, sitemap, or pagination
      let articleLinks: string[];

      if (contentPath.staticUrls && contentPath.staticUrls.length > 0) {
        this.log(`Using ${contentPath.staticUrls.length} static URLs for ${contentPath.type}`);
        // { url, title } entries exist for isPdfArchive titles; the HTML branch
        // derives its own title from the fetched page, so only the url matters here.
        articleLinks = contentPath.staticUrls.map((entry) =>
          typeof entry === 'string' ? entry : entry.url
        );
      } else if (contentPath.wpApi) {
        this.log(
          `Using WordPress REST API discovery (category ${contentPath.wpApi.categoryId}) for ${contentPath.type}`
        );
        articleLinks = await this.wpApiExtractor.extractArticleLinks(
          source,
          contentPath,
          this.log.bind(this),
          modifiedAfter
        );
        if (!modifiedAfter) {
          const unknown = await findUnknownWpCategories(
            source.baseUrl,
            contentPath.wpApi,
            this.#fetchUrl.bind(this)
          );
          result.errors += unknown.length;
          addErrorSamples(result, ...unknown);
        }
      } else if (contentPath.sitemapUrls && contentPath.sitemapUrls.length > 0) {
        this.log(`Using sitemap extraction for ${contentPath.type}`);
        articleLinks = await this.linkExtractor.extractLinksFromSitemaps(
          contentPath.sitemapUrls,
          contentPath.sitemapFilter,
          this.log.bind(this)
        );
      } else {
        // Incremental: cap HTML-listing discovery to the first pages (newest items
        // sit on page 1 of a reverse-chronological listing). The full walk runs nightly.
        const discoveryPath =
          recent && (contentPath.maxPages ?? RECENT_MAX_PAGES) > RECENT_MAX_PAGES
            ? { ...contentPath, maxPages: RECENT_MAX_PAGES }
            : contentPath;
        if (recent) {
          this.log(
            `Incremental: first ${discoveryPath.maxPages ?? RECENT_MAX_PAGES} listing page(s) only`
          );
        }
        articleLinks = await this.linkExtractor.extractArticleLinks(
          source,
          discoveryPath,
          this.log.bind(this)
        );
      }

      // Filter: only keep links whose path starts with the content path being scraped.
      // Prevents cross-contamination (e.g., /beschluesse/ links picked up from /nachrichten sidebar).
      //
      // Bypass for sitemap-discovered URLs and any path that explicitly opts out:
      // sitemap URLs are canonical and may not share the listing path's prefix
      // (e.g. TYPO3 emits /news/<slug> in the sitemap while the listing is /nachrichten),
      // and WordPress sites with root-permalinks publish at / regardless of the
      // /category/X listing path used for discovery.
      const skipOffPathFilter =
        contentPath.disableOffPathFilter === true ||
        (contentPath.sitemapUrls !== undefined && contentPath.sitemapUrls.length > 0) ||
        contentPath.wpApi !== undefined;

      if (!skipOffPathFilter && contentPath.path && contentPath.path !== '/') {
        const before = articleLinks.length;
        articleLinks = articleLinks.filter((url) => {
          try {
            const urlPath = new URL(url).pathname;
            const contentPathNorm = contentPath.path.replace(/\/$/, '');
            return urlPath.startsWith(contentPathNorm);
          } catch {
            return true; // Keep if URL parsing fails
          }
        });
        if (articleLinks.length < before) {
          this.log(
            `Filtered ${before - articleLinks.length} off-path links (kept ${articleLinks.length})`
          );
        }
      }

      this.log(`Found ${articleLinks.length} article links`);

      const toProcess = maxDocuments ? articleLinks.slice(0, maxDocuments) : articleLinks;

      // Dry run: check Qdrant for existing articles, report counts, skip processing
      if (dryRun) {
        let newCount = 0;
        let existingCount = 0;
        for (const url of toProcess) {
          const points = await scrollDocuments(
            this.qdrant.readClient(targetCollection),
            targetCollection,
            { must: [{ key: 'source_url', match: { value: url } }] },
            { limit: 1, withPayload: false, withVector: false }
          );
          if (points.length > 0) {
            existingCount++;
          } else {
            newCount++;
          }
        }
        result.stored = newCount;
        result.skipped = existingCount;
        this.log(`[DRY RUN] ${newCount} new articles, ${existingCount} already stored`);
        return result;
      }

      // Third gate, and the only one that sits in front of the fetch for a URL
      // that was never stored. The two gates below key on an existing Qdrant
      // point, which a rejected document never writes — so without this the
      // same pages are downloaded and extracted on every walk (#3200). Loaded
      // once per content path rather than per URL; `forceUpdate` bypasses it
      // like every other gate.
      const rejectedUrls = forceUpdate
        ? new Map<string, string>()
        : await loadRejectedUrls(source.id);

      // Process discovered articles with bounded concurrency (see ARTICLE_CONCURRENCY).
      // Counters mutate from each task — safe under Node's single thread, where the
      // synchronous increments between awaits never interleave. `processed` is the
      // dispatch counter used only for progress logging.
      let processed = 0;
      // Gone detection (goneState.ts) covers HTML article pages only; the PDF and
      // Wolke branches above keep their own fetch paths and never delete.
      const listingPaths = source.contentPaths.map((cp) => cp.path);
      const goneDeletes: string[] = [];
      let fetched = 0;
      // A redirect pair (old URL moved, new URL live) resolves to one storeUrl.
      // Claimed synchronously (no await between has/add), so under
      // ARTICLE_CONCURRENCY only the first task stores and embeds it.
      const claimedStoreUrls = new Set<string>();
      const tasks = toProcess.map((url) => async (): Promise<void> => {
        const n = ++processed;
        let stored: Record<string, unknown> | null = null;
        try {
          // Read even under forceUpdate: the gone verdict below needs the stored mark.
          stored = await this.#storedPayload(url, targetCollection);
          if (!forceUpdate && isFreshlyIndexed(url, stored, Date.now())) {
            result.skipped++;
            return;
          }

          // Re-decided against the source's *current* age limit rather than
          // trusted as a blocklist, so widening maxAgeYears brings these URLs
          // back on the next run. Counted under its own reason: `too_old` is a
          // page we paid to fetch, `too_old_gated` is the saving, and folding
          // them together would hide whether this gate works at all.
          // The default matters: `maxAgeYears` is optional, and the processor
          // rejects against DEFAULT_MAX_AGE_YEARS when it is unset. Requiring a
          // configured value here would write rows for those sources and never
          // read them back — the gate inert exactly where nothing reveals it,
          // since `too_old_gated` would simply never increment.
          const rejectedPublishedAt = rejectedUrls.get(url);
          if (
            rejectedPublishedAt &&
            DateExtractor.isDateTooOld(
              new Date(rejectedPublishedAt),
              source.maxAgeYears ?? DEFAULT_MAX_AGE_YEARS
            )
          ) {
            result.skipped++;
            result.skipReasons['too_old_gated'] = (result.skipReasons['too_old_gated'] || 0) + 1;
            return;
          }

          let finalUrl = null as string | null;
          fetched++;
          const content = await ContentExtractor.extractPageContent(url, source, async (u) => {
            const response = await this.#fetchUrl(u);
            finalUrl = response.url || null;
            return response;
          });
          const outcome = classifyFetch({
            requestedUrl: url,
            status: 200,
            finalUrl,
            listingPaths,
          });
          await this.#applyGoneVerdict(
            source.id,
            url,
            stored,
            outcome,
            targetCollection,
            result,
            goneDeletes
          );
          if (outcome === 'gone') {
            result.skipped++;
            result.skipReasons['gone_redirect'] = (result.skipReasons['gone_redirect'] || 0) + 1;
            return;
          }
          // A renamed slug redirects: store under the final URL so the old and
          // the new URL do not both end up in the index as near-identical twins.
          const storeUrl =
            outcome === 'moved' && finalUrl
              ? (this.#normalizeUrl(finalUrl, source.baseUrl) ?? url)
              : url;
          if (claimedStoreUrls.has(storeUrl)) {
            result.skipped++;
            result.skipReasons['duplicate_canonical'] =
              (result.skipReasons['duplicate_canonical'] || 0) + 1;
            return;
          }
          claimedStoreUrls.add(storeUrl);
          // Release the claim when nothing was stored, so a later task of the
          // pair may still try. A task already skipped stays skipped; the next
          // run re-fetches the unstored URL anyway, since it is not fresh.
          let storeResult: ProcessResult;
          try {
            storeResult = await this.documentProcessor.processAndStoreDocument(
              source,
              contentPath.type,
              storeUrl,
              content,
              {
                isFile: false, // HTML article
                collectionOverride: targetCollection,
                maxAgeYears: source.maxAgeYears,
              }
            );
          } catch (error) {
            claimedStoreUrls.delete(storeUrl);
            throw error;
          }
          if (!storeResult.stored) claimedStoreUrls.delete(storeUrl);

          if (storeResult.stored) {
            if (storeResult.updated) result.updated++;
            else {
              result.stored++;
              result.newArticles.push({
                title: content.title || storeUrl,
                url: storeUrl,
                type: contentPath.type,
              });
            }
            result.totalVectors += storeResult.vectors || 0;
            mergeQualityFlags(result, storeResult.qualityFlags ?? {});
            this.log(`✓ [${n}/${toProcess.length}] ${content.title?.substring(0, 60) || storeUrl}`);
          } else {
            result.skipped++;
            result.skipReasons[storeResult.reason || 'unknown'] =
              (result.skipReasons[storeResult.reason || 'unknown'] || 0) + 1;
            // Remember only a rejection that cannot reverse on its own, and only
            // with the date that justified it — a stub page that is `too_short`
            // today may be filled in next week, so caching that would make the
            // update invisible. See rejectedUrlGate.
            if (storeResult.reason === CACHEABLE_REJECTION_REASON && content.publishedAt) {
              await rememberRejection({
                url,
                sourceId: source.id,
                reason: storeResult.reason,
                publishedAt: content.publishedAt,
              });
            }
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';
          // Only a clean HTTP status reaches classifyFetch; anything else
          // (timeouts, network, parser errors) is transient and never deletes.
          if (error instanceof HttpStatusError) {
            const outcome = classifyFetch({
              requestedUrl: url,
              status: error.status,
              finalUrl: null,
              listingPaths,
            });
            await this.#applyGoneVerdict(
              source.id,
              url,
              stored,
              outcome,
              targetCollection,
              result,
              goneDeletes
            );
          }
          // A link the listing still advertises but the host refuses to serve is
          // upstream's stale index, not a failure of this run. Counting it apart
          // keeps `errors` meaning "something broke"; foldDeadLinksIfNothingWorked
          // takes it back if the whole source came up empty. Deliberately only
          // here, on HTML articles: a Beschluss PDF that vanishes from its own
          // archive page is worth a red number, and no such case was measured.
          if (error instanceof HttpStatusError && isGoneStatus(error.status)) {
            console.warn(`[Landesverband] ⚠ Dead link in ${source.id}: ${url} (${errorMessage})`);
            result.deadLinks++;
            addDeadLinkSamples(result, `${url}: ${errorMessage}`);
            return;
          }
          console.error(`[Landesverband] ✗ Error in ${source.id} (${url}): ${errorMessage}`);
          result.errors++;
          addErrorSamples(result, `${url}: ${errorMessage}`);
        }
      });
      await parallelLimit(tasks, ARTICLE_CONCURRENCY);
      await this.#deleteGonePages(source.id, goneDeletes, fetched, targetCollection, result);
    }

    return result;
  }

  /**
   * Scrape a single source
   */
  async scrapeSource(
    sourceId: string,
    options: LandesverbandScrapeOptions = {}
  ): Promise<SourceResult> {
    const source = getSourceById(sourceId);
    if (!source) {
      throw new Error(`Source not found: ${sourceId}`);
    }

    this.log('\n═══════════════════════════════════════');
    this.log(`Scraping: ${source.name}`);
    this.log(`Type: ${source.type}`);
    this.log(`CMS: ${source.cms}`);
    this.log(`Content paths: ${source.contentPaths.length}`);
    this.log('═══════════════════════════════════════\n');

    const result: SourceResult = {
      sourceId: source.id,
      sourceName: source.name,
      stored: 0,
      updated: 0,
      skipped: 0,
      errors: 0,
      errorMessages: [],
      deadLinks: 0,
      deadLinkMessages: [],
      totalVectors: 0,
      skipReasons: {},
      qualityFlags: {},
      contentTypes: {},
      newArticles: [],
    };

    for (const contentPath of source.contentPaths) {
      if (options.contentType && contentPath.type !== options.contentType) {
        continue;
      }

      const pathResult = await this.#scrapeContentPath(source, contentPath, options);
      result.stored += pathResult.stored;
      result.updated += pathResult.updated;
      result.skipped += pathResult.skipped;
      result.errors += pathResult.errors;
      addErrorSamples(result, ...pathResult.errorMessages);
      result.deadLinks += pathResult.deadLinks;
      addDeadLinkSamples(result, ...pathResult.deadLinkMessages);
      result.totalVectors += pathResult.totalVectors;
      mergeSkipReasons(result, pathResult.skipReasons);
      mergeQualityFlags(result, pathResult.qualityFlags);
      // Accumulate into the per-type bucket: a source can have several paths of the
      // same content type (e.g. multiple `beschluss` PDF archives + Wolke shares),
      // so overwriting would report only the last path's counts for that type.
      const existing = result.contentTypes[contentPath.type];
      if (existing) {
        existing.stored += pathResult.stored;
        existing.updated += pathResult.updated;
        existing.skipped += pathResult.skipped;
        existing.errors += pathResult.errors;
        addErrorSamples(existing, ...pathResult.errorMessages);
        existing.deadLinks += pathResult.deadLinks;
        addDeadLinkSamples(existing, ...pathResult.deadLinkMessages);
        existing.totalVectors += pathResult.totalVectors;
        existing.newArticles.push(...pathResult.newArticles);
        mergeSkipReasons(existing, pathResult.skipReasons);
        mergeQualityFlags(existing, pathResult.qualityFlags);
      } else {
        result.contentTypes[contentPath.type] = pathResult;
      }
      result.newArticles.push(...pathResult.newArticles);
    }

    foldDeadLinksIfNothingWorked(result, this.log.bind(this));

    // Enforce the age cap on already-stored documents, not just at ingestion.
    // Skipped on dry runs so a preview never mutates the index.
    if (!options.dryRun) {
      const liveCollection = source.qdrantCollection || this.config.collectionName;
      const archived = await this.#archiveStaleDocuments(source, liveCollection);
      if (archived > 0) {
        this.log(
          `Archived ${archived} stored point(s) older than ${source.maxAgeYears}y for ${source.name}`
        );
      }
    }

    return result;
  }

  /**
   * Scrape all sources or filtered subset
   */
  async scrapeAllSources(
    options: LandesverbandScrapeOptions = {}
  ): Promise<LandesverbandFullResult> {
    const startTime = Date.now();
    const { sourceType = null, landesverband = null, contentType = null } = options;

    let sources = LANDESVERBAENDE_CONFIG.sources;

    if (sourceType) {
      sources = getSourcesByType(sourceType as SourceType);
    }

    if (landesverband) {
      sources = getSourcesByLandesverband(landesverband);
    }

    // An explicit LV filter that matches nothing is a configuration fault, not
    // an empty workload: either the code is wrong, or — the case that actually
    // happened — the running build predates the config that introduced it.
    // Saarland sat in the hourly matrix for ten days after `saarland-lv` was
    // merged, matched zero sources on the deployed backend, and reported
    // "stored 0, errors 0" every hour. That reads as success, so no email ever
    // went out. Flagged here rather than in the caller so both the CLI and the
    // internal sync route inherit it. Checked BEFORE the dormant/disabled
    // filtering below, which zeroes sources out for legitimate reasons.
    const lvFilterMatchedNothing = Boolean(landesverband) && sources.length === 0;

    // Skip sources for a Landesverband whose notebook is turned off
    // (`enabled: false`) — derived from the same single switch, so no separate
    // `dormant` flag is needed to stop scheduled scraping. Direct
    // `scrapeSource(id)` calls bypass this, so the data can still be re-scraped.
    const disabledLvCodes = getDisabledLandesverbandShortNames();
    const dormantSources = sources.filter((s) => s.dormant);
    const disabledLvSources = sources.filter((s) => !s.dormant && disabledLvCodes.has(s.shortName));
    sources = sources.filter((s) => !s.dormant && !disabledLvCodes.has(s.shortName));

    // "Plugin is default, code decides": skip sources whose WordPress plugin has
    // pushed within the freshness window — the push path is live, the scraper is
    // the backstop. `forceUpdate` and direct `scrapeSource(id)` bypass this, and
    // if pushes go silent the heartbeat lapses so the scraper auto-resumes.
    let pushActiveSources: typeof sources = [];
    if (!options.forceUpdate) {
      const pushActive = await getPushActiveSourceIds();
      if (pushActive.size > 0) {
        pushActiveSources = sources.filter((s) => pushActive.has(s.id));
        sources = sources.filter((s) => !pushActive.has(s.id));
      }
    }

    console.log('\n╔═══════════════════════════════════════════════════════════╗');
    console.log('║       Landesverbaende Scraper - Full Crawl                ║');
    console.log('╚═══════════════════════════════════════════════════════════╝\n');
    this.log(`Sources to process: ${sources.length}`);
    if (dormantSources.length > 0) {
      this.log(`Dormant sources skipped: ${dormantSources.map((s) => s.id).join(', ')}`);
    }
    if (disabledLvSources.length > 0) {
      this.log(`Disabled-LV sources skipped: ${disabledLvSources.map((s) => s.id).join(', ')}`);
    }
    if (pushActiveSources.length > 0) {
      this.log(`Push-active sources skipped: ${pushActiveSources.map((s) => s.id).join(', ')}`);
    }
    if (sourceType) this.log(`Filter by type: ${sourceType}`);
    if (landesverband) this.log(`Filter by LV: ${landesverband}`);
    if (contentType) this.log(`Filter by content: ${contentType}`);

    const totalResult: LandesverbandFullResult = {
      sourcesProcessed: 0,
      stored: 0,
      updated: 0,
      skipped: 0,
      // Counted as a hard error so the caller's "did anything happen?" gate
      // (`stored + updated + errors > 0`) fires and someone actually gets told.
      errors: lvFilterMatchedNothing ? 1 : 0,
      errorMessages: lvFilterMatchedNothing
        ? [`Kein Quelleintrag für landesverband="${landesverband}" in diesem Build`]
        : [],
      deadLinks: 0,
      deadLinkMessages: [],
      totalVectors: 0,
      skipReasons: {},
      qualityFlags: {},
      bySource: {},
      sourceStats: [],
      duration: 0,
    };

    if (lvFilterMatchedNothing) {
      const known = [...new Set(LANDESVERBAENDE_CONFIG.sources.map((s) => s.shortName))]
        .sort()
        .join(', ');
      console.error(
        `[Landesverband] No source configured for landesverband="${landesverband}". ` +
          `Known codes in this build: ${known}. ` +
          `If the code is right, this build predates the config that added it — redeploy.`
      );
    }

    const LV_CONCURRENCY = 4;
    this.log(`Concurrency: ${LV_CONCURRENCY} states in parallel`);

    interface LvOutcome {
      sourceId: string;
      result: SourceResult | null;
      error: string | null;
    }

    const tasks: (() => Promise<LvOutcome>)[] = sources.map(
      (source: { id: string }) => async (): Promise<LvOutcome> => {
        try {
          const sourceResult = await this.scrapeSource(source.id, { ...options, contentType });
          return { sourceId: source.id, result: sourceResult, error: null };
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';
          console.error(`[Landesverband] Failed to scrape ${source.id}: ${errorMessage}`);
          return { sourceId: source.id, result: null, error: errorMessage };
        }
      }
    );

    const outcomes = await parallelLimit(tasks, LV_CONCURRENCY);

    for (const outcome of outcomes) {
      if (outcome.result) {
        totalResult.sourcesProcessed++;
        totalResult.stored += outcome.result.stored;
        totalResult.updated += outcome.result.updated;
        totalResult.skipped += outcome.result.skipped;
        totalResult.errors += outcome.result.errors;
        addErrorSamples(totalResult, ...outcome.result.errorMessages);
        totalResult.deadLinks += outcome.result.deadLinks;
        addDeadLinkSamples(totalResult, ...outcome.result.deadLinkMessages);
        totalResult.totalVectors += outcome.result.totalVectors;
        mergeSkipReasons(totalResult, outcome.result.skipReasons);
        mergeQualityFlags(totalResult, outcome.result.qualityFlags);
        totalResult.bySource[outcome.sourceId] = outcome.result;
        totalResult.sourceStats.push({
          sourceId: outcome.sourceId,
          name: outcome.result.sourceName,
          stored: outcome.result.stored,
          updated: outcome.result.updated,
          skipped: outcome.result.skipped,
          errors: outcome.result.errors,
          deadLinks: outcome.result.deadLinks,
          errorSamples: outcome.result.errorMessages.slice(0, SOURCE_STAT_SAMPLES),
        });
      } else {
        const message = `${outcome.sourceId}: ${outcome.error ?? 'Unknown error'}`;
        totalResult.errors++;
        addErrorSamples(totalResult, message);
        const stat = { errorMessages: [] as string[] };
        addErrorSamples(stat, message);
        totalResult.sourceStats.push({
          sourceId: outcome.sourceId,
          name: sources.find((s) => s.id === outcome.sourceId)?.name ?? outcome.sourceId,
          stored: 0,
          updated: 0,
          skipped: 0,
          errors: 1,
          deadLinks: 0,
          errorSamples: stat.errorMessages,
        });
      }
    }

    // Send per-LV email notifications for sources with new articles.
    // Falls back to the admin CONTENT_SYNC_EMAIL when a source has no
    // dedicated LV contact, so every Landesverband is covered until
    // per-LV recipients are configured.
    const syncDate = new Date().toISOString();
    for (const outcome of outcomes) {
      if (!outcome.result || outcome.result.stored === 0) continue;
      const source = sources.find((s: { id: string }) => s.id === outcome.sourceId);
      const notificationEmail = source?.notificationEmail ?? env.CONTENT_SYNC_EMAIL;
      if (!source || !notificationEmail) continue;

      try {
        await sendLvSyncNotificationEmail(notificationEmail, {
          lvName: source.name,
          newArticles: outcome.result.newArticles,
          syncDate,
        });
        this.log(`Email sent to ${notificationEmail} for ${source.name}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[Landesverband] Email notification failed for ${source.name}: ${msg}`);
      }
    }

    totalResult.duration = Math.round((Date.now() - startTime) / 1000);

    console.log('\n╔═══════════════════════════════════════════════════════════╗');
    console.log('║                    CRAWL COMPLETE                         ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    this.log(`Sources processed: ${totalResult.sourcesProcessed}`);
    this.log(`New documents: ${totalResult.stored}`);
    this.log(`Updated: ${totalResult.updated}`);
    this.log(`Skipped: ${totalResult.skipped}`);
    this.log(`Errors: ${totalResult.errors}`);
    this.log(`Total vectors: ${totalResult.totalVectors}`);
    this.log(`Duration: ${totalResult.duration}s`);

    return totalResult;
  }

  /**
   * Search documents (delegates to SearchOperations)
   */
  async searchDocuments(query: string, options: LandesverbandSearchOptions = {}): Promise<unknown> {
    return this.searchOps.searchDocuments(query, options);
  }

  /**
   * Get stats (delegates to SearchOperations)
   */
  async getStats(): Promise<unknown> {
    return this.searchOps.getStats();
  }

  /**
   * Clear specific source using batch delete
   */
  async clearSource(sourceId: string): Promise<void> {
    this.log(`Clearing source: ${sourceId}`);
    const filter = {
      must: [{ key: 'source_id', match: { value: sourceId } }],
    };
    await batchDelete(
      this.qdrant.writeClient(this.config.collectionName),
      this.config.collectionName,
      filter
    );
    this.log(`Source ${sourceId} cleared`);
  }

  /**
   * Clear entire collection using batch delete
   */
  async clearCollection(): Promise<void> {
    this.log('Clearing entire collection...');
    // Delete all points by using an empty filter with must_not condition that never matches
    await batchDelete(
      this.qdrant.writeClient(this.config.collectionName),
      this.config.collectionName,
      {}
    );
    this.log('Collection cleared');
  }

  /**
   * Get list of available sources
   */
  getSources(): Record<string, unknown>[] {
    return LANDESVERBAENDE_CONFIG.sources.map((s) => ({
      id: s.id,
      name: s.name,
      shortName: s.shortName,
      type: s.type,
      baseUrl: s.baseUrl,
      cms: s.cms,
      contentTypes: s.contentPaths.map((cp) => cp.type),
    }));
  }

  /**
   * Ingest a single PDF by URL with explicit metadata.
   * For manual ingestion of PDFs that automated scraping can't date-extract.
   */
  async ingestPdf(
    sourceId: string,
    pdfUrl: string,
    title: string,
    publishedAt: string,
    options: { forceUpdate?: boolean; collection?: string } = {}
  ): Promise<ProcessResult> {
    const source = getSourceById(sourceId);
    if (!source) throw new Error(`Source ${sourceId} not found`);

    const targetCollection =
      options.collection || source.qdrantCollection || this.config.collectionName;

    // Check if already stored
    if (!options.forceUpdate) {
      const existing = await scrollDocuments(
        this.qdrant.readClient(targetCollection),
        targetCollection,
        { must: [{ key: 'source_url', match: { value: pdfUrl } }] },
        { limit: 1, withPayload: false, withVector: false }
      );
      if (existing.length > 0) {
        return { stored: false, reason: 'already_exists' };
      }
    }

    // Download
    const fetched = await fetchPdfDocument(pdfUrl, {}, this.#fetchUrl.bind(this));
    if (fetched.kind === 'not_pdf') return { stored: false, reason: 'not_pdf' };
    if (fetched.kind === 'not_modified') return { stored: false, reason: 'unchanged' };
    const buffer = fetched.bytes;

    // OCR
    const filename = pdfUrl.split('/').pop() || 'document.pdf';
    const tempPath = path.join(os.tmpdir(), `lv_manual_${Date.now()}_${filename}`);
    let text = '';

    try {
      await fs.writeFile(tempPath, buffer);
      // Seitenmarken wie im Archivlauf (#6088).
      const ocrResult = await ocrService.extractTextFromDocument(tempPath, 'docling', {
        pageMarkers: true,
      });
      text = ocrResult.text || '';
      recordExtraction({
        method: ocrResult.extractionMethod || ocrResult.method,
        pages: ocrResult.pageCount,
        tablePages: ocrResult.tablePages,
      });
    } finally {
      try {
        await fs.unlink(tempPath);
      } catch {
        /* ignore */
      }
    }

    // Store
    return this.documentProcessor.processAndStoreDocument(
      source,
      'beschluss',
      pdfUrl,
      { title, text, publishedAt, categories: [], bodyFallback: false },
      {
        isFile: true, // manual PDF ingest
        collectionOverride: targetCollection,
        maxAgeYears: source.maxAgeYears,
      }
    );
  }

  // ────────────────────────────────────────────────────────────
  // HELPER METHODS (URL handling, retry logic, point ID generation)
  // ────────────────────────────────────────────────────────────

  /**
   * Fetch URL with retry logic and timeout
   */
  async #fetchUrl(
    url: string,
    options: { headers?: Record<string, string>; acceptStatus?: number[] } = {}
  ): Promise<Response> {
    return this.fetchWithRetry(url, {
      timeout: this.timeout,
      maxRetries: this.maxRetries,
      userAgent: this.userAgent,
      ...options,
    });
  }

  /**
   * Normalize relative URLs to absolute
   */
  #normalizeUrl(url: string | undefined, baseUrl: string): string | null {
    if (!url) return null;
    let absolute: string;
    if (url.startsWith('http://') || url.startsWith('https://')) {
      absolute = url;
    } else if (url.startsWith('//')) {
      absolute = 'https:' + url;
    } else if (url.startsWith('/')) {
      absolute = baseUrl + url;
    } else {
      absolute = baseUrl + '/' + url;
    }
    // Canonicalize: strip fragment and cache-busting params (preserve trailing slashes to match existing Qdrant data)
    try {
      const parsed = new URL(absolute);
      parsed.hash = '';
      parsed.searchParams.delete('tmstv');
      const search = parsed.searchParams.toString();
      return parsed.origin + parsed.pathname + (search ? '?' + search : '');
    } catch {
      return absolute;
    }
  }

  /**
   * Check if URL should be excluded based on patterns
   */
  #shouldExcludeUrl(url: string, excludePatterns?: string[]): boolean {
    if (!url || !excludePatterns) return false;
    return excludePatterns.some((pattern) => url.includes(pattern));
  }

  /** Whether any point is stored under the wolke:// url and under the legacy link. */
  async #wolkeStored(
    collection: string,
    url: string,
    legacyUrl: string
  ): Promise<{ newExists: boolean; legacyExists: boolean }> {
    const has = async (value: string): Promise<boolean> =>
      (
        await scrollDocuments(
          this.qdrant.readClient(collection),
          collection,
          { must: [{ key: 'source_url', match: { value } }] },
          { limit: 1, withPayload: false, withVector: false }
        )
      ).length > 0;
    return { newExists: await has(url), legacyExists: await has(legacyUrl) };
  }

  /**
   * Payload of one already-stored chunk for this URL, or null when the URL has
   * never been indexed. Read once per document and handed to both the freshness
   * gate and the file-fingerprint gate, so a re-check still costs one scroll.
   */
  async #storedPayload(
    url: string,
    targetCollection: string
  ): Promise<Record<string, unknown> | null> {
    const points = await scrollDocuments(
      this.qdrant.readClient(targetCollection),
      targetCollection,
      { must: [{ key: 'source_url', match: { value: url } }] },
      { limit: 1, withPayload: true, withVector: false }
    );
    return points.length > 0 ? points[0].payload : null;
  }

  #goneFilter(sourceId: string, url: string) {
    return {
      must: [
        { key: 'source_id', match: { value: sourceId } },
        { key: 'source_url', match: { value: url } },
      ],
    };
  }

  /**
   * Executes goneVerdict for the requested URL on the collection the path
   * writes to. Marks and clears run inline; a delete is only collected into
   * `deleteCandidates` and runs after the walk, behind allowGoneDeletes.
   * Best-effort like the archive prune: a Qdrant failure is logged and counted
   * as an error, never thrown into the article task.
   */
  async #applyGoneVerdict(
    sourceId: string,
    url: string,
    stored: Record<string, unknown> | null,
    outcome: FetchOutcome,
    collection: string,
    result: ContentPathResult,
    deleteCandidates: string[]
  ): Promise<void> {
    const now = Date.now();
    const verdict = goneVerdict(outcome, stored && { goneSince: stored.lv_gone_since }, now);
    if (verdict === 'none') return;
    if (verdict === 'delete') {
      deleteCandidates.push(url);
      return;
    }
    const filter = this.#goneFilter(sourceId, url);
    try {
      if (verdict === 'mark') {
        await setPayload(
          this.qdrant.writeClient(collection),
          collection,
          { lv_gone_since: new Date(now).toISOString() },
          filter
        );
        result.skipReasons['gone_marked'] = (result.skipReasons['gone_marked'] || 0) + 1;
      } else {
        await this.qdrant.writeClient(collection).deletePayload(collection, {
          keys: ['lv_gone_since'],
          filter,
          wait: true,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[Landesverband] Gone ${verdict} failed for ${url}: ${message}`);
      result.errors++;
      addErrorSamples(result, `${url}: gone ${verdict} failed: ${message}`);
    }
  }

  /**
   * Deletes the confirmed gone pages of one content path, unless there are more
   * than allowGoneDeletes permits — then all are deferred and their marks kept,
   * so a CMS-wide outage never empties a source unattended.
   */
  async #deleteGonePages(
    sourceId: string,
    urls: string[],
    fetched: number,
    collection: string,
    result: ContentPathResult
  ): Promise<void> {
    if (urls.length === 0) return;
    if (!allowGoneDeletes({ deletes: urls.length, fetched })) {
      console.warn(
        `[Landesverband] ⚠ ${sourceId}: ${urls.length} of ${fetched} fetched pages confirmed gone — above the delete cap, deferred`
      );
      result.skipReasons['gone_delete_deferred'] =
        (result.skipReasons['gone_delete_deferred'] || 0) + urls.length;
      return;
    }
    for (const url of urls) {
      try {
        await batchDelete(
          this.qdrant.writeClient(collection),
          collection,
          this.#goneFilter(sourceId, url)
        );
        result.skipReasons['gone_deleted'] = (result.skipReasons['gone_deleted'] || 0) + 1;
        this.log(`Deleted points of gone page ${url}`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[Landesverband] Gone delete failed for ${url}: ${message}`);
        result.errors++;
        addErrorSamples(result, `${url}: gone delete failed: ${message}`);
      }
    }
  }

  /**
   * Enforce the source's age cap on documents that are ALREADY stored by moving
   * them to the cold archive collection instead of deleting them.
   *
   * The DocumentProcessor age filter only rejects new content at ingestion.
   * Documents indexed before a source's window was tightened linger forever:
   * isFreshlyIndexed re-fetches settled history (published > 2y ago) only once
   * per RECHECK_SPREAD_DAYS, and dedup only ever touches URLs that are
   * re-encountered — and a re-fetch past the cap ends in `too_old`, it does
   * not remove the stored point. Sachsen-Anhalt, for example, was scraped
   * under the 10-year default before its 5-year cap was set, so 2016–2020
   * documents stayed in the live collection and surfaced in the notebook.
   *
   * Stale points (published_at older than maxAgeYears) are copied — vectors and
   * payload intact — into LANDESVERBAENDE_ARCHIVE_COLLECTION, then deleted from
   * the live collection. Notebooks/agents only ever query the live collection,
   * so the cap is enforced there structurally (no per-query filter to forget),
   * while historical/research functions can still query the archive explicitly.
   *
   * Undated points are kept in the live collection — consistent with the
   * ingestion filter (DocumentProcessor STEP 2), which only rejects dated
   * content. Sources without a configured cap are left untouched. `age_exempt:
   * true` points (Wolke shares, #3564) are excluded from the scroll filter
   * itself: their dating uses `ignoreMaxAge` at ingestion precisely so a real
   * old file-name date survives, and this pass has no notion of that flag — it
   * only re-derives staleness from `published_at` — so without the exclusion a
   * freshly-dated Wolke point would be archived right back out on the same
   * `scrapeSource` run that just stored it. The copy uses the same
   * deterministic point ids, so the move is idempotent: a re-run re-archives
   * the same ids (overwriting in the archive) before deleting. We archive a
   * batch before deleting it, so a mid-run failure never loses data — worst
   * case a point is duplicated into the archive and re-deleted next run.
   *
   * @returns number of points moved to the archive
   */
  async #archiveStaleDocuments(
    source: LandesverbandSource,
    liveCollection: string
  ): Promise<number> {
    if (source.maxAgeYears == null) return 0;
    const ageLimit = source.maxAgeYears;

    const staleIds: (string | number)[] = [];
    let offset: string | number | Record<string, unknown> | undefined;

    try {
      // Phase 1: cheap payload-only scroll to find stale point ids.
      do {
        const page = await this.qdrant.readClient(liveCollection).scroll(liveCollection, {
          filter: staleDocumentsFilter(source.id),
          with_payload: { include: ['published_at'] },
          with_vector: false,
          limit: 256,
          ...(offset !== undefined ? { offset } : {}),
        });

        for (const point of page.points) {
          const publishedAt = (point.payload as { published_at?: string } | null)?.published_at;
          if (!publishedAt) continue; // undated content is kept, mirroring ingestion
          const pubDate = new Date(publishedAt);
          if (Number.isNaN(pubDate.getTime())) continue;
          if (DateExtractor.isDateTooOld(pubDate, ageLimit)) {
            staleIds.push(point.id);
          }
        }

        offset = page.next_page_offset ?? undefined;
      } while (offset !== undefined);

      if (staleIds.length === 0) return 0;

      // Phase 2: per batch, fetch the full points (with vectors), copy them into
      // the archive, then delete them from the live collection.
      const archivedAt = new Date().toISOString();
      const batchSize = 128;
      let archived = 0;

      for (let i = 0; i < staleIds.length; i += batchSize) {
        const idBatch = staleIds.slice(i, i + batchSize);
        const records = await this.qdrant.readClient(liveCollection).retrieve(liveCollection, {
          ids: idBatch,
          with_payload: true,
          with_vector: true,
        });

        // Single unnamed vector per point; skip anything without a usable vector
        // so we never archive (and then delete) an unrecoverable point.
        const archivePoints = records
          .filter((r) => Array.isArray(r.vector))
          .map((r) => ({
            id: r.id,
            vector: r.vector as number[],
            payload: {
              ...((r.payload as Record<string, unknown>) || {}),
              archived_at: archivedAt,
              archived_from: liveCollection,
            },
          }));

        if (archivePoints.length === 0) continue;

        await this.qdrant
          .writeClient(LANDESVERBAENDE_ARCHIVE_COLLECTION)
          .upsert(LANDESVERBAENDE_ARCHIVE_COLLECTION, {
            wait: true,
            points: archivePoints,
          });
        await this.qdrant.writeClient(liveCollection).delete(liveCollection, {
          wait: true,
          points: archivePoints.map((p) => p.id),
        });
        archived += archivePoints.length;
      }

      return archived;
    } catch (error) {
      // Best-effort maintenance — never fail a scrape over it. Because we delete
      // only after a successful archive upsert, a failure here leaves the live
      // collection untouched for the un-processed remainder; the next run retries.
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[Landesverband] Archive prune failed for ${source.id}: ${message}`);
      return 0;
    }
  }

  /**
   * Generate deterministic point ID from URL and chunk index
   */
  #generatePointId(url: string, chunkIndex: number): number {
    const combinedString = `lv_${url}_${chunkIndex}`;
    let hash = 0;
    for (let i = 0; i < combinedString.length; i++) {
      const char = combinedString.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash;
    }
    return Math.abs(hash);
  }
}

// Singleton instance for backward compatibility
export const landesverbandScraperService = new LandesverbandScraper();
export default landesverbandScraperService;
