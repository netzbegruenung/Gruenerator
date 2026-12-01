import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, StandardFonts, degrees } from '@cantoo/pdf-lib';
import { createCanvas } from '@napi-rs/canvas';

import { redactPage } from './redactPages.js';

async function buildPdf(opts: { form?: boolean; rotate?: number } = {}): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([400, 300]);
  page.drawText('GEHEIM 4711', { x: 50, y: 200, size: 24, font });
  if (opts.form) {
    const field = pdf.getForm().createTextField('secret');
    field.setText('FORMWERT');
    field.addToPage(page, { x: 50, y: 100, width: 200, height: 24 });
  }
  if (opts.rotate) page.setRotation(degrees(opts.rotate));
  return Buffer.from(await pdf.save());
}

async function loadPdfjs() {
  return await import('pdfjs-dist/legacy/build/pdf.mjs');
}

async function textItems(bytes: Buffer): Promise<number> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  await task.destroy();
  return content.items.length;
}

// Text baseline y=200 from bottom of a 300pt page -> ~y 76..100 from top.
const RECT = { x: 40, y: 70, w: 200, h: 40 };

describe('redactPage', () => {
  it('leaves no text items under the redaction (and the source had some)', async () => {
    const src = await buildPdf();
    expect(await textItems(src)).toBeGreaterThan(0);
    const out = await redactPage(src, [RECT]);
    expect(await textItems(out)).toBe(0);
  });

  it('drops annotations and form fields, including filled values', async () => {
    const src = await buildPdf({ form: true });
    const out = await redactPage(src, [{ x: 40, y: 170, w: 220, h: 40 }]);
    const pdf = await PDFDocument.load(out);
    // check before getForm(), which creates an AcroForm on demand
    expect(pdf.catalog.has(PDFName.of('AcroForm'))).toBe(false);
    expect(pdf.getForm().getFields()).toHaveLength(0);
    expect(pdf.getPage(0).node.has(PDFName.of('Annots'))).toBe(false);
    expect(Buffer.from(out).includes('FORMWERT')).toBe(false);
    expect(await textItems(out)).toBe(0);
  });

  it('keeps size and rotation', async () => {
    const src = await buildPdf({ rotate: 90 });
    const out = await redactPage(src, [RECT]);
    const page = (await PDFDocument.load(out)).getPage(0);
    expect(page.getSize()).toEqual({ width: 400, height: 300 });
    expect(page.getRotation().angle).toBe(90);
  });

  it('paints the middle of the rectangle black', async () => {
    const out = await redactPage(await buildPdf(), [RECT], 72);
    const pdfjs = await loadPdfjs();
    const task = pdfjs.getDocument({ data: new Uint8Array(out) });
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const canvas = createCanvas(viewport.width, viewport.height);
    await page.render({ canvas: canvas as never, viewport }).promise;
    const px = canvas
      .getContext('2d')
      .getImageData(RECT.x + RECT.w / 2, RECT.y + RECT.h / 2, 1, 1).data;
    expect([px[0], px[1], px[2]]).toEqual([0, 0, 0]);
    // outside the rect stays white
    const out2 = canvas.getContext('2d').getImageData(350, 250, 1, 1).data;
    expect([out2[0], out2[1], out2[2]]).toEqual([255, 255, 255]);
    await task.destroy();
  });
});
