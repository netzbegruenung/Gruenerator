import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { normalizePdf, PdfUploadError } from './normalizePdf.js';

async function encryptedPdf(userPassword: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([200, 300]).drawText('Hallo Welt', { x: 10, y: 100, font });
  doc.getForm().createTextField('feld').addToPage(doc.getPage(0), {
    x: 10,
    y: 10,
    width: 100,
    height: 20,
  });
  doc.encrypt({ ownerPassword: 'owner', userPassword, permissions: { modifying: false } });
  return Buffer.from(await doc.save());
}

describe('normalizePdf encryption', () => {
  it('opens an owner-password-only PDF and returns bytes that are no longer encrypted', async () => {
    const { bytes, pages } = await normalizePdf(await encryptedPdf(''));
    expect(pages).toEqual([{ width: 200, height: 300, rotation: 0 }]);
    const reloaded = await PDFDocument.load(bytes);
    expect(reloaded.isEncrypted).toBe(false);
    expect(reloaded.getForm().getFields()).toHaveLength(1);

    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const page = await (
      await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise
    ).getPage(1);
    const text = (await page.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('');
    expect(text).toContain('Hallo Welt');
  });

  it('still rejects a PDF that needs a user password as encrypted', async () => {
    await expect(normalizePdf(await encryptedPdf('geheim'))).rejects.toMatchObject({
      code: 'encrypted',
    });
    await expect(normalizePdf(await encryptedPdf('geheim'))).rejects.toBeInstanceOf(PdfUploadError);
  });

  it('reports garbage as unreadable', async () => {
    await expect(normalizePdf(Buffer.from('not a pdf'))).rejects.toMatchObject({
      code: 'unreadable',
    });
  });
});
