/**
 * Field detection for the PDF editor: real AcroForm fields when the PDF has
 * usable ones, otherwise anchor fields derived from a flat form's labels.
 *
 * Anchor boxes (pdfAnchors) are relative to the page frame's bottom-left corner (the MediaBox
 * origin is already subtracted) and `y` is the box's bottom edge; they are converted to the editor's top-left
 * convention here using the page height.
 */
import { createHash } from 'node:crypto';

import { type PdfFieldDef, type PdfPageRef } from '@gruenerator/contracts';

import { detectAnchorFields } from '../pdfForm/pdfAnchors.js';
import { readFormFields, type PdfFormField } from '../pdfForm/pdfFormService.js';

type FieldKind = PdfFieldDef['kind'];

const ACRO_KIND: Record<PdfFormField['type'], FieldKind> = {
  text: 'text',
  checkbox: 'checkbox',
  radio: 'radio',
  dropdown: 'dropdown',
  optionlist: 'dropdown',
};

function anchorKind(label: string, base: 'text' | 'checkbox'): FieldKind {
  if (base === 'checkbox') return 'checkbox';
  const text = label.trim().replace(/[:.\s]+$/, '');
  if (/unterschrift/i.test(text)) return 'signature';
  if (/datum$/i.test(text)) return 'date';
  return 'text';
}

/**
 * A page with fewer anchors (with an empty box, not text, where the value goes) than this is
 * not a form page: a lone hit is a stray line of text,
 * and an ordinary text document must open in Bearbeiten, not as a "form".
 */
const MIN_ANCHORS_PER_PAGE = 2;

const ID_MAX = 64;

function acroId(name: string): string {
  const plain = `acro:${name}`;
  if (plain.length <= ID_MAX) return plain;
  return `acro:${createHash('sha256').update(name).digest('hex').slice(0, 16)}`;
}

export async function detectFields(bytes: Buffer, pages: PdfPageRef[]): Promise<PdfFieldDef[]> {
  const acro = (await readFormFields(bytes)).filter(
    (f) => f.renderable && !f.readOnly && f.widgets.length > 0
  );

  if (acro.length > 0) {
    const fields: PdfFieldDef[] = [];
    const used = new Set<string>();
    for (const f of acro) {
      const widget = f.widgets[0];
      const page = pages[widget.page];
      if (!page) continue;
      let id = acroId(f.name);
      for (let n = 2; used.has(id); n++) id = `${acroId(f.name)}~${n}`;
      used.add(id);
      fields.push({
        id,
        origin: 'acroform',
        name: f.name,
        label: f.label,
        kind: ACRO_KIND[f.type],
        options: f.options,
        pageId: page.id,
        box: { x: widget.x, y: widget.y, w: widget.w, h: widget.h },
      });
    }
    return fields;
  }

  const found = await detectAnchorFields(bytes);
  const countByPage = new Map<number, number>();
  for (const a of found) {
    if (a.emptyBelow) countByPage.set(a.box.page, (countByPage.get(a.box.page) ?? 0) + 1);
  }
  const anchors = found.filter((a) => (countByPage.get(a.box.page) ?? 0) >= MIN_ANCHORS_PER_PAGE);
  const perPage = new Map<number, number>();
  const fields: PdfFieldDef[] = [];
  for (const a of anchors) {
    const page = pages[a.box.page - 1];
    if (!page) continue;
    const index = perPage.get(a.box.page) ?? 0;
    perPage.set(a.box.page, index + 1);
    fields.push({
      id: `anchor:${a.box.page}:${index}`,
      origin: 'anchor',
      name: a.name,
      label: a.name,
      kind: anchorKind(a.name, a.kind),
      options: [],
      pageId: page.id,
      box: {
        x: a.box.x,
        y: page.height - (a.box.y + a.box.height),
        w: a.box.width,
        h: a.box.height,
      },
    });
  }
  return fields;
}
