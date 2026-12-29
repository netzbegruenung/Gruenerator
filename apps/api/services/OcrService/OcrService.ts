/**
 * OCR Service - Main orchestration class
 * Extracts text from PDFs, DOCX, and images using Mistral OCR and PDF.js
 * Handles document processing, embedding generation, and database updates
 */

import { promises as fs } from 'fs';
import { createRequire } from 'module';
import path from 'path';

import { type OcrProvider } from '@gruenerator/contracts';

import { env } from '../../config/env.js';
import { vectorConfig } from '../../config/vectorConfig.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { getQdrantInstance } from '../../database/services/QdrantService.js';
import { sanitizeFilename } from '../../utils/validation/security.js';
import { smartChunkDocument } from '../document-services/index.js';
import { mistralEmbeddingService } from '../mistral/index.js';

// Import module functions
import {
  updateDocumentStatus as updateStatus,
  updateDocumentWithResults as updateResults,
  generateAndStoreEmbeddings as generateEmbeddings,
} from './databaseOperations.js';
import {
  extractTextWithDocling as extractDocling,
  extractBase64WithDocling as extractBase64Docling,
  extractPagesWithDocling,
  isDoclingAvailable as checkDocling,
} from './doclingIntegration.js';
import {
  extractTextWithMistralOCR as extractMistral,
  extractBase64WithMistralOCR,
  extractPagesWithMistralOCR,
  type MistralOcrOptions,
} from './mistralIntegration.js';
import {
  insertMarkedPages,
  joinPagesWithMarkers,
  replaceMarkedPages,
  stripPageMarkers,
  type PageMarkerOptions,
} from './pageMarkers.js';
import {
  getPdfJs as loadPdfJs,
  type PdfJsModule,
  openPdfDocument as openPdf,
  openPdfFromBase64 as openPdfBase64,
  getPDFInfo as getPdfInfo,
  canExtractTextDirectly as checkParseability,
  extractTextDirectlyFromPDF as extractDirect,
  extractPageTextDirectly as extractPage,
  extractTextFromBase64PDF as extractBase64,
} from './pdfOperations.js';
import {
  applyMarkdownFormatting as formatMarkdown,
  isLikelyHeading,
  determineHeadingLevel,
} from './textFormatting.js';
import { validateDocumentLimits as validateLimits, getMediaType } from './validation.js';

import type {
  DocumentLimits,
  ParseabilityCheck,
  ExtractionResult,
  DocumentExtractionResult,
  PageExtractionResult,
  PDFInfo,
  EmbeddingGenerationResult,
  ProcessingMetadata,
} from './types.js';

/**
 * OCR Service class
 * Provides document text extraction and embedding generation
 */
interface PostgresClient {
  query(sql: string, params: unknown[]): Promise<unknown>;
  ensureInitialized?(): Promise<void>;
}

interface QdrantClient {
  upsert(
    collection: string,
    points: { id: string; vector: number[]; payload: Record<string, unknown> }[]
  ): Promise<unknown>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PdfjsLib = any;

/**
 * Mehr Tabellenseiten als das, und die ganze Datei geht an Mistral OCR — dann
 * ist es ein tabellenlastiges Dokument, und die pdfjs-Seiten dazwischen lohnen
 * das Zusammensetzen nicht. Gilt nur für Mistral: Docling bekommt auch dann
 * nur die Tabellenseiten, es kostet nichts je Seite.
 */
const MAX_MISTRAL_TABLE_PAGES = 20;

type PdfProvider =
  | 'pdfjs-direct'
  | 'pdfjs-direct+mistral-tables'
  | 'pdfjs-direct+mistral-pages'
  | 'pdfjs-direct+docling-tables'
  | 'pdfjs-direct+docling-pages'
  | 'pdfjs-direct+tables-failed'
  | 'mistral-ocr'
  | 'docling';

export class OCRService {
  private isProcessing: Map<string, boolean>;
  private maxPages: number;
  private postgres: PostgresClient;
  private qdrant: QdrantClient;
  private _pdfjsLib: PdfJsModule | null;

