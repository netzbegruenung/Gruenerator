import { inflateSync } from 'zlib';

import { describe, it, expect, vi } from 'vitest';
import {
  PDFDocument,
  PDFName,
  type PDFNumber,
  PDFRawStream,
  StandardFonts,
  degrees,
} from '@cantoo/pdf-lib';

import * as redactPages from './redactPages.js';
import {
  MAX_REDACTED_PAGES,
  renderEditedPdf,
  type RenderInput,
  toPdfSpace,
  TooManyRedactedPagesError,
} from './renderEditedPdf.js';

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

/** Every byte view of the export: raw file + every inflated stream (non-image). */
async function allBytes(bytes: Buffer): Promise<Buffer[]> {
  const views = [bytes];
  const doc = await PDFDocument.load(bytes);
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const filter = obj.dict.get(PDFName.of('Filter'));
    const f = filter ? String(filter) : '';
    if (f.includes('DCT') || obj.dict.get(PDFName.of('Subtype'))?.toString() === '/Image') continue;
    try {
      views.push(
        f.includes('Flate') ? inflateSync(Buffer.from(obj.contents)) : Buffer.from(obj.contents)
      );
    } catch {
      /* not decodable: raw view above still covers it */
    }
  }
  return views;
}

async function expectNoTrace(bytes: Buffer, word: string) {
  const utf16 = Buffer.from(word, 'utf16le').swap16();
  const needles = [
    Buffer.from(word, 'latin1'),
    Buffer.from(Buffer.from(word, 'latin1').toString('hex'), 'latin1'),
    Buffer.from(Buffer.from(word, 'latin1').toString('hex'), 'latin1'),
    Buffer.from(utf16.toString('hex'), 'latin1'),
    utf16,
  ];
  const lowered = needles.map((n) => Buffer.from(n.toString('latin1').toLowerCase(), 'latin1'));
  for (const view of await allBytes(bytes)) {
    const hay = Buffer.from(view.toString('latin1').toLowerCase(), 'latin1');
    for (const n of [...needles, ...lowered]) expect(hay.includes(n)).toBe(false);
  }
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
const renderWith = (
  input: Omit<RenderInput, 'comments'> & Partial<Pick<RenderInput, 'comments'>>
) => renderEditedPdf({ comments: [], ...input });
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
    const { bytes } = await renderWith({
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
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    const pages = await read(bytes);
    expect(pages.map((p) => p.text)).toEqual(['S1', '', 'S0']);
  });

  it.each([90, 180, 270] as const)(
    'places text where the editor shows it on a /Rotate %i page',
    async (rot) => {
      const src = await makeSource('S', 1, { rotate: rot });
      const e = edits({
        pages: [ref(1, 's1', 0, rot)],
        items: [textItem(ID(1), 'Mitte', 50, 50)],
      });
      const { bytes } = await renderWith({
        edits: e,
        loadSource: async () => src,
        loadImage: noImage,
      });
      const [p] = await read(bytes);
      const swap = rot !== 180;
      expect(p.viewport.width).toBe(swap ? 600 : 400);
      const item = p.items.find((i) => i.str === 'Mitte')!;
      const [vx, vy] = p.viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      // Baseline start in the unrotated, top-left frame: x = 50, y = 50 + ascent.
      const ascent = 600 - item.transform[5] - 50;
      expect(item.transform[4]).toBeCloseTo(50, 1);
      expect(ascent).toBeGreaterThan(8);
      expect(ascent).toBeLessThan(14);
      const x = 50;
      const y = 50 + ascent;
      // The editor renders the page rotated clockwise by `rot`.
      const expected = { 90: [600 - y, x], 180: [400 - x, 600 - y], 270: [y, 400 - x] }[rot];
      expect(Math.abs(vx - expected[0])).toBeLessThan(0.5);
      expect(Math.abs(vy - expected[1])).toBeLessThan(0.5);
    }
  );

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
      renderWith({
        edits: edits({
          ...base,
          fieldStates: { a1: { value: 'Zorro', confirmed, filledBy: 'person' } },
        }),
        loadSource: async () => src,
        loadImage: noImage,
      });
    const off = await run(false);
    expect(off.warnings.skippedUnconfirmed).toBe(1);
    expect((await read(off.bytes))[0].text).not.toContain('Zorro');
    const on = await run(true);
    expect(on.warnings.skippedUnconfirmed).toBe(0);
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
    const { bytes } = await renderWith({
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
    const { bytes } = await renderWith({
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
    const { bytes } = await renderWith({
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
      fieldStates: {
        c1: { value: 'true', confirmed: true, filledBy: 'person' },
        s1: { value: '', confirmed: true, filledBy: 'person' },
      },
      signatures: {
        s1: { mode: 'drawn', paths: [[0, 0, 50, 20, 90, 5]] },
        s2: { mode: 'typed', text: 'Max Müller' },
      },
    });
    const { bytes, warnings } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(warnings.skippedUnconfirmed).toBe(0);
    expect((await read(bytes))[0].text).toContain('Max Müller');
  });

  it('redacts a text item placed BEFORE the redact over it', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [
        textItem(ID(1), 'Vertraulich', 50, 50),
        { type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 40, y: 40, w: 200, h: 40 }] },
      ],
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect((await read(bytes))[0].text).not.toContain('Vertraulich');
  });

  it('redacts an anchor value under a redact; a text AFTER the redact stays', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [
        { type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 40, y: 90, w: 220, h: 40 }] },
        textItem(ID(1), 'Spaeter', 50, 300),
      ],
      fields: [
        {
          id: 'a1',
          origin: 'anchor',
          name: 'N',
          label: 'N',
          kind: 'text',
          options: [],
          pageId: ID(1),
          box: { x: 50, y: 100, w: 200, h: 20 },
        },
      ],
      fieldStates: { a1: { value: 'Geheimwert', confirmed: true, filledBy: 'person' } },
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    const text = (await read(bytes))[0].text;
    expect(text).not.toContain('Geheimwert');
    expect(text).toContain('Spaeter');
  });

  it('reports dropped chars and unknown references', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [textItem(ID(1), 'ab😀c'), textItem(ID(9), 'x')],
      signatures: { ghost: { mode: 'typed', text: 'x' } },
    });
    const { warnings } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(warnings.droppedChars).toBe(1);
    expect(warnings.skippedFields).toEqual(
      expect.arrayContaining([
        { fieldId: 't-x', reason: 'unknown page' },
        { fieldId: 'ghost', reason: 'unknown field' },
      ])
    );
  });

  it('reports AcroForm fields fillFormFields skipped, mapped to field ids', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([400, 600]);
    pdf.getForm().createTextField('ro').addToPage(page, { x: 50, y: 500, width: 200, height: 24 });
    pdf.getForm().getTextField('ro').enableReadOnly();
    const src = Buffer.from(await pdf.save());
    const e = edits({
      pages: [ref(1, 's1')],
      fields: [
        {
          id: 'f1',
          origin: 'acroform',
          name: 'ro',
          label: 'R',
          kind: 'text',
          options: [],
          pageId: ID(1),
          box: { x: 50, y: 76, w: 200, h: 24 },
        },
      ],
      fieldStates: { f1: { value: 'x', confirmed: true, filledBy: 'person' } },
    });
    const { warnings } = await renderWith({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    expect(warnings.skippedFields.map((f) => f.fieldId)).toEqual(['f1']);
  });

  it('honours a MediaBox origin', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([600, 800]);
    page.setMediaBox(10, 20, 600, 800);
    const src = Buffer.from(await pdf.save());
    const e = edits({
      pages: [{ ...ref(1, 's1'), width: 600, height: 800 }],
      items: [textItem(ID(1), 'Rand', 50, 50)],
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    const [p] = await read(bytes);
    const item = p.items.find((i) => i.str === 'Rand')!;
    expect(item.transform[4]).toBeCloseTo(60, 1);
    const ascent = 820 - 50 - item.transform[5];
    expect(ascent).toBeGreaterThan(8);
    expect(ascent).toBeLessThan(14);
  });

  it('flattens an unfilled AcroForm: no widgets, appearance stays', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([400, 600]);
    const f = pdf.getForm().createTextField('pre');
    f.setText('Vorbelegt');
    f.addToPage(page, { x: 50, y: 500, width: 200, height: 24 });
    const src = Buffer.from(await pdf.save());
    const e = edits({ pages: [ref(1, 's1')] });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    const out = await PDFDocument.load(bytes);
    expect(out.catalog.has(PDFName.of('AcroForm'))).toBe(false);
    expect(out.getPage(0).node.Annots()?.size() ?? 0).toBe(0);
    expect((await read(bytes))[0].text).toContain('Vorbelegt');
  });

  it('shrinks anchor text to fit its box', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      fields: [
        {
          id: 'a1',
          origin: 'anchor',
          name: 'N',
          label: 'N',
          kind: 'text',
          options: [],
          pageId: ID(1),
          box: { x: 50, y: 100, w: 60, h: 20 },
        },
      ],
      fieldStates: { a1: { value: 'Ein sehr langer Wert', confirmed: true, filledBy: 'person' } },
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    const item = (await read(bytes))[0].items[0];
    expect(item.width).toBeLessThanOrEqual(60);
  });

  it('leaves no trace of redacted source text in any stream', async () => {
    const src = await makeSource('SECRETWORD');
    const none = await renderWith({
      edits: edits({ pages: [ref(1, 's1')] }),
      loadSource: async () => src,
      loadImage: noImage,
    });
    await expect(expectNoTrace(none.bytes, 'SECRETWORD0')).rejects.toBeTruthy(); // helper sees plain text
    const e = edits({
      pages: [ref(1, 's1')],
      items: [{ type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 10, y: 20, w: 300, h: 40 }] }],
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    await expectNoTrace(bytes, 'SECRETWORD');
  });

  it('leaves no trace of an overlay text placed before a redact', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [
        textItem(ID(1), 'GEHEIMTEXT', 50, 50),
        { type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 40, y: 40, w: 200, h: 40 }] },
      ],
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    await expectNoTrace(bytes, 'GEHEIMTEXT');
  });

  it('leaves no trace of an AcroForm value under a redact', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([400, 600]);
    pdf.getForm().createTextField('v').addToPage(page, { x: 50, y: 500, width: 200, height: 24 });
    const src = Buffer.from(await pdf.save());
    const e = edits({
      pages: [ref(1, 's1')],
      items: [{ type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 40, y: 60, w: 250, h: 50 }] }],
      fields: [
        {
          id: 'f1',
          origin: 'acroform',
          name: 'v',
          label: 'V',
          kind: 'text',
          options: [],
          pageId: ID(1),
          box: { x: 50, y: 76, w: 200, h: 24 },
        },
      ],
      fieldStates: { f1: { value: 'FORMGEHEIM', confirmed: true, filledBy: 'person' } },
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => src,
      loadImage: noImage,
    });
    await expectNoTrace(bytes, 'FORMGEHEIM');
    expect((await read(bytes))[0].text).not.toContain('FORMGEHEIM');
  });

  it('leaves no trace of an anchor value under a redact', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [{ type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 40, y: 90, w: 220, h: 40 }] }],
      fields: [
        {
          id: 'a1',
          origin: 'anchor',
          name: 'N',
          label: 'N',
          kind: 'text',
          options: [],
          pageId: ID(1),
          box: { x: 50, y: 100, w: 200, h: 20 },
        },
      ],
      fieldStates: { a1: { value: 'ANKERGEHEIM', confirmed: true, filledBy: 'person' } },
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    await expectNoTrace(bytes, 'ANKERGEHEIM');
  });

  it('item between two redacts overlapping the second is gone', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [
        { type: 'redact', id: 'r1', pageId: ID(1), rects: [{ x: 300, y: 300, w: 50, h: 50 }] },
        textItem(ID(1), 'ZWISCHENTEXT', 50, 50),
        { type: 'redact', id: 'r2', pageId: ID(1), rects: [{ x: 40, y: 40, w: 250, h: 40 }] },
        textItem(ID(1), 'NACHHER', 50, 200),
      ],
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    await expectNoTrace(bytes, 'ZWISCHENTEXT');
    const text = (await read(bytes))[0].text;
    expect(text).not.toContain('ZWISCHENTEXT');
    expect(text).toContain('NACHHER');
  });
});

