/**
 * Tag structure of the PDF-Editor export (#6269): kept when only the form was
 * filled and the pages are the source untouched, dropped whenever pages are
 * reordered, deleted, added or redacted. Reads the produced PDF's catalog.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRef,
  PDFString,
  type PDFObject,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { renderEditedPdf, type RenderInput } from './renderEditedPdf.js';

import type { PdfEdits } from '@gruenerator/contracts';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SECRET = 'Geheimer-Autor';

/** A tagged two-page form: Document > Form (OBJR -> widget on page 1) + P on page 2. */
async function taggedSource(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setAuthor(SECRET);
  const p1 = pdf.addPage([400, 600]);
  const p2 = pdf.addPage([400, 600]);
  const field = pdf.getForm().createTextField('vorname');
  field.addToPage(p1, { x: 50, y: 500, width: 200, height: 24 });
  const widgetRef = pdf.context.getObjectRef(field.acroField.getWidgets()[0].dict)!;
  const ctx = pdf.context;
  const root = ctx.nextRef();
  const doc = ctx.nextRef();
  const form = ctx.nextRef();
  const para = ctx.nextRef();
  ctx.assign(root, ctx.obj({ Type: 'StructTreeRoot', K: [doc] }));
  ctx.assign(doc, ctx.obj({ Type: 'StructElem', S: 'Document', P: root, K: [form, para] }));
  ctx.assign(
    form,
    ctx.obj({
      Type: 'StructElem',
      S: 'Form',
      P: doc,
      Pg: p1.ref,
      K: ctx.obj({ Type: 'OBJR', Obj: widgetRef, Pg: p1.ref }),
    })
  );
  ctx.assign(para, ctx.obj({ Type: 'StructElem', S: 'P', P: doc, Pg: p2.ref, K: [0] }));
  pdf.catalog.set(PDFName.of('StructTreeRoot'), root);
  pdf.catalog.set(PDFName.of('MarkInfo'), ctx.obj({ Marked: true }));
  pdf.catalog.set(PDFName.of('Lang'), PDFString.of('de-DE'));
  return Buffer.from(await pdf.save());
}

const page = (n: number, index: number, rotation: 0 | 90 | 180 | 270 = 0) => ({
  id: ID(n),
  source: 's1',
  index,
  rotation,
  width: 400,
  height: 600,
});

