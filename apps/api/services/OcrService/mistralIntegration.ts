/**
 * Mistral OCR API integration
 * Uses Mistral Document AI OCR via the `mistral-ocr-latest` alias — bewusst
 * ungepinnt, neue OCR-Versionen kommen ohne Code-Änderung an.
 *
 * Two entry points:
 * - extractTextWithMistralOCR(filePath) — reads file from disk
 * - extractBase64WithMistralOCR(base64, filename, mimeType) — accepts base64 directly (chat attachments)
 *
 * KEIN `tableFormat`. Die Antwort trägt Tabellen sonst NICHT im Markdown,
 * sondern als eigenes Asset in `page.tables[]` — im Markdown bleibt nur ein
 * Verweis `[tbl-0.html](tbl-0.html)`. Wir lesen aber ausschliesslich
 * `page.markdown`, also fiel jede Tabelle still unter den Tisch. Gemessen am
 * 24.08.2026 an einer Seite mit der Löschfristen-Tabelle: mit der Option 202
 * Zeichen und keine einzige Zelle, ohne sie 632 Zeichen mit der vollständigen
 * Tabelle als Markdown.
 *
 * Sie kam am 01.03.2026 herein („for OCR 3's improved table extraction") und
 * hat das Gegenteil bewirkt, weil der Leser nie nachgezogen wurde. Wer sie
 * wiederhaben will, muss zuerst `page.tables` einlesen und an der Stelle des
 * Verweises einsetzen — vorher ist sie ein stiller Datenverlust.
 */

import { promises as fs } from 'fs';
import path from 'path';

import { sanitizeFilename } from '../../utils/validation/security.js';
import { recordOperation } from '../usage/UsageTrackingService.js';

import { NoTextExtractedError } from './errors.js';
import { keepOdtTableHeaders, ODT_MIME_TYPE } from './odtTableHeaders.js';
import { joinPagesWithMarkers, type PageMarkerOptions } from './pageMarkers.js';

import type { ExtractionResult } from './types.js';
import type { Mistral } from '@mistralai/mistralai';
import type {
  DocumentURLChunk,
  ImageURLChunk,
  OCRPageObject,
} from '@mistralai/mistralai/models/components/index.js';

const MISTRAL_OCR_MODEL = 'mistral-ocr-latest';

export interface MistralOcrOptions extends PageMarkerOptions {
  /** Kopfzeilen aus dem Text nehmen. Aus: sie bleiben Teil des Seitentexts. */
  extractHeader?: boolean;
  /** Fußzeilen aus dem Text nehmen. Aus: sie bleiben Teil des Seitentexts. */
  extractFooter?: boolean;
}

/**
 * Für DOCX/PPTX lehnt die API `includeImageBase64: false` allein mit 400 ab
 * („For .docx files, extracted images can only be returned in base64 … try
 * setting `image_limit=0`"); jeder solche Upload und Chat-Anhang scheiterte.
 * Gemessen am 10.12.2026: mit `imageLimit: 0` kommt der Text vollständig.
 * Nur hier gesetzt: bei Bildern ohne Text fiele sonst die Bild-Markierung weg,
 * der Text würde leer und der Upload schlüge fehl.
 */
const OFFICE_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

function ocrRequestOptions(options: MistralOcrOptions, mimeType: string) {
  return {
    includeImageBase64: false,
    ...(OFFICE_MIME_TYPES.has(mimeType) ? { imageLimit: 0 } : {}),
    confidenceScoresGranularity: 'page',
    extractHeader: options.extractHeader ?? false,
    extractFooter: options.extractFooter ?? false,
  } as const;
}

/** Mittel der Seitenkonfidenzen; null, wenn die API keine geliefert hat. */
function averagePageConfidence(
  pages: ReadonlyArray<Pick<OCRPageObject, 'confidenceScores'>>
): number | null {
  const scores = pages.flatMap((p) =>
    p.confidenceScores ? [p.confidenceScores.averagePageConfidenceScore] : []
  );
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
}

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.tiff',
  '.bmp',
  '.heic',
  '.heif',
]);

/** Books the pages Mistral billed for one OCR call. */
function recordOcrPages(response: { usageInfo?: { pagesProcessed?: number } | undefined }): void {
  recordOperation({
    unit: 'ocr_pages',
    provider: 'mistral',
    model: MISTRAL_OCR_MODEL,
    count: response.usageInfo?.pagesProcessed ?? 0,
  });
}