describe('renderEditedPdf resilience', () => {
  it('drops a zero-size redact rect, reports it and still exports', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [
        { type: 'redact', id: 'thin', pageId: ID(1), rects: [{ x: 10, y: 10, w: 120, h: 0 }] },
        textItem(ID(1), 'BLEIBT'),
      ],
    });
    const { bytes, warnings } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(warnings.skippedFields).toEqual([{ fieldId: 'thin', reason: 'invalid redact rect' }]);
    expect((await read(bytes))[0].text).toContain('BLEIBT');
  });

  it('keeps the usable rects of a redact item next to a degenerate one', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [
        textItem(ID(1), 'WEGDAMIT'),
        {
          type: 'redact',
          id: 'mixed',
          pageId: ID(1),
          rects: [
            { x: 10, y: 10, w: 0, h: 5 },
            { x: 40, y: 40, w: 250, h: 40 },
          ],
        },
      ],
    });
    const { bytes, warnings } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(warnings.skippedFields).toHaveLength(1);
    await expectNoTrace(bytes, 'WEGDAMIT');
  });

  it('skips an image item whose file is gone instead of failing the export', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: [
        {
          type: 'image',
          id: 'img',
          pageId: ID(1),
          box: { x: 0, y: 0, w: 50, h: 50 },
          imageId: 'x',
        },
        textItem(ID(1), 'DA'),
      ],
    });
    const { bytes, warnings } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(warnings.skippedFields.map((f) => f.fieldId)).toEqual(['img']);
    expect((await read(bytes))[0].text).toContain('DA');
  });

  it('skips a signature image whose file is gone', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      fields: [
        {
          id: 's1',
          origin: 'acroform',
          name: 's1',
          label: 's1',
          kind: 'signature',
          options: [],
          pageId: ID(1),
          box: { x: 50, y: 100, w: 100, h: 30 },
        },
      ],
      signatures: { s1: { mode: 'image', imageId: 'gone' } },
    });
    const { warnings } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(warnings.skippedFields.map((f) => f.fieldId)).toEqual(['s1']);
  });

  it('does not draw a signature on an unconfirmed anchor field and counts it', async () => {
    const anchorSig = {
      id: 'a1',
      origin: 'anchor' as const,
      name: 'Unterschrift',
      label: 'Unterschrift',
      kind: 'signature' as const,
      options: [],
      pageId: ID(1),
      box: { x: 50, y: 100, w: 150, h: 30 },
    };
    const render = async (confirmed: boolean) =>
      renderWith({
        edits: edits({
          pages: [ref(1, 'blank')],
          fields: [anchorSig],
          fieldStates: confirmed ? { a1: { value: '', confirmed: true, filledBy: 'person' } } : {},
          signatures: { a1: { mode: 'typed', text: 'Max Müller' } },
        }),
        loadSource: async () => Buffer.alloc(0),
        loadImage: noImage,
      });
    const open = await render(false);
    expect(open.warnings.skippedUnconfirmed).toBe(1);
    expect((await read(open.bytes))[0].text).not.toContain('Max Müller');
    const confirmedRun = await render(true);
    expect(confirmedRun.warnings.skippedUnconfirmed).toBe(0);
    expect((await read(confirmedRun.bytes))[0].text).toContain('Max Müller');
  });
});