  constructor() {
    this.isProcessing = new Map();
    this.maxPages = 1000; // Increased limit for political documents and large PDFs
    this.postgres = getPostgresInstance() as PostgresClient;
    this.qdrant = getQdrantInstance() as unknown as QdrantClient;
    this._pdfjsLib = null;
  }

  /**
   * Get PDF.js library (lazy loading with caching)
   */
  async getPdfJs(): Promise<PdfJsModule> {
    if (this._pdfjsLib) return this._pdfjsLib;

    const pdfjsLib = await loadPdfJs();

    // Configure worker path — use createRequire to resolve from the actual
    // installed location, which may be hoisted to the monorepo root.
    const require = createRequire(import.meta.url);
    const workerPath = require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');
    pdfjsLib.GlobalWorkerOptions.workerSrc = `file://${workerPath}`;

    this._pdfjsLib = pdfjsLib;
    return pdfjsLib;
  }

  /**
   * Open PDF document with PDF.js
   */
  async openPdfDocument(pdfPath: string): Promise<PdfjsLib> {
    const pdfjsLib = await this.getPdfJs();
    return await openPdf(pdfPath, pdfjsLib);
  }

  /**
   * Open base64-encoded PDF with PDF.js
   */
  async openPdfFromBase64(base64Data: string): Promise<PdfjsLib> {
    const pdfjsLib = await this.getPdfJs();
    return await openPdfBase64(base64Data, pdfjsLib);
  }

  /**
   * Process text directly (no file storage)
   */
  async processText(
    userId: string,
    documentId: string,
    text: string,
    metadata: ProcessingMetadata = {}
  ): Promise<void> {
    if (this.isProcessing.get(documentId)) {
      console.log(`[OCRService] Document ${documentId} is already being processed`);
      return;
    }

    this.isProcessing.set(documentId, true);
    console.log(`[OCRService] Starting text processing for document ${documentId}`);

    try {
      // Update status to processing
      await this.updateDocumentStatus(documentId, 'processing');

      const extractionInfo = {
        method: 'direct_text',
        textLength: text.length,
        processingTime: 0,
      };

      console.log(
        `[OCRService] Successfully processed text document ${documentId}:`,
        extractionInfo
      );

      // Update document with results and generate vectors
      await this.updateDocumentWithResults(documentId, text, 1, extractionInfo);
      await this.generateAndStoreEmbeddings(userId, documentId, text, metadata);

      // Mark as completed
      await this.updateDocumentStatus(documentId, 'completed');
    } catch (error) {
      console.error(`[OCRService] Error processing document ${documentId}:`, error);
      await this.updateDocumentStatus(documentId, 'failed');
      throw error;
    } finally {
      this.isProcessing.delete(documentId);
    }
  }

  /**
   * Validate document limits before processing
   */
  async validateDocumentLimits(filePath: string, fileExtension: string): Promise<DocumentLimits> {
    return await validateLimits(
      filePath,
      fileExtension,
      this.openPdfDocument.bind(this),
      this.maxPages
    );
  }

