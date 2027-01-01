import AdmZip from 'adm-zip';

export const ODT_MIME_TYPE = 'application/vnd.oasis.opendocument.text';

/** A ZIP bomb must not fill the worker; a larger file goes to OCR as it is. */
const MAX_CONTENT_XML_BYTES = 60 * 1024 * 1024;

/**
 * Mistral OCR silently drops every table row inside `<table:table-header-rows>`
 * (measured 23.12.2026, #6908): the numbers arrive without their column names.
 * Without the wrapper the same rows are read as ordinary ones.
 */
export function keepOdtTableHeaders(buffer: Buffer): Buffer {
  try {
    // `noSort`: ODF needs `mimetype` as the first entry, otherwise Mistral takes
    // the file for a plain ZIP and answers 400.
    const zip = new AdmZip(buffer, { noSort: true });
    const entry = zip.getEntry('content.xml');
    if (!entry || entry.header.size > MAX_CONTENT_XML_BYTES) return buffer;
    const xml = entry.getData().toString('utf-8');
    const unwrapped = xml.replace(/<\/?table:table-header-rows\b[^>]*>/g, '');
    if (unwrapped === xml) return buffer;
    zip.updateFile(entry, Buffer.from(unwrapped, 'utf-8'));
    return zip.toBuffer();
  } catch {
    // Not a readable ZIP: OCR reports that better than we could here.
    return buffer;
  }
}
