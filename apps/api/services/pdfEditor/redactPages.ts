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
  AnnotationMode: { ENABLE_STORAGE: number };
  getDocument(src: { data: Uint8Array; useSystemFonts?: boolean }): {
    promise: Promise<{ numPages: number; getPage(n: number): Promise<PdfjsPage> }>;
    destroy(): Promise<void>;
  };
}

const MAX_PIXELS = 40e6;

/** Make the effective visible box the page frame: MediaBox := MediaBox ∩ CropBox, other boxes dropped. */
async function normalizePageBox(bytes: Buffer): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes);
  const page = src.getPage(0);
  // CropBox is inheritable (it may sit on a /Pages ancestor); getCropBox() resolves that
  // and falls back to the MediaBox.
  const m = page.getMediaBox();
  const c = page.getCropBox();
  const x0 = Math.max(m.x, c.x);
  const y0 = Math.max(m.y, c.y);
  const x1 = Math.min(m.x + m.width, c.x + c.width);
  const y1 = Math.min(m.y + m.height, c.y + c.height);
  if (x1 > x0 && y1 > y0) page.setMediaBox(x0, y0, x1 - x0, y1 - y0);
  // An inherited CropBox cannot be deleted from here; an explicit page-level one equal to the
  // new MediaBox overrides it.
  const f = page.getMediaBox();
  page.setCropBox(f.x, f.y, f.width, f.height);
  for (const box of ['TrimBox', 'BleedBox', 'ArtBox']) page.node.delete(PDFName.of(box));
  return src.save();
}

export async function redactPage(
  pageBytes: Buffer,
  rects: RedactRect[],
  dpi = 150
): Promise<Buffer> {
  for (const r of rects) {
    if (![r.x, r.y, r.w, r.h].every(Number.isFinite)) {
      throw new Error('redactPage: rect values must be finite numbers');
    }
    if (r.w <= 0 || r.h <= 0) throw new Error('redactPage: rect width and height must be > 0');
  }
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsModule;
  // pdf-lib invents a page when loading a page-less file, so count with pdfjs on the original.
  const probe = pdfjs.getDocument({ data: new Uint8Array(pageBytes) });
  try {
    if ((await probe.promise).numPages < 1) throw new Error('redactPage: input PDF has no pages');
  } finally {
    await probe.destroy();
  }
  const normalized = await normalizePageBox(pageBytes);
  const task = pdfjs.getDocument({ data: new Uint8Array(normalized), useSystemFonts: true });
  let png: Buffer;
  let pointsW: number;
  let pointsH: number;
  let rotation: number;
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    rotation = page.rotate;
    // rotation 0: raster in unrotated page space, so rects map 1:1; /Rotate is re-applied below.
    const base = page.getViewport({ scale: 1, rotation: 0 });
    pointsW = base.width;
    pointsH = base.height;
    const scale = Math.min(dpi / 72, Math.sqrt(MAX_PIXELS / (pointsW * pointsH)));
    const viewport = page.getViewport({ scale, rotation: 0 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // ENABLE_FORMS leaves widgets to the HTML layer; STORAGE paints them into the canvas.
    await page.render({
      canvas,
      viewport,
      annotationMode: pdfjs.AnnotationMode.ENABLE_STORAGE,
    }).promise;
    ctx.fillStyle = '#000000';
    for (const r of rects) {
      // whole device pixels, plus a 1 px margin against anti-aliased edges
      const x0 = Math.floor(r.x * scale) - 1;
      const y0 = Math.floor(r.y * scale) - 1;
      const x1 = Math.ceil((r.x + r.w) * scale) + 1;
      const y1 = Math.ceil((r.y + r.h) * scale) + 1;
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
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
