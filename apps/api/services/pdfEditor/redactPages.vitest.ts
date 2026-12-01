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

  it('rejects bad input', async () => {
    const src = await buildPdf();
    await expect(redactPage(src, [{ x: NaN, y: 0, w: 1, h: 1 }])).rejects.toThrow();
    await expect(redactPage(src, [{ x: 0, y: 0, w: 0, h: 1 }])).rejects.toThrow();
    const empty = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R/Size 3>>\n%%EOF'
    );
    await expect(redactPage(empty, [])).rejects.toThrow();
  });

  it('rasterizes filled form values; one under a rect is gone', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([400, 300]);
    const form = pdf.getForm();
    const a = form.createTextField('a');
    a.setText('SICHTBAR');
    a.addToPage(page, { x: 50, y: 200, width: 200, height: 30 });
    const b = form.createTextField('b');
    b.setText('VERSTECKT');
    b.addToPage(page, { x: 50, y: 100, width: 200, height: 30 });
    const src = Buffer.from(await pdf.save());
    // b occupies top-left y 170..200; cover it.
    const out = await redactPage(src, [{ x: 40, y: 165, w: 220, h: 40 }], 72);
    const img = await renderPng(out);
    // a occupies top-left y 70..100 -> dark pixels (text) present
    expect(darkPixels(img, 50, 70, 200, 30, 128)).toBeGreaterThan(10);
    expect(Buffer.from(out).includes('VERSTECKT')).toBe(false);
    expect(await textItems(out)).toBe(0);
  });

  it('normalizes a CropBox into the page frame', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([600, 800]);
    page.drawText('GEHEIM', { x: 100, y: 700, size: 30, font });
    page.setCropBox(50, 50, 500, 700);
    const out = await redactPage(Buffer.from(await pdf.save()), [], 72);
    const outPage = (await PDFDocument.load(out)).getPage(0);
    expect(outPage.getSize()).toEqual({ width: 500, height: 700 });
    // with a covering rect: text at frame x 50.., baseline y 700-50=650 from bottom -> top-left y 50..
    const covered = await redactPage(
      Buffer.from(await pdf.save()),
      [{ x: 40, y: 20, w: 200, h: 50 }],
      72
    );
    const img = await renderPng(covered);
    expect(img.w).toBe(500);
    expect(img.h).toBe(700);
    // text is at top-left y ~ 20..50 (frame), fully black now
    expect(darkPixels(img, 50, 25, 100, 20, 8)).toBe(100 * 20);
    expect(await textItems(covered)).toBe(0);
  });

  it('normalizes a CropBox inherited from /Pages into the page frame', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([600, 800]);
    page.drawText('GEHEIM', { x: 100, y: 700, size: 30, font });
    pdf.catalog.Pages().set(PDFName.of('CropBox'), pdf.context.obj([50, 50, 550, 750]));
    const out = await redactPage(Buffer.from(await pdf.save()), [], 72);
    const outPage = (await PDFDocument.load(out)).getPage(0);
    expect(outPage.getSize()).toEqual({ width: 500, height: 700 });
    // with a covering rect: text at frame x 50.., baseline y 700-50=650 from bottom -> top-left y 50..
    const covered = await redactPage(
      Buffer.from(await pdf.save()),
      [{ x: 40, y: 20, w: 200, h: 50 }],
      72
    );
    const img = await renderPng(covered);
    expect(img.w).toBe(500);
    expect(img.h).toBe(700);
    // text is at top-left y ~ 20..50 (frame), fully black now
    expect(darkPixels(img, 50, 25, 100, 20, 8)).toBe(100 * 20);
    expect(await textItems(covered)).toBe(0);
  });

  it('blacks out under /Rotate 90 in unrotated space and keeps the rotation', async () => {
    const src = await buildPdf({ rotate: 90 });
    const out = await redactPage(src, [RECT], 72);
    const img = await renderPng(out, 0);
    expect(darkPixels(img, RECT.x + 5, RECT.y + 5, RECT.w - 10, RECT.h - 10, 8)).toBe(
      (RECT.w - 10) * (RECT.h - 10)
    );
    expect((await PDFDocument.load(out)).getPage(0).getRotation().angle).toBe(90);
  });
});

interface Img {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** Renders page 1 at 72 dpi in UNROTATED space (rotation 0). */
async function renderPng(bytes: Buffer, rotation = 0): Promise<Img> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 1, rotation });
  const canvas = createCanvas(viewport.width, viewport.height);
  await page.render({ canvas: canvas as never, viewport }).promise;
  const w = canvas.width;
  const h = canvas.height;
  const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  await task.destroy();
  return { w, h, data };
}

/** Count pixels with all channels <= max inside the box. */
function darkPixels(img: Img, x: number, y: number, w: number, h: number, max: number): number {
  let n = 0;
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) {
      const o = (j * img.w + i) * 4;
      if (img.data[o] <= max && img.data[o + 1] <= max && img.data[o + 2] <= max) n++;
    }
  }
  return n;
}