const filledName = (): Pick<PdfEdits, 'fields' | 'fieldStates'> => ({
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

async function exportWith(partial: Partial<PdfEdits> & { pages: PdfEdits['pages'] }) {
  const src = await taggedSource();
  const input: RenderInput = {
    edits: { v: 1, items: [], fields: [], fieldStates: {}, signatures: {}, ...partial },
    loadSource: async () => src,
    loadImage: async () => {
      throw new Error('no image');
    },
    comments: [],
  };
  const { bytes } = await renderEditedPdf(input);
  return PDFDocument.load(bytes, { updateMetadata: false });
}

/** Every /OBJR in the tag tree, resolved or not. */
function objrTargets(doc: PDFDocument): Array<{ resolved: boolean }> {
  const out: Array<{ resolved: boolean }> = [];
  const seen = new Set<PDFDict>();
  const walk = (value: PDFObject | undefined): void => {
    const node = value instanceof PDFRef ? doc.context.lookup(value) : value;
    if (node instanceof PDFArray) node.asArray().forEach(walk);
    else if (node instanceof PDFDict && !seen.has(node)) {
      seen.add(node);
      if (node.get(PDFName.of('Type')) === PDFName.of('OBJR')) {
        const target = node.get(PDFName.of('Obj'));
        out.push({ resolved: !(target instanceof PDFRef) || !!doc.context.lookup(target) });
      }
      walk(node.get(PDFName.of('K')));
    }
  };
  walk(doc.catalog.get(PDFName.of('StructTreeRoot')));
  return out;
}

const hasTags = (doc: PDFDocument) =>
  doc.catalog.has(PDFName.of('StructTreeRoot')) || doc.catalog.has(PDFName.of('MarkInfo'));

describe('PDF-Editor export keeps the original tags only for unchanged pages', () => {
  it('keeps StructTreeRoot, MarkInfo and Lang when only the form was filled', async () => {
    const out = await exportWith({ pages: [page(1, 0), page(2, 1)], ...filledName() });
    expect(out.catalog.has(PDFName.of('StructTreeRoot'))).toBe(true);
    expect(out.catalog.has(PDFName.of('MarkInfo'))).toBe(true);
    expect(String(out.catalog.get(PDFName.of('Lang')))).toContain('de-DE');
    expect(out.getForm().getFields()).toHaveLength(0);
  });

  it('leaves no tag reference pointing at a flattened widget', async () => {
    const out = await exportWith({ pages: [page(1, 0), page(2, 1)], ...filledName() });
    expect(objrTargets(out).every((t) => t.resolved)).toBe(true);
  });

  it('carries no document metadata or active catalog entries over from the source', async () => {
    const out = await exportWith({ pages: [page(1, 0), page(2, 1)], ...filledName() });
    expect(out.context.trailerInfo.Info).toBeUndefined();
    const everything = out.context
      .enumerateIndirectObjects()
      .map(([, obj]) => obj.toString())
      .join('\n');
    expect(everything).not.toContain(SECRET);
    expect(out.catalog.keys().map((k) => k.decodeText())).not.toContain('AcroForm');
  });

  it('keeps the tags when a page is only rotated', async () => {
    const out = await exportWith({ pages: [page(1, 0, 90), page(2, 1)] });
    expect(hasTags(out)).toBe(true);
    expect(out.getPage(0).getRotation().angle).toBe(90);
  });

  it('drops the tags when pages are reordered', async () => {
    const out = await exportWith({ pages: [page(2, 1), page(1, 0)], ...filledName() });
    expect(hasTags(out)).toBe(false);
  });

  it('drops the tags when a page is deleted', async () => {
    const out = await exportWith({ pages: [page(1, 0)] });
    expect(hasTags(out)).toBe(false);
  });

  it('drops the tags when a blank page is added', async () => {
    const blank = {
      id: ID(3),
      source: 'blank',
      index: 0,
      rotation: 0 as const,
      width: 400,
      height: 600,
    };
    const out = await exportWith({ pages: [page(1, 0), page(2, 1), blank] });
    expect(hasTags(out)).toBe(false);
  });

  it('drops the tags when text is drawn onto a page, not only a form filled', async () => {
    const out = await exportWith({
      pages: [page(1, 0), page(2, 1)],
      items: [
        {
          type: 'text',
          id: 't',
          pageId: ID(1),
          box: { x: 10, y: 20, w: 100, h: 20 },
          text: 'Notiz',
          fontSize: 12,
          bold: false,
          italic: false,
          underline: false,
          color: '#000000',
        },
      ],
    });
    expect(hasTags(out)).toBe(false);
  });

  it('drops the tags when an original signature field is signed', async () => {
    const signed = filledName();
    signed.fields = [
      ...signed.fields,
      {
        ...signed.fields[0],
        id: 'sig',
        name: 'unterschrift',
        label: 'Unterschrift',
        kind: 'signature',
      },
    ];
    const out = await exportWith({
      pages: [page(1, 0), page(2, 1)],
      ...signed,
      signatures: { sig: { mode: 'typed', text: 'Max Müller' } },
    });
    expect(hasTags(out)).toBe(false);
  });

  it('drops the tags when a field of its own is placed on a page', async () => {
    const own = filledName();
    own.fields = own.fields.map((f) => ({ ...f, origin: 'anchor' as const }));
    const out = await exportWith({ pages: [page(1, 0), page(2, 1)], ...own });
    expect(hasTags(out)).toBe(false);
  });

  it('drops the tags when anything is redacted', async () => {
    const out = await exportWith({
      pages: [page(1, 0), page(2, 1)],
      items: [{ type: 'redact', id: 'r', pageId: ID(1), rects: [{ x: 10, y: 20, w: 100, h: 40 }] }],
    });
    expect(hasTags(out)).toBe(false);
  });
});
