import { z } from 'zod';

/**
 * PDF-Editor data model. Coordinates are PDF points, origin top-left, in the
 * unrotated page frame (MediaBox); rotation lives only on `PdfPageRef`.
 */

export const pdfSourceSchema = z.object({
  id: z.string().min(1).max(40),
  filename: z.string(),
  pageCount: z.number().int().positive(),
  fileSize: z.number().int().positive(),
});
export type PdfSource = z.infer<typeof pdfSourceSchema>;

export const pdfPageRotationSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
]);

export const pdfPageRefSchema = z.object({
  id: z.string().uuid(),
  /** `PdfSource.id` or `'blank'`. */
  source: z.string(),
  index: z.number().int().min(0),
  rotation: pdfPageRotationSchema,
  width: z.number().positive(),
  height: z.number().positive(),
});
export type PdfPageRef = z.infer<typeof pdfPageRefSchema>;

export const pdfBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
});
export type PdfBox = z.infer<typeof pdfBoxSchema>;

export const pdfColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

const itemBase = { id: z.string().min(1).max(64), pageId: z.string().uuid() };
const lineWidth = z.number().min(0.5).max(20);
const rectsSchema = z.array(pdfBoxSchema).min(1).max(200);
// A redaction needs an area: a zero-width or zero-height rect blacks out nothing.
// Such rects are dropped, never the whole item — rejecting the item would also lose
// its valid rects, and the text under them would stay in the export.
const hasArea = (r: unknown) =>
  !(typeof r === 'object' && r !== null && 'w' in r && 'h' in r) ||
  !(typeof r.w === 'number' && typeof r.h === 'number') ||
  (r.w > 0 && r.h > 0);
const redactRectsSchema = z.preprocess(
  (rects) => (Array.isArray(rects) ? rects.filter(hasArea) : rects),
  z
    .array(pdfBoxSchema.extend({ w: z.number().positive(), h: z.number().positive() }))
    .min(1)
    .max(200)
);

export const pdfItemSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text'),
    ...itemBase,
    box: pdfBoxSchema,
    text: z.string().max(5000),
    fontSize: z.number().min(6).max(96),
    bold: z.boolean(),
    italic: z.boolean(),
    underline: z.boolean(),
    color: pdfColorSchema,
  }),
  z.object({
    type: z.literal('highlight'),
    ...itemBase,
    rects: rectsSchema,
    color: pdfColorSchema,
  }),
  z.object({
    type: z.literal('ink'),
    ...itemBase,
    paths: z.array(z.array(z.number())).min(1).max(200),
    color: pdfColorSchema,
    width: lineWidth,
  }),
  z.object({
    type: z.literal('shape'),
    ...itemBase,
    box: pdfBoxSchema,
    shape: z.enum(['rect', 'ellipse', 'line', 'arrow']),
    stroke: pdfColorSchema,
    fill: pdfColorSchema.nullable(),
    width: lineWidth,
  }),
  z.object({
    type: z.literal('image'),
    ...itemBase,
    box: pdfBoxSchema,
    imageId: z.string(),
  }),
  z.object({
    type: z.literal('redact'),
    ...itemBase,
    rects: redactRectsSchema,
  }),
]);
export type PdfItem = z.infer<typeof pdfItemSchema>;

export const pdfFieldDefSchema = z.object({
  id: z.string().min(1).max(64),
  origin: z.enum(['acroform', 'anchor']),
  name: z.string(),
  label: z.string(),
  kind: z.enum(['text', 'checkbox', 'radio', 'dropdown', 'date', 'signature']),
  options: z.array(z.string()),
  pageId: z.string().uuid(),
  box: pdfBoxSchema,
});
export type PdfFieldDef = z.infer<typeof pdfFieldDefSchema>;

export const pdfFieldStateSchema = z.object({
  value: z.string(),
  confirmed: z.boolean(),
  filledBy: z.enum(['person', 'gruenerator']),
});
export type PdfFieldState = z.infer<typeof pdfFieldStateSchema>;

export const pdfSignatureSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('drawn'), paths: z.array(z.array(z.number())) }),
  z.object({ mode: z.literal('typed'), text: z.string() }),
  z.object({ mode: z.literal('image'), imageId: z.string() }),
]);
export type PdfSignature = z.infer<typeof pdfSignatureSchema>;

export const pdfEditsSchema = z
  .object({
    v: z.literal(1),
    pages: z.array(pdfPageRefSchema).min(1).max(5000),
    items: z.array(pdfItemSchema).max(5000),
    fields: z.array(pdfFieldDefSchema).max(2000),
    fieldStates: z.record(z.string(), pdfFieldStateSchema),
    signatures: z.record(z.string(), pdfSignatureSchema),
  })
  .superRefine((edits, ctx) => {
    const pageIds = new Set(edits.pages.map((p) => p.id));
    const fieldIds = new Set(edits.fields.map((f) => f.id));
    edits.items.forEach((item, i) => {
      if (!pageIds.has(item.pageId)) {
        ctx.addIssue({ code: 'custom', path: ['items', i, 'pageId'], message: 'unknown pageId' });
      }
    });
    edits.fields.forEach((field, i) => {
      if (!pageIds.has(field.pageId)) {
        ctx.addIssue({ code: 'custom', path: ['fields', i, 'pageId'], message: 'unknown pageId' });
      }
    });
    for (const key of Object.keys(edits.fieldStates)) {
      if (!fieldIds.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['fieldStates', key], message: 'unknown field' });
      }
    }
    for (const key of Object.keys(edits.signatures)) {
      if (!fieldIds.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['signatures', key], message: 'unknown field' });
      }
    }
  });
export type PdfEdits = z.infer<typeof pdfEditsSchema>;

export const pdfFieldOpSchema = z.object({
  op: z.literal('set_field'),
  fieldId: z.string(),
  value: z.string(),
});
export type PdfFieldOp = z.infer<typeof pdfFieldOpSchema>;

export const pdfEditorErrorSchema = z.object({ error: z.string() });

export const pdfDocumentDtoSchema = z.object({
  title: z.string(),
  sources: z.array(pdfSourceSchema),
  canWrite: z.boolean(),
});
export type PdfDocumentDto = z.infer<typeof pdfDocumentDtoSchema>;

export const pdfCommentSchema = z.object({
  id: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  pageId: z.string().uuid(),
  x: z.number(),
  y: z.number(),
  authorId: z.string().uuid().nullable(),
  authorName: z.string().nullable(),
  body: z.string(),
  resolved: z.boolean(),
  createdAt: z.string(),
});
export type PdfComment = z.infer<typeof pdfCommentSchema>;

export const createPdfCommentBodySchema = z.object({
  pageId: z.string().uuid(),
  x: z.number().finite(),
  y: z.number().finite(),
  body: z.string().trim().min(1).max(2000),
  parentId: z.string().uuid().nullable().optional(),
});
export type CreatePdfCommentBody = z.infer<typeof createPdfCommentBodySchema>;

export const updatePdfCommentBodySchema = z.object({ resolved: z.boolean() });