/**
 * Mit `pageMarkers` trägt jede Seite ihre Nummer aus `page.index` — nicht
 * ihre Position unter den nicht-leeren Seiten, sonst rückte nach einer leeren
 * Seite jede weitere um eins nach vorn.
 */
function joinOcrPages(
  pages: ReadonlyArray<{ index: number; markdown: string }>,
  options: PageMarkerOptions
): string {
  if (options.pageMarkers) {
    return joinPagesWithMarkers(pages.map((p) => ({ page: p.index + 1, text: p.markdown })));
  }
  return pages
    .map((page) => page.markdown)
    .filter((text) => text.trim())
    .join('\n\n---\n\n');
}

/**
 * Extract text from document using Mistral OCR API
 */
export async function extractTextWithMistralOCR(
  filePath: string,
  getMediaTypeFn: (ext: string) => string,
  options: MistralOcrOptions = {}
): Promise<ExtractionResult> {
  const startTime = Date.now();

  try {
    console.log(`[OcrService] Starting Mistral OCR extraction for: ${filePath}`);

    const mod = await import('../ai/mistralClient.js');
    const mistralClient: Mistral = mod.default || mod;

    const fileExtension = path.extname(filePath).toLowerCase();
    const mediaType = getMediaTypeFn(fileExtension);
    const rawBuffer = await fs.readFile(filePath);
    const fileBuffer = mediaType === ODT_MIME_TYPE ? keepOdtTableHeaders(rawBuffer) : rawBuffer;
    const base64Data = fileBuffer.toString('base64');

    console.log(
      `[OcrService] Processing with Mistral OCR (${(fileBuffer.length / 1024).toFixed(1)}KB, ${mediaType})`
    );

    const dataUri = `data:${mediaType};base64,${base64Data}`;

    const document: ImageURLChunk | DocumentURLChunk = IMAGE_EXTENSIONS.has(fileExtension)
      ? ({ type: 'image_url', imageUrl: dataUri } satisfies ImageURLChunk)
      : ({ type: 'document_url', documentUrl: dataUri } satisfies DocumentURLChunk);

    const ocrResponse = await mistralClient.ocr.process({
      model: MISTRAL_OCR_MODEL,
      document,
      ...ocrRequestOptions(options, mediaType),
    });

    if (!ocrResponse.pages || ocrResponse.pages.length === 0) {
      throw new Error('No pages returned from Mistral OCR');
    }

    const allText = joinOcrPages(ocrResponse.pages, options);

    if (!allText.trim()) {
      throw new NoTextExtractedError();
    }

    const confidence = averagePageConfidence(ocrResponse.pages);
    recordOcrPages(ocrResponse);

    const processingTimeMs = Date.now() - startTime;
    console.log(
      `[OcrService] Mistral OCR completed in ${processingTimeMs}ms: ${ocrResponse.pages.length} pages, ${allText.length} characters`
    );

    return {
      text: allText.trim(),
      pageCount: ocrResponse.pages.length,
      method: 'mistral-ocr',
      ...(confidence !== null && { confidence }),
      stats: {
        pages: ocrResponse.pages.length,
        successfulPages: ocrResponse.usageInfo.pagesProcessed,
        method: ocrResponse.model || MISTRAL_OCR_MODEL,
      },
    };
  } catch (error) {
    if (error instanceof NoTextExtractedError) throw error;
    const errorMessage = (error as Error).message;
    console.error('[OcrService] Mistral OCR failed:', errorMessage);
    // `cause` trägt den HTTP-Status — daran erkennt der Ingest-Worker einen
    // Ausfall, den er später wiederholt (`ingestRetry.ts`).
    throw new Error(`Mistral OCR extraction failed: ${errorMessage}`, { cause: error });
  }
}

const IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/tiff',
  'image/bmp',
  'image/heic',
  'image/heif',
]);

/**
 * Extract text from base64-encoded document using Mistral OCR API.
 * Accepts the base64 data directly (no file system read needed).
 * Used by the chat attachment pipeline where files arrive as base64.
 */
