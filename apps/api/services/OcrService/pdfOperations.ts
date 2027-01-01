/**
 * PDF operations using PDF.js
 * Handles PDF text extraction, parseability checking, and page-by-page processing
 */

import { joinPagesWithMarkers, type PageMarkerOptions } from './pageMarkers.js';
import { pageHasTable } from './tableDetection.js';
import { applyMarkdownFormatting } from './textFormatting.js';
import { joinPdfTextItems, type PdfTextItem } from './textItemJoin.js';

import type {
  PDFInfo,
  ParseabilityCheck,
  ExtractionResult,
  PageExtractionResult,
} from './types.js';
import type * as PdfJs from 'pdfjs-dist/legacy/build/pdf.mjs';

/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- pdfjs-dist's legacy build ships no type declarations */

export type PdfJsModule = typeof PdfJs;

/**
 * Lazy load PDF.js to avoid memory overhead
 */
export async function getPdfJs(): Promise<PdfJsModule> {
  try {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    return pdfjsLib;
  } catch (error) {
    console.error('[OcrService] Failed to load PDF.js:', (error as Error).message);
    throw new Error('PDF.js library could not be loaded');
  }
}

/**
 * Open PDF document with PDF.js
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function openPdfDocument(pdfPath: string, pdfjsLib: any): Promise<any> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- pdfjs-dist untyped
    const loadingTask = pdfjsLib.getDocument({ url: pdfPath, useSystemFonts: true });
    const pdfDoc = await loadingTask.promise;
    return pdfDoc;
  } catch (error) {
    console.error(`[OcrService] Failed to open PDF document:`, (error as Error).message);
    throw error;
  }
}

const MAX_PDF_BYTES = 100 * 1024 * 1024;

/**
 * Open a base64-encoded PDF with PDF.js. Decodes fresh bytes on every call —
 * pdfjs may take ownership of the buffer it is handed.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function openPdfFromBase64(base64Data: string, pdfjsLib: any): Promise<any> {
  if (base64Data.length > Math.ceil((MAX_PDF_BYTES * 4) / 3)) {
    throw new Error('PDF exceeds maximum allowed size');
  }
  const buf = Buffer.from(base64Data, 'base64');
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- pdfjs-dist untyped
  const loadingTask = pdfjsLib.getDocument({ data: bytes, useSystemFonts: true });
  return await loadingTask.promise;
}

/**
 * Get PDF information (page count)
 */
export async function getPDFInfo(
  pdfPath: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getPdfJsFn: () => Promise<any>
): Promise<PDFInfo> {
  const pdfjsLib = await getPdfJsFn();
  const pdfDoc = await openPdfDocument(pdfPath, pdfjsLib);
  const pageCount = pdfDoc.numPages;

  return { pageCount };
}

/**
 * Check if PDF text can be extracted directly (sample 3 pages).
 * `source` is whatever `openPdfDocumentFn` opens — a path or base64 data.
 */
