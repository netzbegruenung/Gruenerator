/**
 * Upload normalisation for the PDF-Editor. All later code (detectFields, the
 * client's page frame, `renderEditedPdf`) works in ONE frame: the MediaBox,
 * which here is the intersection of MediaBox and the effective CropBox. The
 * CropBox is set explicitly to the same rectangle and Trim/Bleed/ArtBox are
 * dropped, so no consumer has to resolve inheritance or pick a box. Rotation
 * stays the page's own /Rotate and is applied absolutely by the renderer.
 */
import { EncryptedPDFError, PDFDocument, PDFName, PDFRef } from '@cantoo/pdf-lib';

export const MAX_PDF_PAGES = 500;

export type PdfUploadErrorCode = 'encrypted' | 'unreadable' | 'too_many_pages';

export class PdfUploadError extends Error {
  constructor(readonly code: PdfUploadErrorCode) {
    super(code);
  }
}

export type NormalizedPage = { width: number; height: number; rotation: 0 | 90 | 180 | 270 };

function snapRotation(angle: number): 0 | 90 | 180 | 270 {
  const turns = ((Math.round(angle / 90) % 4) + 4) % 4;
  return (turns * 90) as 0 | 90 | 180 | 270;
}

/**
 * Owner-password-only PDFs (common for authority forms: printing allowed, editing locked)
 * open with the empty user password. A plain `load` rejects every encrypted file, so retry
 * with `password: ''`; a file that needs a real user password throws 'NEEDS PASSWORD' there.
 * The decrypted document still points at the old /Encrypt dictionary: drop it, or the saved
 * bytes would be flagged as encrypted again (verified with pdf-lib 2.11).
 */
async function loadDecrypted(input: Buffer): Promise<PDFDocument> {
  const encryptRef = (
    await PDFDocument.load(input, { ignoreEncryption: true, updateMetadata: false })
  ).context.trailerInfo.Encrypt;
  const doc = await PDFDocument.load(input, { password: '', updateMetadata: false });
  if (encryptRef instanceof PDFRef) doc.context.delete(encryptRef);
  return doc;
}

export async function normalizePdf(
  input: Buffer
): Promise<{ bytes: Buffer; pages: NormalizedPage[] }> {
  let doc: PDFDocument;
  try {
    try {
      doc = await PDFDocument.load(input, { updateMetadata: false });
    } catch (error) {
      if (!(error instanceof EncryptedPDFError)) throw error;
      doc = await loadDecrypted(input);
    }
  } catch (error) {
    const needsPassword =
      error instanceof EncryptedPDFError || /NEEDS PASSWORD/i.test(String(error));
    throw new PdfUploadError(needsPassword ? 'encrypted' : 'unreadable');
  }

  const pdfPages = doc.getPages();
  if (pdfPages.length === 0) throw new PdfUploadError('unreadable');
  if (pdfPages.length > MAX_PDF_PAGES) throw new PdfUploadError('too_many_pages');

  const pages: NormalizedPage[] = [];
  for (const page of pdfPages) {
    const media = page.getMediaBox();
    const crop = page.getCropBox();
    const x0 = Math.max(media.x, crop.x);
    const y0 = Math.max(media.y, crop.y);
    const x1 = Math.min(media.x + media.width, crop.x + crop.width);
    const y1 = Math.min(media.y + media.height, crop.y + crop.height);
    // A crop box that misses the media box entirely is malformed: keep the media box.
    const box =
      x1 > x0 && y1 > y0
        ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
        : { x: media.x, y: media.y, width: media.width, height: media.height };
    if (!(box.width > 0 && box.height > 0)) throw new PdfUploadError('unreadable');

    page.setMediaBox(box.x, box.y, box.width, box.height);
    page.setCropBox(box.x, box.y, box.width, box.height);
    for (const name of ['TrimBox', 'BleedBox', 'ArtBox']) page.node.delete(PDFName.of(name));

    pages.push({
      width: box.width,
      height: box.height,
      rotation: snapRotation(page.getRotation().angle),
    });
  }

  return { bytes: Buffer.from(await doc.save()), pages };
}