  /**
   * Extract text from documents using the configured OCR provider.
   * Provider is controlled by OCR_PROVIDER env var: 'mistral' (default) or 'docling'.
   * When set to 'docling', falls back to Mistral if the Docling sidecar is unreachable.
   *
   * `pageMarkers` setzt `## Seite N` vor jede Seite (Mistral, PDF.js; Docling
   * liefert keine Seiten). Nur der Dokument-Ingest will das — siehe
   * `pageMarkers.ts`, warum alle anderen Aufrufer es NICHT dürfen. Mit Marken
   * gehen erkannte Tabellenseiten zusätzlich an Mistral OCR
   * (`applyOcrPages`).
   */
  async extractTextFromDocument(
    filePath: string,
    preferredProvider?: OcrProvider,
    options: PageMarkerOptions = {}
  ): Promise<DocumentExtractionResult> {
    const startTime = Date.now();
    const fileExtension = path.extname(filePath).toLowerCase();
    const configuredProvider = (preferredProvider || env.OCR_PROVIDER || 'mistral').toLowerCase();
    // Tabellenseiten und Seiten ohne Text folgen nur einer AUSDRÜCKLICHEN Wahl
    // (Scraper, Scanner). Der Env-Default ist in Produktion Docling und galt
    // immer nur für Dateien ohne Textschicht — ginge er hier mit ein, liefen
    // auch die Tabellenseiten der Chat-Anhänge still über GreenPT.
    const requestedProvider = preferredProvider?.toLowerCase() ?? 'mistral';
    const pageWiseDocling = requestedProvider === 'docling';
    console.log(
      `[OCRService] Starting document text extraction (provider=${configuredProvider}): ${filePath} (${fileExtension})`
    );

    try {
      // Validate document limits (non-fatal for PDFs with invalid structure — Mistral OCR can still handle them)
      try {
        await this.validateDocumentLimits(filePath, fileExtension);
      } catch (validationError) {
        if (fileExtension === '.pdf') {
          console.warn(
            `[OCRService] PDF validation failed, proceeding with OCR anyway:`,
            (validationError as Error).message
          );
        } else {
          throw validationError;
        }
      }

      // Parseability check for PDFs — skip OCR if text is directly extractable
      let parseCheck: ParseabilityCheck | null = null;
      if (fileExtension === '.pdf') {
        try {
          parseCheck = await this.canExtractTextDirectly(filePath);
        } catch {
          // Non-fatal: some PDFs have invalid structure but OCR can still process them
        }
      }

      let result: ExtractionResult;
      let usedProvider: string;

      // Fast path: skip OCR for text-native PDFs (saves API costs)
      if (parseCheck?.isParseable && parseCheck.confidence >= 0.8) {
        console.log(
          `[OCRService] PDF is text-native (confidence=${(parseCheck.confidence * 100).toFixed(0)}%), using direct extraction`
        );
        try {
          result = await this.extractTextDirectlyFromPDF(filePath, options);
          // Verify extraction produced meaningful text, fall through to OCR if not.
          // Marken zählen nicht mit — sonst trüge ein Scan mit einer Ziffer je
          // Seite die Mindestlänge allein über seine `## Seite N`-Zeilen.
          const body = options.pageMarkers ? stripPageMarkers(result.text ?? '') : result.text;
          if (body && body.length >= 50) {
            const direct: ExtractionResult = result;
            ({ result, provider: usedProvider } = await this.applyOcrPages(
              direct,
              async () => (await fs.readFile(filePath)).toString('base64'),
              () => this.extractTextWithMistralOCR(filePath, options),
              { provider: requestedProvider, fileName: path.basename(filePath) }
            ));
          } else {
            console.log(
              `[OCRService] Direct extraction yielded insufficient text (${result.text?.length ?? 0} chars), falling back to OCR`
            );
            ({ result, provider: usedProvider } = await this.ocrWholeDocument(
              filePath,
              fileExtension,
              requestedProvider,
              options,
              pageWiseDocling
            ));
          }
        } catch (directError) {
          console.warn(
            `[OCRService] Direct PDF extraction failed, falling back to OCR:`,
            (directError as Error).message
          );
          ({ result, provider: usedProvider } = await this.ocrWholeDocument(
            filePath,
            fileExtension,
            requestedProvider,
            options,
            pageWiseDocling
          ));
        }
      } else {
        ({ result, provider: usedProvider } = await this.ocrWholeDocument(
          filePath,
          fileExtension,
          configuredProvider,
          options,
          pageWiseDocling
        ));
      }

      const totalTime = Date.now() - startTime;
      console.log(`[OCRService] ${usedProvider} completed successfully in ${totalTime}ms`);

      return {
        ...result,
        extractionMethod: usedProvider,
        fileType: fileExtension,
        parseabilityStats: parseCheck?.stats || null,
        totalProcessingTimeMs: totalTime,
      };
    } catch (error) {
      const totalTime = Date.now() - startTime;
      console.error(`[OCRService] OCR extraction failed after ${totalTime}ms:`, error);
      throw error;
    }
  }

