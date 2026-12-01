/**
 * Y.Doc layout for PDF-Editor documents. The Y.Doc IS the state: one Y.Map per
 * page/item/field (plain JSON values inside), so concurrent edits merge per
 * entry. Reading validates entry by entry and never throws on bad data.
 */
import * as Y from 'yjs';

import {
  type PdfEdits,
  type PdfFieldDef,
  type PdfFieldState,
  type PdfItem,
  type PdfPageRef,
  type PdfSignature,
  pdfFieldDefSchema,
  pdfFieldStateSchema,
  pdfItemSchema,
  pdfPageRefSchema,
  pdfSignatureSchema,
} from './schemas/pdfEditor.js';

export const PDF_YDOC_KEYS = {
  meta: 'pdfMeta',
  pages: 'pdfPages',
  items: 'pdfItems',
  fields: 'pdfFields',
  fieldStates: 'pdfFieldStates',
  signatures: 'pdfSignatures',
} as const;

export const PDF_DOC_VERSION = 1;

/** Origins: local + chat edits are tracked by the UndoManager, the seed is not. */
export const PDF_LOCAL_ORIGIN = 'pdf-local';
export const PDF_CHAT_ORIGIN = 'pdf-chat';
export const PDF_SEED_ORIGIN = 'pdf-seed';

function toYMap(value: object): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(value)) m.set(k, v);
  return m;
}

export function seedPdfYdoc(ydoc: Y.Doc, edits: PdfEdits): void {
  ydoc.transact(() => {
    ydoc.getMap<unknown>(PDF_YDOC_KEYS.meta).set('v', PDF_DOC_VERSION);
    ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.pages).push(edits.pages.map(toYMap));
    ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.items).push(edits.items.map(toYMap));
    ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.fields).push(edits.fields.map(toYMap));
    const states = ydoc.getMap<Y.Map<unknown>>(PDF_YDOC_KEYS.fieldStates);
    for (const [id, state] of Object.entries(edits.fieldStates)) states.set(id, toYMap(state));
    const sigs = ydoc.getMap<unknown>(PDF_YDOC_KEYS.signatures);
    for (const [id, sig] of Object.entries(edits.signatures)) sigs.set(id, sig);
  }, PDF_SEED_ORIGIN);
}

function plain(value: unknown): unknown {
  return value instanceof Y.AbstractType ? value.toJSON() : value;
}

export function readPdfEdits(ydoc: Y.Doc): { edits: PdfEdits; dropped: number } | null {
  if (ydoc.getMap<unknown>(PDF_YDOC_KEYS.meta).get('v') == null) return null;

  let dropped = 0;
  const readArray = <T>(
    key: string,
    parse: (v: unknown) => { success: true; data: T } | { success: false }
  ): T[] => {
    const out: T[] = [];
    for (const entry of ydoc.getArray<unknown>(key).toArray()) {
      const r = parse(plain(entry));
      if (r.success) out.push(r.data);
      else dropped++;
    }
    return out;
  };

  const pages = readArray<PdfPageRef>(PDF_YDOC_KEYS.pages, (v) => pdfPageRefSchema.safeParse(v));
  if (pages.length === 0) return null;
  const pageIds = new Set(pages.map((p) => p.id));
  const onKnownPage = <T extends { pageId: string }>(list: T[]): T[] =>
    list.filter((e) => {
      if (pageIds.has(e.pageId)) return true;
      dropped++;
      return false;
    });

  const items = onKnownPage(
    readArray<PdfItem>(PDF_YDOC_KEYS.items, (v) => pdfItemSchema.safeParse(v))
  );
  const fields = onKnownPage(
    readArray<PdfFieldDef>(PDF_YDOC_KEYS.fields, (v) => pdfFieldDefSchema.safeParse(v))
  );
  const fieldIds = new Set(fields.map((f) => f.id));

  const readRecord = <T>(
    key: string,
    parse: (v: unknown) => { success: true; data: T } | { success: false }
  ): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const [id, entry] of ydoc.getMap<unknown>(key).entries()) {
      const r = fieldIds.has(id) ? parse(plain(entry)) : { success: false as const };
      if (r.success) out[id] = r.data;
      else dropped++;
    }
    return out;
  };

  const fieldStates = readRecord<PdfFieldState>(PDF_YDOC_KEYS.fieldStates, (v) =>
    pdfFieldStateSchema.safeParse(v)
  );
  const signatures = readRecord<PdfSignature>(PDF_YDOC_KEYS.signatures, (v) =>
    pdfSignatureSchema.safeParse(v)
  );

  return { edits: { v: 1, pages, items, fields, fieldStates, signatures }, dropped };
}
