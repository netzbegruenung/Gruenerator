import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, StandardFonts, degrees } from '@cantoo/pdf-lib';

import { renderEditedPdf, toPdfSpace } from './renderEditedPdf.js';

import type { PdfEdits } from '@gruenerator/contracts';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function makeSource(label: string, pages = 1, opts: { rotate?: number } = {}) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = pdf.addPage([400, 600]);
    p.drawText(`${label}${i}`, { x: 20, y: 560, size: 14, font });
    if (opts.rotate) p.setRotation(degrees(opts.rotate));
  }
  return Buffer.from(await pdf.save());
}

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
async function read(bytes: Buffer) {
  const pdfjs: Pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items
      .filter(
        (i): i is typeof i & { str: string; transform: number[]; width: number } => 'str' in i
      )
      .filter((i) => i.str.trim() !== '');
    pages.push({ viewport, items, text: items.map((i) => i.str).join(' ') });
  }
  return pages;
}

function edits(partial: Partial<PdfEdits> & { pages: PdfEdits['pages'] }): PdfEdits {
  return { v: 1, items: [], fields: [], fieldStates: {}, signatures: {}, ...partial };
}
const ref = (n: number, source: string, index = 0, rotation: 0 | 90 | 180 | 270 = 0) => ({
  id: ID(n),
  source,
  index,
  rotation,
  width: 400,
  height: 600,
});
const textItem = (pageId: string, text: string, x = 50, y = 50) => ({
  type: 'text' as const,
  id: `t-${text}`,
  pageId,
  box: { x, y, w: 200, h: 20 },
  text,
  fontSize: 12,
  bold: false,
  italic: false,
  underline: false,
  color: '#000000',
});
const noImage = async () => {
  throw new Error('no image');
};

describe('toPdfSpace', () => {
  it('flips y to bottom-left', () => {
    expect(toPdfSpace({ x: 10, y: 20, w: 30, h: 40 }, { width: 400, height: 600 })).toEqual({
      x: 10,
      y: 540,
      w: 30,
      h: 40,
    });
  });
});