describe('renderEditedPdf redacted-page budget', () => {
  it('throws before rasterizing when more than MAX_REDACTED_PAGES pages carry redactions', async () => {
    expect(MAX_REDACTED_PAGES).toBe(200);
    const n = MAX_REDACTED_PAGES + 1;
    const spy = vi.spyOn(redactPages, 'redactPage');
    const e = edits({
      pages: Array.from({ length: n }, (_, i) => ref(i + 1, 'blank')),
      items: Array.from({ length: n }, (_, i) => ({
        type: 'redact' as const,
        id: `r${i}`,
        pageId: ID(i + 1),
        rects: [{ x: 10, y: 10, w: 50, h: 20 }],
      })),
    });
    await expect(
      renderWith({ edits: e, loadSource: async () => Buffer.alloc(0), loadImage: noImage })
    ).rejects.toBeInstanceOf(TooManyRedactedPagesError);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('counts pages, not redact items', async () => {
    const e = edits({
      pages: [ref(1, 'blank')],
      items: Array.from({ length: MAX_REDACTED_PAGES + 1 }, (_, i) => ({
        type: 'redact' as const,
        id: `r${i}`,
        pageId: ID(1),
        rects: [{ x: 10, y: 10, w: 50, h: 20 }],
      })),
    });
    const { bytes } = await renderWith({
      edits: e,
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(bytes.length).toBeGreaterThan(0);
  });
});

describe('renderEditedPdf comments', () => {
  const comment = (over: Record<string, unknown> = {}) => ({
    pageId: ID(1),
    x: 100,
    y: 100,
    body: 'Hinweis',
    authorName: 'Anna',
    createdAt: '2026-12-01T10:00:00.000Z',
    replies: [],
    ...over,
  });
  const annotsOf = async (bytes: Buffer, index = 0) => {
    const doc = await PDFDocument.load(bytes);
    return doc.getPage(index).node.Annots()?.size() ?? 0;
  };

  it('writes no annotations without comments', async () => {
    const { bytes, warnings } = await renderWith({
      edits: edits({ pages: [ref(1, 'blank')] }),
      loadSource: async () => Buffer.alloc(0),
      loadImage: noImage,
    });
    expect(await annotsOf(bytes)).toBe(0);
    expect(warnings.droppedComments).toBe(0);
  });

  it('puts the annotation at the converted point on a /Rotate 90 page', async () => {
    const src = await makeSource('S', 1, { rotate: 90 });
    const { bytes } = await renderWith({
      edits: edits({ pages: [ref(1, 's1', 0, 90)] }),
      loadSource: async () => src,
      loadImage: noImage,
      comments: [comment({ x: 50, y: 100 })],
    });
    const page = (await PDFDocument.load(bytes)).getPage(0);
    expect(page.getRotation().angle).toBe(90);
    const annot = page.doc.context.lookup(page.node.Annots()!.get(0));
    const rect = (annot as unknown as { get(n: PDFName): { asArray(): PDFNumber[] } }).get(
      PDFName.of('Rect')
    );
    expect(rect.asArray().map((n) => n.asNumber())).toEqual([50, 480, 70, 500]);
  });

  it('drops a comment inside a redact rect, keeps the others, and the page stays rasterized', async () => {
    const src = await makeSource('S', 1);
    const { bytes, warnings } = await renderWith({
      edits: edits({
        pages: [ref(1, 's1')],
        items: [
          { type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 80, y: 80, w: 100, h: 50 }] },
        ],
      }),
      loadSource: async () => src,
      loadImage: noImage,
      comments: [comment({ x: 100, y: 100 }), comment({ x: 300, y: 300, body: 'Draußen' })],
    });
    expect(warnings.droppedComments).toBe(1);
    expect(await annotsOf(bytes)).toBe(1);
    expect((await read(bytes))[0].text).not.toContain('S0');
  });
});