  /**
   * Die ganze Datei per OCR — für Scans und PDFs, deren Textschicht nichts
   * hergibt. Mit `docling` liest GreenPT; scheitert das, springt Mistral ein
   * (wie bisher im Docling-Zweig). `pageWise` (nur auf ausdrücklichen Wunsch)
   * wandelt mit Seitenmarken Seite für Seite, damit die Marken stimmen — ohne
   * sie verlöre der Ingest `page_number`.
   */
  private async ocrWholeDocument(
    filePath: string,
    fileExtension: string,
    provider: string,
    options: PageMarkerOptions,
    pageWise: boolean
  ): Promise<{ result: ExtractionResult; provider: PdfProvider }> {
    if (provider === 'docling') {
      if (await checkDocling()) {
        try {
          console.log(`[OCRService] Using Docling for ${fileExtension} document`);
          const result =
            pageWise && options.pageMarkers && fileExtension === '.pdf'
              ? await this.extractMarkedPdfWithDocling(filePath)
              : await this.extractTextWithDocling(filePath);
          return { result, provider: 'docling' };
        } catch (doclingError) {
          console.warn(`[OCRService] Docling failed, falling back to Mistral OCR:`, doclingError);
        }
      } else {
        console.log(
          `[OCRService] Docling unavailable, falling back to Mistral OCR for ${fileExtension} document`
        );
      }
    } else {
      console.log(`[OCRService] Using Mistral OCR for ${fileExtension} document`);
    }
    return {
      result: await this.extractTextWithMistralOCR(filePath, options),
      provider: 'mistral-ocr',
    };
  }

  /** Alle Seiten über Docling, mit `## Seite N` je Seite. */
  private async extractMarkedPdfWithDocling(filePath: string): Promise<ExtractionResult> {
    const startTime = Date.now();
    const { pageCount } = await this.getPDFInfo(filePath);
    const pages = Array.from({ length: pageCount }, (_, i) => i + 1);
    const byPage = await extractPagesWithDocling(
      await fs.readFile(filePath),
      path.basename(filePath),
      pages
    );
    const text = joinPagesWithMarkers(
      [...byPage].map(([page, pageText]) => ({ page, text: pageText }))
    );
    if (!stripPageMarkers(text)) throw new Error('Docling returned no text for any page');
    const unreadPages = pages.filter((page) => !byPage.has(page));
    return {
      text,
      pageCount,
      method: 'docling',
      confidence: 0.9,
      stats: {
        pages: pageCount,
        successfulPages: byPage.size,
        processingTimeMs: Date.now() - startTime,
        method: 'greenpt-docling',
      },
      ...(unreadPages.length > 0 && { unreadPages }),
    };
  }