describe('renderEditedPdf', () => {
  it('writes umlauts on the right page', async () => {
    const src = await makeSource('S', 2);
    const e = edits({
      pages: [ref(1, 's1', 0), ref(2, 's1', 1)],
      items: [textItem(ID(2), 'Grünerator äöüß')],
    });
    const { bytes } = await renderEditedPdf({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    const pages = await read(bytes);
    expect(pages[0].text).not.toContain('Grünerator');
    expect(pages[1].text).toContain('Grünerator äöüß');
  });

  it('orders [original#1, blank, original#0]', async () => {
    const src = await makeSource('S', 2);
    const e = edits({ pages: [ref(1, 's1', 1), ref(2, 'blank'), ref(3, 's1', 0)] });
    const { bytes } = await renderEditedPdf({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    const pages = await read(bytes);
    expect(pages.map((p) => p.text)).toEqual(['S1', '', 'S0']);
  });

  it('places text correctly on a /Rotate 90 page', async () => {
    const src = await makeSource('S', 1, { rotate: 90 });
    const e = edits({
      pages: [ref(1, 's1', 0, 90)],
      items: [textItem(ID(1), 'Mitte', 50, 50)],
    });
    const { bytes } = await renderEditedPdf({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    const [p] = await read(bytes);
    expect(p.viewport.width).toBe(600);
    expect(p.viewport.height).toBe(400);
    const item = p.items.find((i) => i.str === 'Mitte')!;
    // Item start (baseline-left) in unrotated user space -> viewport (what a viewer shows).
    const [vx, vy] = p.viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    const [cx, cy] = p.viewport.convertToViewportPoint(
      item.transform[4] + item.width / 2,
      item.transform[5] + 12 * 0.3
    );
    // Editor shows the page rotated 90 clockwise: unrotated top-left (x,y) -> (H - y, x).
    // Text line top is y=50, baseline ≈ 50 + ascent; centre of x-height ≈ baseline - 0.3*size.
    expect(vy).toBeCloseTo(50, 0); // along-baseline start is x=50
    const baselineFromTop = 600 - item.transform[5] - 50; // ascent in pt
    const expectedCx = 600 - (50 + baselineFromTop - 12 * 0.3);
    const expectedCy = 50 + item.width / 2;
    expect(Math.abs(cx - expectedCx)).toBeLessThan(2);
    expect(Math.abs(cy - expectedCy)).toBeLessThan(2);
    expect(vx).toBeGreaterThan(400); // unrotated baseline lies at y>50 from top => x = 600-... sanity
  });

  it('skips unconfirmed anchor fields and counts them', async () => {
    const src = await makeSource('S');
    const field = {
      id: 'a1',
      origin: 'anchor' as const,
      name: 'Name',
      label: 'Name',
      kind: 'text' as const,
      options: [],
      pageId: ID(1),
      box: { x: 50, y: 100, w: 200, h: 20 },
    };
    const base = { pages: [ref(1, 's1')], fields: [field] };
    const run = (confirmed: boolean) =>
      renderEditedPdf({
        edits: edits({
          ...base,
          fieldStates: { a1: { value: 'Zorro', confirmed, filledBy: 'person' } },
        }),
        loadSource: async () => src,
        loadImage: noImage,
      });
    const off = await run(false);
    expect(off.skippedUnconfirmed).toBe(1);
    expect((await read(off.bytes))[0].text).not.toContain('Zorro');
    const on = await run(true);
    expect(on.skippedUnconfirmed).toBe(0);
    expect((await read(on.bytes))[0].text).toContain('Zorro');
  });

  it('fills and flattens AcroForm fields', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([400, 600]);
    pdf
      .getForm()
      .createTextField('vorname')
      .addToPage(page, { x: 50, y: 500, width: 200, height: 24 });
    const src = Buffer.from(await pdf.save());
    const e = edits({
      pages: [ref(1, 's1')],
      fields: [
        {
          id: 'f1',
          origin: 'acroform',
          name: 'vorname',
          label: 'Vorname',
          kind: 'text',
          options: [],
          pageId: ID(1),
          box: { x: 50, y: 76, w: 200, h: 24 },
        },
      ],
      fieldStates: { f1: { value: 'Jürgen', confirmed: true, filledBy: 'person' } },
    });
    const { bytes } = await renderEditedPdf({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    expect((await read(bytes))[0].text).toContain('Jürgen');
    const out = await PDFDocument.load(bytes);
    expect(out.getForm().getFields()).toHaveLength(0);
  });

  it('embeds an image item as XObject', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [
        {
          type: 'image',
          id: 'i',
          pageId: ID(1),
          box: { x: 10, y: 10, w: 50, h: 50 },
          imageId: 'img',
        },
      ],
    });
    const { bytes } = await renderEditedPdf({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: async () => ({ bytes: PNG_1X1, mime: 'image/png' }),
    });
    const out = await PDFDocument.load(bytes);
    const xo = out.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'));
    expect(xo).toBeDefined();
  });

  it('rasterizes redacted pages (no text) but keeps later overlays as text', async () => {
    const src = await makeSource('GEHEIM');
    const e = edits({
      pages: [ref(1, 's1')],
      items: [
        { type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 10, y: 20, w: 200, h: 40 }] },
        textItem(ID(1), 'Darueber', 50, 100),
      ],
    });
    const { bytes } = await renderEditedPdf({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    const text = (await read(bytes))[0].text;
    expect(text).not.toContain('GEHEIM');
    expect(text).toContain('Darueber');
  });

  it('draws signatures and a checkbox cross without throwing', async () => {
    const mk = (id: string, kind: 'signature' | 'checkbox', origin: 'anchor' | 'acroform') => ({
      id,
      origin,
      name: id,
      label: id,
      kind,
      options: [],
      pageId: ID(1),
      box: { x: 50, y: 100, w: 100, h: 30 },
    });
    const e = edits({
      pages: [ref(1, 'blank')],
      fields: [
        mk('s1', 'signature', 'anchor'),
        mk('s2', 'signature', 'acroform'),
        mk('c1', 'checkbox', 'anchor'),
      ],
      fieldStates: { c1: { value: 'true', confirmed: true, filledBy: 'person' } },
      signatures: {
        s1: { mode: 'drawn', paths: [[0, 0, 50, 20, 90, 5]] },
        s2: { mode: 'typed', text: 'Max Müller' },
      },
    });
    const { bytes, skippedUnconfirmed } = await renderEditedPdf({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(skippedUnconfirmed).toBe(0);
    expect((await read(bytes))[0].text).toContain('Max Müller');
  });
});