export async function extractBase64WithMistralOCR(
  base64Data: string,
  filename: string,
  mimeType: string,
  options: MistralOcrOptions = {}
): Promise<ExtractionResult> {
  filename = sanitizeFilename(filename, 'document');
  const startTime = Date.now();

  try {
    const sizeKB = (Math.ceil((base64Data.length * 3) / 4) / 1024).toFixed(1);
    console.log(
      `[OcrService] Starting Mistral OCR base64 extraction for: ${filename} (~${sizeKB}KB, ${mimeType})`
    );

    const mod = await import('../ai/mistralClient.js');
    const mistralClient: Mistral = mod.default || mod;

    const payload =
      mimeType === ODT_MIME_TYPE
        ? keepOdtTableHeaders(Buffer.from(base64Data, 'base64')).toString('base64')
        : base64Data;
    const dataUri = `data:${mimeType};base64,${payload}`;

    const document: ImageURLChunk | DocumentURLChunk = IMAGE_MIME_TYPES.has(mimeType)
      ? ({ type: 'image_url', imageUrl: dataUri } satisfies ImageURLChunk)
      : ({ type: 'document_url', documentUrl: dataUri } satisfies DocumentURLChunk);

    const ocrResponse = await mistralClient.ocr.process({
      model: MISTRAL_OCR_MODEL,
      document,
      ...ocrRequestOptions(options, mimeType),
    });

    if (!ocrResponse.pages || ocrResponse.pages.length === 0) {
      throw new Error('No pages returned from Mistral OCR');
    }

    const allText = joinOcrPages(ocrResponse.pages, options);

    if (!allText.trim()) {
      throw new NoTextExtractedError();
    }

    const confidence = averagePageConfidence(ocrResponse.pages);
    recordOcrPages(ocrResponse);

    const processingTimeMs = Date.now() - startTime;
    console.log(
      `[OcrService] Mistral OCR base64 completed in ${processingTimeMs}ms: ${ocrResponse.pages.length} pages, ${allText.length} characters`
    );

    return {
      text: allText.trim(),
      pageCount: ocrResponse.pages.length,
      method: 'mistral-ocr',
      ...(confidence !== null && { confidence }),
      stats: {
        pages: ocrResponse.pages.length,
        successfulPages: ocrResponse.usageInfo.pagesProcessed,
        method: ocrResponse.model || MISTRAL_OCR_MODEL,
      },
    };
  } catch (error) {
    if (error instanceof NoTextExtractedError) throw error;
    const errorMessage = (error as Error).message;
    const safeFilename = sanitizeFilename(filename, 'unknown');
    console.error('[OcrService] Mistral OCR base64 failed for %s: %s', safeFilename, errorMessage);
    // `cause` trägt den HTTP-Status — daran erkennt der Ingest-Worker einen
    // Ausfall, den er später wiederholt (`ingestRetry.ts`).
    throw new Error(`Mistral OCR extraction failed: ${errorMessage}`, { cause: error });
  }
}

/**
 * Für eine leere Seite erfindet Mistral OCR eine leere Liste von 1 bis 1000
 * („1.   2.   3. …"), mit Konfidenz 0,99 (gemessen am 29.12.2026, auch für
 * weisse Scans). Erkennbar ist sie nur daran, dass die Seite lückenlos ab 1
 * zählt und sonst nichts trägt. Die Schwelle liegt weit über jeder echten
 * Liste, von der nur die Nummern lesbar sind.
 */
function isBlankPageCount(markdown: string): boolean {
  const tokens = markdown.trim().split(/\s+/);
  return tokens.length >= 100 && tokens.every((token, i) => token === `${i + 1}.`);
}

/**
 * Liest nur ausgewählte Seiten einer PDF mit Mistral OCR — für Seiten ohne
 * Textschicht und für Tabellenseiten, deren pdfjs-Text die Spalten verliert. `pages` ist 1-basiert wie die
 * Seitenmarken; die API zählt ab 0 und gibt in `page.index` die Seite im
 * Dokument zurück, nicht die Position in der Auswahl (live geprüft am
 * 24.09.2026: `pages: [2, 3]` → `index` 2 und 3). Abgerechnet werden nur die
 * angefragten Seiten.
 */
export async function extractPagesWithMistralOCR(
  base64Data: string,
  mimeType: string,
  pages: readonly number[]
): Promise<Map<number, string>> {
  const mod = await import('../ai/mistralClient.js');
  const mistralClient: Mistral = mod.default || mod;

  const ocrResponse = await mistralClient.ocr.process({
    model: MISTRAL_OCR_MODEL,
    document: {
      type: 'document_url',
      documentUrl: `data:${mimeType};base64,${base64Data}`,
    } satisfies DocumentURLChunk,
    includeImageBase64: false,
    pages: pages.map((p) => p - 1),
  });

  recordOcrPages(ocrResponse);

  return new Map(
    (ocrResponse.pages ?? []).map((p) => [
      p.index + 1,
      isBlankPageCount(p.markdown) ? '' : p.markdown,
    ])
  );
}
