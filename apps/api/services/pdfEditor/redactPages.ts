/**
 * True redaction: the page is rasterized, the rectangles are painted black on
 * the raster, and a new one-page PDF is built that holds ONLY that image.
 * Text operators, annotations and form fields of the original page are gone —
 * nothing underneath a redaction can be extracted afterwards.
 */
import { PDFDocument, PDFName, degrees } from '@cantoo/pdf-lib';
import { createCanvas } from '@napi-rs/canvas';

/** PDF points, origin TOP-LEFT, in the UNROTATED page box (MediaBox). */
export interface RedactRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PdfjsViewport {
  width: number;
  height: number;
}
interface PdfjsPage {
  rotate: number;
  getViewport(opts: { scale: number; rotation: number }): PdfjsViewport;
  render(opts: { canvas: unknown; viewport: PdfjsViewport; annotationMode: number }): {
    promise: Promise<void>;
  };
  cleanup(): void;
}
interface PdfjsModule {
  AnnotationMode: { ENABLE_FORMS: number };
  getDocument(src: { data: Uint8Array; useSystemFonts?: boolean }): {
    promise: Promise<{ getPage(n: number): Promise<PdfjsPage> }>;
    destroy(): Promise<void>;
  };
}

export async function redactPage(
  pageBytes: Buffer,
  rects: RedactRect[],
  dpi = 150
): Promise<Buffer> {
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsModule;
  const task = pdfjs.getDocument({ data: new Uint8Array(pageBytes), useSystemFonts: true });
  let png: Buffer;
  let pointsW: number;
  let pointsH: number;
  let rotation: number;
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    rotation = page.rotate;
    const scale = dpi / 72;
    // rotation 0: raster in unrotated page space, so rects map 1:1; /Rotate is re-applied below.
    const viewport = page.getViewport({ scale, rotation: 0 });
    pointsW = viewport.width / scale;
    pointsH = viewport.height / scale;
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({
      canvas,
      viewport,
      annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS,
    }).promise;
    ctx.fillStyle = '#000000';
    for (const r of rects) ctx.fillRect(r.x * scale, r.y * scale, r.w * scale, r.h * scale);
    png = canvas.toBuffer('image/png');
    page.cleanup();
  } finally {
    await task.destroy();
  }

  const out = await PDFDocument.create();
  const image = await out.embedPng(png);
  const outPage = out.addPage([pointsW, pointsH]);
  outPage.drawImage(image, { x: 0, y: 0, width: pointsW, height: pointsH });
  // addPage writes an empty /Annots array; drop it so the page carries none at all.
  outPage.node.delete(PDFName.of('Annots'));
  if (rotation) outPage.setRotation(degrees(rotation));
  return Buffer.from(await out.save());
}