  /**
   * Tabellenseiten (`result.tablePages`) durch das Markdown eines OCR-Dienstes
   * ersetzen und Seiten ohne Textschicht (`result.textlessPages`, etwa ein
   * gescannter Anhang) damit ergänzen — nur diese Seiten gehen an die API.
   * Beide Listen gibt es nur mit `pageMarkers`. Mistral liest bei mehr als
   * `MAX_MISTRAL_TABLE_PAGES` Tabellenseiten die ganze Datei; Docling bekommt
   * immer nur die einzelnen Seiten. Scheitert der Dienst, bleibt der
   * pdfjs-Text, und die Seiten ohne Text stehen in `unreadPages`.
   */
  private async applyOcrPages(
    result: ExtractionResult,
    readBase64: () => Promise<string>,
    ocrWholeFile: () => Promise<ExtractionResult>,
    ocr: { provider: string; fileName: string } = { provider: 'mistral', fileName: 'document.pdf' }
  ): Promise<{ result: ExtractionResult; provider: PdfProvider }> {
    const tablePages = result.tablePages ?? [];
    const textlessPages = result.textlessPages ?? [];
    const pages = [...tablePages, ...textlessPages].sort((a, b) => a - b);
    if (pages.length === 0) return { result, provider: 'pdfjs-direct' };

    const merge = (byPage: ReadonlyMap<number, string>): ExtractionResult => {
      const unreadPages = textlessPages.filter((page) => !byPage.has(page));
      const recovered = textlessPages.map((page) => ({ page, text: byPage.get(page) ?? '' }));
      return {
        ...result,
        text: insertMarkedPages(replaceMarkedPages(result.text, byPage), recovered),
        ...(unreadPages.length > 0 && { unreadPages }),
      };
    };
    const withoutOcr = () => merge(new Map());

    if (ocr.provider === 'docling') {
      try {
        console.log(`[OCRService] Pages ${pages.join(', ')} → Docling`);
        const byPage = await extractPagesWithDocling(
          Buffer.from(await readBase64(), 'base64'),
          ocr.fileName,
          pages
        );
        if (byPage.size === 0) return { result: withoutOcr(), provider: 'pdfjs-direct' };
        return {
          result: merge(byPage),
          provider:
            tablePages.length > 0 ? 'pdfjs-direct+docling-tables' : 'pdfjs-direct+docling-pages',
        };
      } catch (error) {
        console.warn(
          `[OCRService] Docling for single pages failed, keeping PDF.js text:`,
          (error as Error).message
        );
        // Eigenes Etikett, damit ein Aufrufer, der lieber später erneut liest
        // (Backfill), das von einem PDF ohne Tabellen unterscheiden kann.
        return {
          result: withoutOcr(),
          provider: tablePages.length > 0 ? 'pdfjs-direct+tables-failed' : 'pdfjs-direct',
        };
      }
    }

    try {
      if (tablePages.length > MAX_MISTRAL_TABLE_PAGES) {
        console.log(
          `[OCRService] ${tablePages.length} table pages (> ${MAX_MISTRAL_TABLE_PAGES}), using Mistral OCR for the whole file`
        );
        return { result: await ocrWholeFile(), provider: 'mistral-ocr' };
      }
      console.log(`[OCRService] Pages ${pages.join(', ')} → Mistral OCR`);
      const byPage = await extractPagesWithMistralOCR(await readBase64(), 'application/pdf', pages);
      return {
        result: merge(byPage),
        provider:
          tablePages.length > 0 ? 'pdfjs-direct+mistral-tables' : 'pdfjs-direct+mistral-pages',
      };
    } catch (error) {
      console.warn(
        `[OCRService] Mistral OCR for single pages failed, keeping PDF.js text:`,
        (error as Error).message
      );
      return { result: withoutOcr(), provider: 'pdfjs-direct' };
    }
  }

  /**
   * Use Mistral OCR to extract text as markdown
   */
  async extractTextWithMistralOCR(
    filePath: string,
    options: MistralOcrOptions = {}
  ): Promise<ExtractionResult> {
    return await extractMistral(filePath, getMediaType, options);
  }

  /**
   * Use Docling-Serve sidecar to extract text as markdown
   */
  async extractTextWithDocling(filePath: string): Promise<ExtractionResult> {
    return await extractDocling(filePath);
  }

  /**
   * Check if PDF text can be extracted directly
   */
  async canExtractTextDirectly(pdfPath: string): Promise<ParseabilityCheck> {
    return await checkParseability(pdfPath, this.openPdfDocument.bind(this));
  }

  /**
   * Extract text directly from PDF using PDF.js
   */
  async extractTextDirectlyFromPDF(
    pdfPath: string,
    options: PageMarkerOptions = {}
  ): Promise<ExtractionResult> {
    return await extractDirect(
      pdfPath,
      this.openPdfDocument.bind(this),
      this.applyMarkdownFormatting.bind(this),
      this.maxPages,
      options
    );
  }

  /**
   * Extract text from a single PDF page
   */
  async extractPageTextDirectly(pdfDoc: PdfjsLib, pageNum: number): Promise<PageExtractionResult> {
    return await extractPage(pdfDoc, pageNum, this.applyMarkdownFormatting.bind(this));
  }

  /**
   * Get PDF information (page count)
   */
  async getPDFInfo(pdfPath: string): Promise<PDFInfo> {
    return await getPdfInfo(pdfPath, this.getPdfJs.bind(this));
  }

  /**
   * Extract text from base64-encoded PDF
   */
  async extractTextFromBase64PDF(
    base64Data: string,
    filename: string = 'unknown.pdf',
    options: PageMarkerOptions = {}
  ): Promise<ExtractionResult> {
    return await extractBase64(base64Data, filename, this.getPdfJs.bind(this), options);
  }