export async function canExtractTextDirectly(
  source: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  openPdfDocumentFn: (source: string) => Promise<any>
): Promise<ParseabilityCheck> {
  const startTime = Date.now();

  try {
    const pdfDoc = await openPdfDocumentFn(source);
    const totalPages = pdfDoc.numPages as number;

    // Sample 3 pages: first, middle, last
    const pagesToSample = Math.min(3, totalPages);
    const sampleIndices = [1, Math.ceil(totalPages / 2), totalPages].slice(0, pagesToSample);

    let totalText = '';
    let pagesWithText = 0;

    for (const pageNum of sampleIndices) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- pdfjs-dist untyped
        const page = await pdfDoc.getPage(pageNum);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- pdfjs-dist untyped
        const textContent = await page.getTextContent();
        const textItems = textContent.items as PdfTextItem[];
        const pageText = joinPdfTextItems(textItems);

        if (pageText.length > 10) {
          pagesWithText++;
          totalText += pageText + ' ';
        }
      } catch (error) {
        console.warn(
          `[OcrService] Failed to extract text from page ${pageNum}:`,
          (error as Error).message
        );
      }
    }

    const pageSuccessRate = pagesWithText / pagesToSample;
    const textDensity = totalText.length / pagesToSample;
    const isParseable = pageSuccessRate >= 0.66 && textDensity > 50;
    const confidence = Math.min((pageSuccessRate * textDensity) / 100, 1.0);

    const processingTimeMs = Date.now() - startTime;

    console.log(
      `[OcrService] Parseability check: ${isParseable ? 'PARSEABLE' : 'NOT PARSEABLE'} ` +
        `(${pagesWithText}/${pagesToSample} pages, ${textDensity.toFixed(0)} chars/page, ${(confidence * 100).toFixed(0)}% confidence)`
    );

    return {
      isParseable,
      confidence,
      sampleText: totalText.slice(0, 500),
      stats: {
        totalPages,
        sampledPages: pagesToSample,
        pagesWithText,
        textDensity,
        pageSuccessRate,
        processingTimeMs,
      },
    };
  } catch (error) {
    console.error('[OcrService] Parseability check failed:', (error as Error).message);
    return {
      isParseable: false,
      confidence: 0,
      sampleText: '',
      stats: {
        error: (error as Error).message,
        processingTimeMs: Date.now() - startTime,
      },
    };
  }
}

/**
 * Extract text directly from PDF using PDF.js
 */
export async function extractTextDirectlyFromPDF(
  pdfPath: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  openPdfDocumentFn: (path: string) => Promise<any>,
  applyMarkdownFormattingFn: (text: string) => string,
  maxPages: number = 1000,
  options: PageMarkerOptions = {}
): Promise<ExtractionResult> {
  const startTime = Date.now();

  try {
    const pdfDoc = await openPdfDocumentFn(pdfPath);
    const totalPages = Math.min(pdfDoc.numPages as number, maxPages);

    console.log(`[OcrService] Extracting text from ${totalPages} pages using PDF.js...`);

    // Process pages in batches of 10
    const batchSize = 10;
    const allPageTexts: string[] = [];
    const numberedPages: Array<{ page: number; text: string }> = [];
    const tablePages: number[] = [];
    const textlessPages: number[] = [];
    let successfulPages = 0;

    for (let batchStart = 1; batchStart <= totalPages; batchStart += batchSize) {
      const batchEnd = Math.min(batchStart + batchSize - 1, totalPages);
      const batchPromises: Promise<PageExtractionResult>[] = [];

      for (let pageNum = batchStart; pageNum <= batchEnd; pageNum++) {
        batchPromises.push(
          extractPageTextDirectly(
            pdfDoc,
            pageNum,
            applyMarkdownFormattingFn,
            options.pageMarkers === true
          )
        );
      }

      // Wait for batch to complete
      const batchResults = await Promise.allSettled(batchPromises);

      for (const [offset, result] of batchResults.entries()) {
        if (result.status === 'rejected' || !result.value.text.trim()) {
          textlessPages.push(batchStart + offset);
        }
        if (result.status === 'fulfilled' && result.value.success) {
          allPageTexts.push(result.value.text);
          numberedPages.push({ page: batchStart + offset, text: result.value.text });
          if (result.value.hasTable) tablePages.push(batchStart + offset);
          successfulPages++;
        } else if (result.status === 'rejected') {
          console.warn(`[OcrService] Page extraction failed:`, result.reason);
        }
      }

      console.log(
        `[OcrService] Processed pages ${batchStart}-${batchEnd} (${successfulPages}/${batchEnd} successful)`
      );
    }

    const fullText = options.pageMarkers
      ? joinPagesWithMarkers(numberedPages)
      : allPageTexts.join('\n\n');
    const processingTimeMs = Date.now() - startTime;

    console.log(
      `[OcrService] PDF.js extraction completed: ${successfulPages}/${totalPages} pages, ${fullText.length} characters in ${processingTimeMs}ms`
    );

    return {
      text: fullText,
      pageCount: totalPages,
      method: 'pdfjs-dist',
      confidence: successfulPages / totalPages,
      stats: {
        pages: totalPages,
        successfulPages,
        processingTimeMs,
      },
      ...(options.pageMarkers && { tablePages, textlessPages }),
    };
  } catch (error) {
    console.error('[OcrService] PDF.js extraction failed:', (error as Error).message);
    throw error;
  }
}

