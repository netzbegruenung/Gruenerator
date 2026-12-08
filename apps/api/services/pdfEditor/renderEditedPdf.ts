/**
 * The single server-side writer of the PDF-Editor: stored source PDFs + the
 * `PdfEdits` model -> the finished PDF the user downloads.
 *
 * Coordinates in `PdfEdits` are top-left points in the UNROTATED page frame
 * (uploads normalize MediaBox := effective CropBox). Drawing happens in that
 * unrotated space; `setRotation` is applied to the page afterwards, so a viewer
 * shows the overlay where the editor (which renders the rotated page) showed it.
 *
 * Anchor fields (detected positions on flat forms) are written ONLY when
 * confirmed; every other anchor field that has a value counts as skipped.
 */
import fs from 'fs/promises';
import path, { dirname } from 'path';
import { fileURLToPath } from 'url';

import fontkit from '@cantoo/fontkit';
import {
  PDFDocument,
  PDFName,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  LineCapStyle,
  degrees,
  rgb,
} from '@cantoo/pdf-lib';

import { fillFormFields } from '../pdfForm/pdfFormService.js';

import { addCommentAnnotations, type ExportComment } from './commentAnnotations.js';
import {
  pagesAreUnchanged,
  pruneDanglingStructRefs,
  stripToCopyPathEquivalent,
} from './keepTags.js';
import { type RedactRect, redactPage } from './redactPages.js';

import type {
  PdfBox,
  PdfEdits,
  PdfFieldDef,
  PdfItem,
  PdfPageRef,
  PdfSignature,
} from '@gruenerator/contracts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const FONT_DIR = path.join(__dirname, '..', '..', 'public', 'fonts');

export interface RenderInput {
  edits: PdfEdits;
  loadSource: (id: string) => Promise<Buffer>;
  loadImage: (imageId: string) => Promise<{ bytes: Buffer; mime: string }>;
  /** Open comments to write as annotations; empty = none. */
  comments: ExportComment[];
}

/** Top-left box in the unrotated frame -> pdf-lib's bottom-left origin. */
export function toPdfSpace(
  box: PdfBox,
  page: { width: number; height: number; x?: number; y?: number }
): PdfBox {
  // Box coordinates are relative to the frame's top-left corner (MediaBox x, y + height).
  return {
    x: (page.x ?? 0) + box.x,
    y: (page.y ?? 0) + page.height - box.y - box.h,
    w: box.w,
    h: box.h,
  };
}

function hexColor(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

type FontFace = 'regular' | 'bold' | 'italic';
const FONT_FILES: Record<FontFace, string> = {
  regular: 'PTSans-Regular.ttf',
  bold: 'PTSans-Bold.ttf',
  italic: 'PTSans-Italic.ttf',
};

class Fonts {
  private cache = new Map<FontFace, PDFFont>();
  private registered = false;
  /** Characters removed because PT Sans cannot encode them. */
  dropped = 0;
  constructor(private doc: PDFDocument) {}

  async get(face: FontFace): Promise<PDFFont> {
    const hit = this.cache.get(face);
    if (hit) return hit;
    if (!this.registered) {
      this.doc.registerFontkit(fontkit);
      this.registered = true;
    }
    const bytes = await fs.readFile(path.join(FONT_DIR, FONT_FILES[face]));
    // subset:false — see embedFormFont in pdfFormService.ts: subsetting drops glyphs
    // viewers regenerate and made text vanish in some readers.
    const font = await this.doc.embedFont(bytes, { subset: false });
    this.cache.set(face, font);
    return font;
  }
}

/** Drop characters the font cannot encode (emoji, CJK) instead of aborting the export; counted. */
function encodable(font: PDFFont, text: string, fonts: Fonts): string {
  const set = new Set(font.getCharacterSet());
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (ch === '\n' || ch === '\r' || set.has(cp)) out += ch;
    else fonts.dropped++;
  }
  return out;
}