  /**
   * Base64-PDF mit Seitenmarken: derselbe Weg wie `extractTextFromDocument` —
   * text-native PDFs über pdfjs (Tabellenseiten über Mistral), Scans über
   * Mistral OCR. Docling liefert keine Seiten und springt nur ein, wenn Mistral
   * ausfällt — ein Text ohne Marken ist besser als ein leerer Scan.
   */
  private async extractMarkedPdfFromBase64(
    base64Data: string,
    filename: string,
    options: PageMarkerOptions
  ): Promise<ExtractionResult> {
    const safeFilename = sanitizeFilename(filename, 'unknown');
    let parseCheck: ParseabilityCheck | null = null;
    try {
      parseCheck = await checkParseability(base64Data, this.openPdfFromBase64.bind(this));
    } catch {
      // Non-fatal: Mistral OCR can still read PDFs pdfjs cannot open
    }

    if (parseCheck?.isParseable && parseCheck.confidence >= 0.8) {
      try {
        const direct = await this.extractTextFromBase64PDF(base64Data, filename, options);
        if (stripPageMarkers(direct.text ?? '').length >= 50) {
          const { result, provider } = await this.applyOcrPages(
            direct,
            () => Promise.resolve(base64Data),
            () => extractBase64WithMistralOCR(base64Data, filename, 'application/pdf', options)
          );
          return { ...result, stats: { ...result.stats, method: provider } };
        }
        console.log(
          '[OCRService] Direct extraction of %s yielded insufficient text, falling back to OCR',
          safeFilename
        );
      } catch (directError) {
        console.warn(
          '[OCRService] Direct PDF extraction failed for %s, falling back to OCR: %s',
          safeFilename,
          (directError as Error).message
        );
      }
    }

    try {
      return await extractBase64WithMistralOCR(base64Data, filename, 'application/pdf', options);
    } catch (mistralError) {
      console.warn(
        '[OCRService] Mistral OCR failed for %s: %s',
        safeFilename,
        (mistralError as Error).message
      );
    }

    if (await checkDocling()) {
      try {
        console.log('[OCRService] Using Docling (no page markers) for: %s', safeFilename);
        return await extractBase64Docling(base64Data, filename);
      } catch (doclingError) {
        console.warn(
          '[OCRService] Docling failed for %s: %s',
          safeFilename,
          (doclingError as Error).message
        );
      }
    }

    console.warn('[OCRService] Trying PDF.js as last resort for: %s', safeFilename);
    return this.extractTextFromBase64PDF(base64Data, filename, options);
  }

  /**
   * MIME types that can be directly decoded as UTF-8 text (no OCR needed).
   */
  static readonly TEXT_DECODABLE_MIMES = new Set([
    'text/plain',
    'text/markdown',
    'text/csv',
    'text/html',
    'text/xml',
    'text/javascript',
    'text/x-python',
    'text/yaml',
    'text/x-yaml',
    'application/json',
    'application/xml',
    'application/x-yaml',
    'text/typescript',
  ]);

  /**
   * File extensions that should be treated as text regardless of MIME type.
   * Browsers often misidentify code files (e.g. .ts → video/mp2t).
   */
  static readonly TEXT_DECODABLE_EXTENSIONS = new Set([
    '.ts',
    '.tsx',
    '.jsx',
    '.mjs',
    '.cjs',
    '.sh',
    '.bash',
    '.zsh',
    '.sql',
    '.toml',
    '.env',
    '.log',
    '.yml',
    '.yaml',
    '.md',
    '.mdx',
    '.css',
    '.less',
    '.scss',
    '.sass',
    '.rs',
    '.go',
    '.java',
    '.kt',
    '.rb',
    '.php',
    '.c',
    '.cpp',
    '.h',
    '.hpp',
  ]);

  /**
   * Check if a file should be decoded as UTF-8 text based on MIME type or extension.
   */
  private isTextDecodable(mimeType: string, filename: string): boolean {
    if (OCRService.TEXT_DECODABLE_MIMES.has(mimeType)) return true;
    const ext = filename.includes('.') ? `.${filename.split('.').pop()?.toLowerCase()}` : '';
    return OCRService.TEXT_DECODABLE_EXTENSIONS.has(ext);
  }

