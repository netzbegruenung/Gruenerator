/**
 * Text einer Ablage-Datei für die Stichwortsuche — OHNE Texterkennung.
 *
 * `extractTextFromFile` schickt DOCX, PPTX und Scans an Mistral OCR; das wird
 * je Seite bezahlt und ist für EINE gelesene Datei richtig, für eine Suche
 * über fünfzig Dateien bei jeder Frage nicht. Hier wird nur gelesen, was
 * ohnehin als Text in der Datei steht: die Textschicht eines PDFs (PDF.js),
 * das XML in Office- und OpenDocument-Dateien, Tabellen und Textdateien.
 * Was nur über OCR Text hätte (Scans, Bilder), meldet `needs_ocr` statt
 * Text — die Suche sagt das der Person, statt still nichts zu finden.
 */
import path from 'path';

import { resolveDocumentUploadFormat } from '@gruenerator/contracts';
import AdmZip from 'adm-zip';

import { spreadsheetToMarkdown } from '../document-services/DocumentProcessingService/spreadsheetText.js';
import { getPdfJs } from '../OcrService/pdfOperations.js';

export type SearchableText =
  | { kind: 'text'; text: string }
  | { kind: 'needs_ocr' }
  | { kind: 'unsupported' }
  | { kind: 'unreadable' };

/** Teile eines ZIP-Containers, die den Fließtext tragen. */
const ZIP_TEXT_PARTS: Record<string, RegExp> = {
  '.docx': /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/,
  '.pptx': /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/,
  '.odt': /^content\.xml$/,
  '.odp': /^content\.xml$/,
};

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.avif', '.gif', '.webp', '.heic']);

/** Entpackt höchstens so viel — eine ZIP-Bombe soll keinen Worker füllen. */
const MAX_UNZIPPED_BYTES = 60 * 1024 * 1024;
/** Mehr Seiten liest die Suche aus einem PDF nicht. */
const MAX_PDF_PAGES = 300;
/** Unter so vielen Zeichen gilt ein PDF als Scan ohne Textschicht. */
const MIN_PDF_TEXT_CHARS = 50;

/** Kann die Suche aus dieser Datei ohne OCR Text gewinnen? (Nur nach Name.) */
export function isSearchableName(name: string): boolean {
  const ext = path.extname(name).toLowerCase();
  if (ext in ZIP_TEXT_PARTS) return true;
  const format = resolveDocumentUploadFormat(name);
  return format !== null && !IMAGE_EXTENSIONS.has(ext);
}

export function needsOcrByName(name: string): boolean {
  return IMAGE_EXTENSIONS.has(path.extname(name).toLowerCase());
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Bis nichts mehr fällt: ein Durchgang ließe aus `<<b>w:t>` wieder `<w:t>` stehen. */
function stripTags(xml: string): string {
  let prev: string;
  let out = xml;
  do {
    prev = out;
    out = out.replace(/<[^>]*>/g, '');
  } while (out !== prev);
  return out;
}

/** Office-XML → Text: Absätze bleiben Zeilen, alles andere fällt weg. */
export function xmlToText(xml: string): string {
  return decodeEntities(
    stripTags(
      xml
        .replace(/<(w:tab|text:tab|text:s)\b[^>]*\/>/g, ' ')
        .replace(/<\/(w:p|a:p|text:p|text:h)>/g, '\n')
        .replace(/<(w:br|a:br|text:line-break)\b[^>]*\/>/g, '\n')
    )
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function zipText(buffer: Buffer, parts: RegExp): string {
  const zip = new AdmZip(buffer);
  const entries = zip
    .getEntries()
    .filter((e) => parts.test(e.entryName))
    // slide10 nach slide9, nicht nach slide1.
    .sort((a, b) => a.entryName.localeCompare(b.entryName, 'en', { numeric: true }));
  let budget = MAX_UNZIPPED_BYTES;
  const texts: string[] = [];
  for (const entry of entries) {
    budget -= entry.header.size;
    if (budget < 0) break;
    texts.push(xmlToText(entry.getData().toString('utf-8')));
  }
  return texts.filter(Boolean).join('\n\n');
}

async function pdfText(buffer: Buffer): Promise<string> {
  const pdfjs = await getPdfJs();
  // pdf.js übernimmt den Puffer, darum eine Kopie. Aufgeräumt wird über den
  // Ladeauftrag: das Dokument selbst hat seit pdf.js 6 kein `destroy` mehr.
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength).slice(),
    useSystemFonts: true,
  });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PDF_PAGES); i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
    }
    return pages.join('\n\n');
  } finally {
    await task.destroy();
  }
}

export async function searchableText(name: string, buffer: Buffer): Promise<SearchableText> {
  const ext = path.extname(name).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return { kind: 'needs_ocr' };
  try {
    const zipParts = ZIP_TEXT_PARTS[ext];
    if (zipParts) return { kind: 'text', text: zipText(buffer, zipParts) };

    const format = resolveDocumentUploadFormat(name);
    if (!format) return { kind: 'unsupported' };
    if (format.kind === 'table') {
      return { kind: 'text', text: spreadsheetToMarkdown(buffer, format.extension) };
    }
    if (format.kind === 'text') return { kind: 'text', text: buffer.toString('utf-8') };
    if (format.extension === '.pdf') {
      const text = await pdfText(buffer);
      return text.replace(/\s/g, '').length < MIN_PDF_TEXT_CHARS
        ? { kind: 'needs_ocr' }
        : { kind: 'text', text };
    }
    return { kind: 'unsupported' };
  } catch {
    return { kind: 'unreadable' };
  }
}