function wrapLines(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = '';
    for (const word of para.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}

interface PageCtx {
  ref: PdfPageRef;
  page: PDFPage;
  size: { width: number; height: number; x: number; y: number };
}

function framePoint(ctx: PageCtx, x: number, y: number) {
  return { x: ctx.size.x + x, y: ctx.size.y + ctx.size.height - y };
}

/** Normalized (positive w/h) bottom-left box for an item box. */
function pdfBox(ctx: PageCtx, box: PdfBox): PdfBox {
  const x = box.w < 0 ? box.x + box.w : box.x;
  const y = box.h < 0 ? box.y + box.h : box.y;
  return toPdfSpace({ x, y, w: Math.abs(box.w), h: Math.abs(box.h) }, ctx.size);
}

async function drawText(
  ctx: PageCtx,
  fonts: Fonts,
  opts: {
    box: PdfBox;
    text: string;
    size: number;
    face: FontFace;
    color: string;
    underline: boolean;
    wrap: boolean;
    vCenter: boolean;
    padLeft: number;
  }
) {
  const font = await fonts.get(opts.face);
  const text = encodable(font, opts.text, fonts);
  if (!text.trim()) return;
  const b = pdfBox(ctx, opts.box);
  const lines = opts.wrap ? wrapLines(font, text, opts.size, b.w) : [text];
  const lineHeight = opts.size * 1.2;
  const ascent = font.heightAtSize(opts.size, { descender: false });
  const blockHeight = ascent + (lines.length - 1) * lineHeight;
  const topY = opts.vCenter ? b.y + b.h / 2 + blockHeight / 2 : b.y + b.h;
  const color = hexColor(opts.color);
  lines.forEach((line, i) => {
    if (!line) return;
    const baseline = topY - ascent - i * lineHeight;
    const x = b.x + opts.padLeft;
    ctx.page.drawText(line, { x, y: baseline, size: opts.size, font, color });
    if (opts.underline) {
      const w = font.widthOfTextAtSize(line, opts.size);
      const y = baseline - opts.size * 0.12;
      ctx.page.drawLine({
        start: { x, y },
        end: { x: x + w, y },
        thickness: Math.max(0.5, opts.size / 18),
        color,
      });
    }
  });
}

function drawPolyline(ctx: PageCtx, pts: number[], color: string, width: number) {
  const c = hexColor(color);
  const n = Math.floor(pts.length / 2);
  if (n === 1) {
    ctx.page.drawCircle({ ...framePoint(ctx, pts[0], pts[1]), size: width / 2, color: c });
    return;
  }
  for (let i = 0; i < n - 1; i++) {
    ctx.page.drawLine({
      start: framePoint(ctx, pts[2 * i], pts[2 * i + 1]),
      end: framePoint(ctx, pts[2 * i + 2], pts[2 * i + 3]),
      thickness: width,
      color: c,
      lineCap: LineCapStyle.Round,
    });
  }
}

function drawShape(ctx: PageCtx, item: Extract<PdfItem, { type: 'shape' }>) {
  const stroke = hexColor(item.stroke);
  const fill = item.fill ? hexColor(item.fill) : undefined;
  if (item.shape === 'rect' || item.shape === 'ellipse') {
    const b = pdfBox(ctx, item.box);
    if (item.shape === 'rect') {
      ctx.page.drawRectangle({
        x: b.x,
        y: b.y,
        width: b.w,
        height: b.h,
        borderColor: stroke,
        borderWidth: item.width,
        ...(fill && { color: fill }),
      });
    } else {
      ctx.page.drawEllipse({
        x: b.x + b.w / 2,
        y: b.y + b.h / 2,
        xScale: b.w / 2,
        yScale: b.h / 2,
        borderColor: stroke,
        borderWidth: item.width,
        ...(fill && { color: fill }),
      });
    }
    return;
  }
  // line / arrow run from the box's top-left to its bottom-right corner
  const { x: x0, y: y0 } = framePoint(ctx, item.box.x, item.box.y);
  const { x: x1, y: y1 } = framePoint(ctx, item.box.x + item.box.w, item.box.y + item.box.h);
  ctx.page.drawLine({
    start: { x: x0, y: y0 },
    end: { x: x1, y: y1 },
    thickness: item.width,
    color: stroke,
    lineCap: LineCapStyle.Round,
  });
  if (item.shape === 'arrow') {
    const angle = Math.atan2(y1 - y0, x1 - x0);
    const len = 8 + item.width * 2;
    for (const delta of [Math.PI * (5 / 6), -Math.PI * (5 / 6)]) {
      ctx.page.drawLine({
        start: { x: x1, y: y1 },
        end: { x: x1 + len * Math.cos(angle + delta), y: y1 + len * Math.sin(angle + delta) },
        thickness: item.width,
        color: stroke,
        lineCap: LineCapStyle.Round,
      });
    }
  }
}

async function embedImage(doc: PDFDocument, img: { bytes: Buffer; mime: string }) {
  const mime = img.mime.toLowerCase();
  if (mime === 'image/png') return doc.embedPng(img.bytes);
  if (mime === 'image/jpeg' || mime === 'image/jpg') return doc.embedJpg(img.bytes);
  throw new Error(`renderEditedPdf: unsupported image type ${img.mime}`);
}

function drawImageInBox(ctx: PageCtx, image: PDFImage, box: PdfBox, contain: boolean) {
  const b = pdfBox(ctx, box);
  if (!contain) {
    ctx.page.drawImage(image, { x: b.x, y: b.y, width: b.w, height: b.h });
    return;
  }
  const scale = Math.min(b.w / image.width, b.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.page.drawImage(image, {
    x: b.x + (b.w - w) / 2,
    y: b.y + (b.h - h) / 2,
    width: w,
    height: h,
  });
}

async function drawSignature(
  ctx: PageCtx,
  fonts: Fonts,
  doc: PDFDocument,
  loadImage: RenderInput['loadImage'],
  imageCache: Map<string, Promise<PDFImage>>,
  field: PdfFieldDef,
  sig: PdfSignature
) {
  const box = field.box;
  if (sig.mode === 'drawn') {
    for (const stroke of sig.paths) {
      const pts = stroke.map((v, i) => (i % 2 === 0 ? box.x + v : box.y + v));
      if (pts.length >= 2) drawPolyline(ctx, pts, '#000000', 1.5);
    }
  } else if (sig.mode === 'typed') {
    const font = await fonts.get('regular');
    const text = encodable(font, sig.text, fonts);
    if (!text.trim()) return;
    const maxByWidth = ((box.w - 4) / Math.max(1, font.widthOfTextAtSize(text, 100))) * 100;
    const size = Math.max(6, Math.min(box.h * 0.7, maxByWidth));
    await drawText(ctx, fonts, {
      box,
      text,
      size,
      face: 'regular',
      color: '#000000',
      underline: false,
      wrap: false,
      vCenter: true,
      padLeft: 2,
    });
  } else {
    let p = imageCache.get(sig.imageId);
    if (!p) {
      p = loadImage(sig.imageId).then((img) => embedImage(doc, img));
      imageCache.set(sig.imageId, p);
    }
    drawImageInBox(ctx, await p, box, true);
  }
}

function drawCross(ctx: PageCtx, box: PdfBox) {
  const b = pdfBox(ctx, box);
  const inset = Math.min(b.w, b.h) * 0.2;
  const color = rgb(0, 0, 0);
  const thickness = Math.max(0.8, Math.min(b.w, b.h) * 0.1);
  ctx.page.drawLine({
    start: { x: b.x + inset, y: b.y + inset },
    end: { x: b.x + b.w - inset, y: b.y + b.h - inset },
    thickness,
    color,
  });
  ctx.page.drawLine({
    start: { x: b.x + inset, y: b.y + b.h - inset },
    end: { x: b.x + b.w - inset, y: b.y + inset },
    thickness,
    color,
  });
}

export const MAX_REDACTED_PAGES = 200;

/** Every redacted page is rasterized; an export with more than the budget is refused. */
export class TooManyRedactedPagesError extends Error {
  constructor(readonly limit: number = MAX_REDACTED_PAGES) {
    super(`renderEditedPdf: more than ${limit} redacted pages`);
    this.name = 'TooManyRedactedPagesError';
  }
}

export interface RenderWarnings {
  skippedUnconfirmed: number;
  skippedFields: Array<{ fieldId: string; reason: string }>;
  droppedChars: number;
  /** Comments left out because their point lies inside a redaction of their page. */
  droppedComments: number;
}

export async function renderEditedPdf(
  input: RenderInput
): Promise<{ bytes: Buffer; warnings: RenderWarnings }> {
  const { edits, loadSource, loadImage, comments } = input;
  const refById = new Map(edits.pages.map((p) => [p.id, p]));
  const fieldById = new Map(edits.fields.map((f) => [f.id, f]));
  const skippedFields: RenderWarnings['skippedFields'] = [];

  // Dropped (never silently): items, fields and signatures that point nowhere.
  const items: PdfItem[] = [];
  for (const item of edits.items) {
    if (!refById.has(item.pageId)) {
      skippedFields.push({ fieldId: item.id, reason: 'unknown page' });
      continue;
    }
    if (item.type === 'redact') {
      // A degenerate rect must not abort the whole export (and nothing can be blacked out
      // with it): keep the usable rects, report the rest.
      const rects = item.rects.filter(
        (r) => [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 0 && r.h > 0
      );
      if (rects.length < item.rects.length) {
        skippedFields.push({ fieldId: item.id, reason: 'invalid redact rect' });
      }
      if (rects.length === 0) continue;
      items.push({ ...item, rects });
      continue;
    }
    items.push(item);
  }
  // Before any I/O or rasterizing: only pages that actually get redacted count.
  const redactedPages = new Set(items.filter((i) => i.type === 'redact').map((i) => i.pageId));
  if (redactedPages.size > MAX_REDACTED_PAGES) throw new TooManyRedactedPagesError();
  const fields = edits.fields.filter((field) => {
    if (refById.has(field.pageId)) return true;
    skippedFields.push({ fieldId: field.id, reason: 'unknown page' });
    return false;
  });
  const signatures = Object.entries(edits.signatures).filter(([fieldId]) => {
    if (fieldById.has(fieldId)) return true;
    skippedFields.push({ fieldId, reason: 'unknown field' });
    return false;
  });

  // 1. Flatten EVERY source that has an AcroForm (values or not), so no widget
  // annotation or field tree reaches the output. A state with '' clears a prefilled value.
  const sourceIds = [...new Set(edits.pages.map((p) => p.source).filter((s) => s !== 'blank'))];
  const sourceDocs = new Map<string, PDFDocument>();
  for (const id of sourceIds) {
    let bytes = await loadSource(id);
    const values: Record<string, string> = {};
    const idsByName = new Map<string, string[]>();
    for (const field of fields) {
      if (field.origin !== 'acroform' || field.kind === 'signature') continue;
      if (refById.get(field.pageId)?.source !== id) continue;
      const state = edits.fieldStates[field.id];
      if (!state) continue;
      values[field.name] = state.value;
      idsByName.set(field.name, [...(idsByName.get(field.name) ?? []), field.id]);
    }
    const probe = await PDFDocument.load(bytes);
    if (probe.catalog.has(PDFName.of('AcroForm')) || Object.keys(values).length > 0) {
      const result = await fillFormFields(bytes, values, { flatten: true });
      bytes = result.bytes;
      for (const [name, reason] of Object.entries(result.skipped)) {
        for (const fieldId of idsByName.get(name) ?? [name])
          skippedFields.push({ fieldId, reason });
      }
    }
    sourceDocs.set(id, await PDFDocument.load(bytes));
  }

  // 2. Build pages in order. When only the original form was filled (pages untouched:
  // nothing reordered, deleted or added; nothing drawn, signed, redacted or placed as a
  // field of its own) the source itself is edited and saved, so its tag structure survives. Drawn
  // content would sit untagged in a tagged document, so any other export copies pages
  // into a new, untagged document.
  const onlySource = sourceIds.length === 1 ? sourceDocs.get(sourceIds[0]) : null;
  const onlyFormFilled =
    items.length === 0 &&
    signatures.length === 0 &&
    fields.every((field) => field.origin === 'acroform');
  const inPlace =
    onlySource && onlyFormFilled && pagesAreUnchanged(edits.pages, onlySource) ? onlySource : null;
  if (inPlace) pruneDanglingStructRefs(inPlace);
  const out = inPlace ?? (await PDFDocument.create());
  const fonts = new Fonts(out);
  const pages = new Map<string, PageCtx>();
  const frameOf = (page: PDFPage) => {
    const m = page.getMediaBox();
    return { width: m.width, height: m.height, x: m.x, y: m.y };
  };
  for (const [i, ref] of edits.pages.entries()) {
    let page: PDFPage;
    if (inPlace) {
      page = inPlace.getPage(i);
    } else if (ref.source === 'blank') {
      page = out.addPage([ref.width, ref.height]);
    } else {
      const src = sourceDocs.get(ref.source);
      if (!src) throw new Error(`renderEditedPdf: unknown source ${ref.source}`);
      if (ref.index >= src.getPageCount()) {
        throw new Error(`renderEditedPdf: page ${ref.index} missing in source ${ref.source}`);
      }
      [page] = await out.copyPages(src, [ref.index]);
      out.addPage(page);
    }
    page.setRotation(degrees(ref.rotation));
    pages.set(ref.id, { ref, page, size: frameOf(page) });
  }

  const imageCache = new Map<string, Promise<PDFImage>>();
  const drawItem = async (ctx: PageCtx, item: PdfItem) => {
    switch (item.type) {
      case 'text':
        await drawText(ctx, fonts, {
          box: item.box,
          text: item.text,
          size: item.fontSize,
          face: item.bold ? 'bold' : item.italic ? 'italic' : 'regular',
          color: item.color,
          underline: item.underline,
          wrap: true,
          vCenter: false,
          padLeft: 0,
        });
        break;
      case 'highlight':
        for (const r of item.rects) {
          const b = pdfBox(ctx, r);
          ctx.page.drawRectangle({
            x: b.x,
            y: b.y,
            width: b.w,
            height: b.h,
            color: hexColor(item.color),
            opacity: 0.35,
          });
        }
        break;
      case 'ink':
        for (const p of item.paths) drawPolyline(ctx, p, item.color, item.width);
        break;
      case 'shape':
        drawShape(ctx, item);
        break;
      case 'image': {
        let p = imageCache.get(item.imageId);
        if (!p) {
          p = loadImage(item.imageId).then((img) => embedImage(out, img));
          imageCache.set(item.imageId, p);
        }
        try {
          drawImageInBox(ctx, await p, item.box, false);
        } catch (error) {
          // A missing or unreadable image file must not take the whole export down.
          imageCache.delete(item.imageId);
          skippedFields.push({ fieldId: item.id, reason: `image unavailable: ${String(error)}` });
        }
        break;
      }
      case 'redact':
        break; // applied by rasterization
    }
  };

  // Anchor fields — only confirmed ones are written (counted separately below).
  const drawAnchors = async (ctx: PageCtx) => {
    for (const field of fields) {
      if (field.pageId !== ctx.ref.id) continue;
      if (field.origin !== 'anchor' || field.kind === 'signature') continue;
      const state = edits.fieldStates[field.id];
      if (!state || state.value.trim() === '' || !state.confirmed) continue;
      if (field.kind === 'checkbox') {
        if (state.value === 'true') drawCross(ctx, field.box);
        continue;
      }
      const font = await fonts.get('regular');
      let text = encodable(font, state.value, fonts);
      const avail = Math.max(1, field.box.w - 4);
      let size = Math.min(11, field.box.h * 0.7);
      const w = font.widthOfTextAtSize(text, size);
      if (w > avail) size = Math.max(6, (size * avail) / w);
      while (text.length > 1 && font.widthOfTextAtSize(text, size) > avail)
        text = text.slice(0, -1);
      await drawText(ctx, fonts, {
        box: field.box,
        text,
        size,
        face: 'regular',
        color: '#000000',
        underline: false,
        wrap: false,
        vCenter: true,
        padLeft: 2,
      });
    }
  };
  const drawSignatures = async (ctx: PageCtx) => {
    for (const [fieldId, sig] of signatures) {
      const field = fieldById.get(fieldId);
      if (!field || field.pageId !== ctx.ref.id) continue;
      // A detected position is only written after the person confirmed it, signatures included.
      if (field.origin === 'anchor' && !edits.fieldStates[fieldId]?.confirmed) {
        skippedUnconfirmed++;
        continue;
      }
      try {
        await drawSignature(ctx, fonts, out, loadImage, imageCache, field, sig);
      } catch (error) {
        if (sig.mode === 'image') imageCache.delete(sig.imageId);
        skippedFields.push({ fieldId, reason: `signature unavailable: ${String(error)}` });
      }
    }
  };

  let skippedUnconfirmed = 0;
  for (const field of fields) {
    if (field.origin !== 'anchor' || field.kind === 'signature') continue;
    const state = edits.fieldStates[field.id];
    if (state && state.value.trim() !== '' && !state.confirmed) skippedUnconfirmed++;
  }

  // 3 + 4. Draw per page. On a page with redactions everything up to the LAST redact item
  // (plus field values and signatures) is drawn first, then the page is rasterized with ALL
  // its redact rects; items after the last redact are drawn afterwards and stay vector.
  for (const [pageIndex, ref] of edits.pages.entries()) {
    const ctx = pages.get(ref.id);
    if (!ctx) continue;
    const pageItems = items.filter((i) => i.pageId === ref.id);
    const last = pageItems.map((i) => i.type).lastIndexOf('redact');
    const before = last === -1 ? pageItems : pageItems.slice(0, last);
    const after = last === -1 ? [] : pageItems.slice(last + 1);
    for (const item of before) await drawItem(ctx, item);
    await drawAnchors(ctx);
    await drawSignatures(ctx);
    if (last === -1) continue;

    const rects: RedactRect[] = [];
    for (const item of pageItems) if (item.type === 'redact') rects.push(...item.rects);
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(out, [pageIndex]);
    single.addPage(copied);
    const raster = await redactPage(Buffer.from(await single.save()), rects);
    const [rasterPage] = await out.copyPages(await PDFDocument.load(raster), [0]);
    out.removePage(pageIndex);
    out.insertPage(pageIndex, rasterPage);
    rasterPage.setRotation(degrees(ref.rotation));
    ctx.page = rasterPage;
    ctx.size = frameOf(rasterPage);
    for (const item of after) await drawItem(ctx, item);
  }

  // Assemble the result from scratch: removePage leaves the replaced page's objects (and the
  // text streams under a redaction) in the context, and save() would serialize them.
  // copyPages carries only what is reachable from the copied page; Info/XMP are not carried.
  const finalDoc = inPlace ?? (await PDFDocument.create());
  const finished = inPlace
    ? inPlace.getPages()
    : await finalDoc.copyPages(
        out,
        edits.pages.map((_, i) => i)
      );
  if (!inPlace) for (const page of finished) finalDoc.addPage(page);

  // Comments go on the FINAL pages (a rasterized page carries them too). One whose point lies
  // inside a redact rect of its page would point at removed content: dropped and counted.
  let droppedComments = 0;
  for (const [i, ref] of edits.pages.entries()) {
    const rects = items.flatMap((it) =>
      it.type === 'redact' && it.pageId === ref.id ? it.rects : []
    );
    const kept = comments.filter((c) => {
      if (c.pageId !== ref.id) return false;
      const hidden = rects.some(
        (r) => c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h
      );
      if (hidden) droppedComments++;
      return !hidden;
    });
    addCommentAnnotations(finished[i], kept, ref);
  }

  if (inPlace) stripToCopyPathEquivalent(inPlace);

  return {
    bytes: Buffer.from(await finalDoc.save()),
    warnings: {
      skippedUnconfirmed,
      skippedFields,
      droppedChars: fonts.dropped,
      droppedComments,
    },
  };
}