/**
 * Extract text from a single PDF page
 */
export async function extractPageTextDirectly(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfDoc: any,
  pageNum: number,
  applyMarkdownFormattingFn: (text: string) => string,
  detectTables = false
): Promise<PageExtractionResult> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- pdfjs-dist untyped
    const page = await pdfDoc.getPage(pageNum);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- pdfjs-dist untyped
    const textContent = await page.getTextContent();

    // Extract text items with proper spacing
    const items = textContent.items as PdfTextItem[];
    const rawText = joinPdfTextItems(items);

    // Apply markdown formatting
    const formattedText = applyMarkdownFormattingFn(rawText);

    return {
      success: true,
      text: formattedText,
      ...(detectTables && { hasTable: pageHasTable(items) }),
    };
  } catch (error) {
    return {
      success: false,
      text: '',
      error: (error as Error).message,
    };
  }
}

/**
 * Extract text from base64-encoded PDF
 * Used for privacy mode or when PDF is provided as data URL
 */
export async function extractTextFromBase64PDF(
  base64Data: string,
  filename: string = 'document.pdf',
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getPdfJsFn: () => Promise<any>,
  options: PageMarkerOptions = {}
): Promise<ExtractionResult> {
  const startTime = Date.now();

  try {
    console.log(`[OcrService] Extracting text from base64 PDF: ${filename}`);

    const pdfjsLib = await getPdfJsFn();
    const pdfDoc = await openPdfFromBase64(base64Data, pdfjsLib);
    const totalPages = pdfDoc.numPages;

    // Extract text from all pages
    const allPageTexts: string[] = [];
    const numberedPages: Array<{ page: number; text: string }> = [];
    const tablePages: number[] = [];
    const textlessPages: number[] = [];
    let successfulPages = 0;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- pdfjs-dist untyped
        const page = await pdfDoc.getPage(pageNum);
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- pdfjs-dist untyped
        const textContent = await page.getTextContent();
        const textItems = textContent.items as PdfTextItem[];
        const pageText = joinPdfTextItems(textItems);

        if (pageText) {
          const formatted = applyMarkdownFormatting(pageText);
          allPageTexts.push(formatted);
          numberedPages.push({ page: pageNum, text: formatted });
          const continuesTable = tablePages.at(-1) === pageNum - 1;
          if (options.pageMarkers && pageHasTable(textItems, { continuesTable })) {
            tablePages.push(pageNum);
          }
          successfulPages++;
        } else {
          textlessPages.push(pageNum);
        }
      } catch (error) {
        textlessPages.push(pageNum);
        console.warn(
          `[OcrService] Failed to extract text from page ${pageNum}:`,
          (error as Error).message
        );
      }
    }

    const fullText = options.pageMarkers
      ? joinPagesWithMarkers(numberedPages)
      : allPageTexts.join('\n\n');
    const processingTimeMs = Date.now() - startTime;

    console.log(
      `[OcrService] Base64 PDF extraction completed: ${successfulPages}/${totalPages} pages, ${fullText.length} characters`
    );

    return {
      text: fullText,
      pageCount: totalPages,
      method: 'pdfjs-dist',
      confidence: successfulPages / totalPages,
      stats: {
        pages: totalPages,
        successfulPages,
        processingTimeMs,
      },
      ...(options.pageMarkers && { tablePages, textlessPages }),
    };
  } catch (error) {
    console.error('[OcrService] Base64 PDF extraction failed:', (error as Error).message);
    throw error;
  }
}
