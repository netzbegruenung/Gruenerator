/**
 * Document validation utilities
 * Validates file sizes, page counts, and media types
 */

import { promises as fs } from 'fs';

import { ODT_MIME_TYPE } from './odtTableHeaders.js';

import type { DocumentLimits } from './types.js';

/**
 * Validate document limits before processing
 */
interface PdfDocument {
  numPages: number;
}

export async function validateDocumentLimits(
  filePath: string,
  fileExtension: string,
  openPdfDocument: (path: string) => Promise<PdfDocument>,
  maxPages: number = 1000
): Promise<DocumentLimits> {
  try {
    // Check file size (50MB limit for all files)
    const stats = await fs.stat(filePath);
    const fileSizeMB = stats.size / (1024 * 1024);
    const maxSizeMB = 50;

    if (fileSizeMB > maxSizeMB) {
      throw new Error(
        `Das Dokument ist zu groß. Maximale Dateigröße: ${maxSizeMB}MB. ` +
          `Deine Datei: ${fileSizeMB.toFixed(1)}MB.`
      );
    }

    // Check page count only for PDFs (1000 pages limit)
    if (fileExtension === '.pdf') {
      const pdfDoc = await openPdfDocument(filePath);
      const pageCount = pdfDoc.numPages;

      if (pageCount > maxPages) {
        throw new Error(
          `Das Dokument hat zu viele Seiten. Maximum: ${maxPages} Seiten. ` +
            `Dein Dokument: ${pageCount} Seiten.`
        );
      }

      console.log(
        `[OCRService] Document validation passed: ${pageCount} pages, ${fileSizeMB.toFixed(1)}MB`
      );
      return { pageCount, fileSizeMB };
    }

    console.log(`[OCRService] Document validation passed: ${fileSizeMB.toFixed(1)}MB`);
    return { fileSizeMB };
  } catch (error) {
    console.error(`[OCRService] Document validation failed:`, (error as Error).message);
    throw error;
  }
}

/**
 * Get media type for file extension
 */
export function getMediaType(ext: string): string {
  const e = (ext || '').toLowerCase();
  if (e === '.pdf') return 'application/pdf';
  if (e === '.png') return 'image/png';
  if (e === '.jpg' || e === '.jpeg') return 'image/jpeg';
  if (e === '.webp') return 'image/webp';
  if (e === '.avif') return 'image/avif';
  if (e === '.docx')
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (e === '.odt') return ODT_MIME_TYPE;
  if (e === '.pptx')
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (e === '.xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  // Legacy OLE2 Word. Mistral OCR accepts it under application/msword but rejects
  // the octet-stream fallback below with a 400 (code 3051, "Document content must
  // be a URL … or base64 encoded document") — measured against Wahlprüfstein .doc
  // files in a Wolke share, which failed on every full LV crawl until this line.
  if (e === '.doc') return 'application/msword';
  return 'application/octet-stream';
}