  /**
   * Extract text from any base64-encoded attachment.
   * Routes by MIME type:
   * - text-decodable (text/*, code, markdown, CSV, JSON, etc.) → direct UTF-8 decode
   * - PDFs (MIME type or `.pdf` name) with `pageMarkers` → `extractMarkedPdfFromBase64`
   *   (pdfjs / Mistral; Docling only when Mistral fails)
   * - all other documents → Docling (primary) → Mistral OCR (fallback) → PDF.js (PDF-only last resort)
   */
  async extractTextFromBase64(
    base64Data: string,
    filename: string,
    mimeType: string,
    options: PageMarkerOptions = {}
  ): Promise<ExtractionResult> {
    filename = sanitizeFilename(filename, 'attachment');
    if (this.isTextDecodable(mimeType, filename)) {
      const text = Buffer.from(base64Data, 'base64').toString('utf-8');
      return {
        text,
        pageCount: 1,
        method: 'direct',
        confidence: 1.0,
        stats: { pages: 1, successfulPages: 1, method: 'utf8-decode' },
      };
    }

    // Browser schicken PDFs gelegentlich als application/octet-stream.
    const isPdf = mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf');
    if (options.pageMarkers && isPdf) {
      return this.extractMarkedPdfFromBase64(base64Data, filename, options);
    }

    const safeFilename = sanitizeFilename(filename, 'unknown');

    // Try Docling first — self-hosted, no token cost
    const doclingReady = await checkDocling();
    if (doclingReady) {
      try {
        console.log(
          '[OCRService] Using Docling for base64 attachment: %s (%s)',
          safeFilename,
          mimeType
        );
        return await extractBase64Docling(base64Data, filename);
      } catch (doclingError) {
        console.warn(
          '[OCRService] Docling base64 failed for %s, falling back to Mistral OCR: %s',
          safeFilename,
          (doclingError as Error).message
        );
      }
    } else {
      console.log(
        '[OCRService] Docling unavailable, using Mistral OCR for: %s (%s)',
        safeFilename,
        mimeType
      );
    }

    // Fallback: Mistral OCR
    try {
      return await extractBase64WithMistralOCR(base64Data, filename, mimeType);
    } catch (mistralError) {
      // Last resort for PDFs: PDF.js (basic text extraction, no OCR)
      if (mimeType === 'application/pdf') {
        console.warn(
          '[OCRService] Mistral OCR failed for %s, trying PDF.js as last resort: %s',
          safeFilename,
          (mistralError as Error).message
        );
        return this.extractTextFromBase64PDF(base64Data, filename);
      }
      throw mistralError;
    }
  }

  /**
   * Apply markdown formatting to plain text
   */
  applyMarkdownFormatting(text: string): string {
    return formatMarkdown(text);
  }

  /**
   * Check if line is likely a heading
   */
  isLikelyHeading(line: string): boolean {
    return isLikelyHeading(line);
  }

  /**
   * Determine heading level (H1/H2/H3)
   */
  determineHeadingLevel(line: string, index: number, allLines: string[]): number {
    return determineHeadingLevel(line, index, allLines);
  }

  /**
   * Update document status in PostgreSQL
   */
  async updateDocumentStatus(documentId: string, status: string): Promise<void> {
    return await updateStatus(documentId, status, this.postgres);
  }

  /**
   * Update document with extraction results
   */
  async updateDocumentWithResults(
    documentId: string,
    text: string,
    pageCount: number,
    extractionInfo: Record<string, unknown>
  ): Promise<void> {
    return await updateResults(documentId, text, pageCount, extractionInfo, this.postgres);
  }

  /**
   * Generate and store embeddings for document text
   */
  async generateAndStoreEmbeddings(
    userId: string,
    documentId: string,
    text: string,
    metadata: ProcessingMetadata = {}
  ): Promise<EmbeddingGenerationResult> {
    return await generateEmbeddings(
      userId,
      documentId,
      text,
      metadata,
      smartChunkDocument,
      mistralEmbeddingService,
      this.qdrant,
      this.postgres,
      vectorConfig
    );
  }

  /**
   * Get all currently processing documents
   */
  getProcessingDocuments(): string[] {
    return Array.from(this.isProcessing.keys());
  }
}
