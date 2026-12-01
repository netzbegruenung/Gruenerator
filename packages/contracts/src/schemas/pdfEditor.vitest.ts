import { describe, expect, it } from 'vitest';

import { pdfEditsSchema } from './pdfEditor.js';

import { sampleEdits } from '../__fixtures__/pdfEditsSample.js';

describe('pdfEditsSchema', () => {
  it('parses a full edits object', () => {
    expect(pdfEditsSchema.safeParse(sampleEdits()).success).toBe(true);
  });
  it('rejects v: 2, rotation 45, unknown type', () => {
    const e = sampleEdits();
    expect(pdfEditsSchema.safeParse({ ...e, v: 2 }).success).toBe(false);
    expect(
      pdfEditsSchema.safeParse({ ...e, pages: [{ ...e.pages[0], rotation: 45 }] }).success
    ).toBe(false);
    expect(
      pdfEditsSchema.safeParse({ ...e, items: [{ ...e.items[0], type: 'nope' }] }).success
    ).toBe(false);
  });
  it('rejects dangling references', () => {
    const e = sampleEdits();
    const other = '22222222-2222-4222-8222-222222222222';
    expect(
      pdfEditsSchema.safeParse({ ...e, items: [{ ...e.items[0], pageId: other }] }).success
    ).toBe(false);
    expect(
      pdfEditsSchema.safeParse({ ...e, fieldStates: { ghost: e.fieldStates.f1 } }).success
    ).toBe(false);
  });
  it('rejects a redact rect without area', () => {
    const e = sampleEdits();
    const redact = (w: number, h: number) => ({
      type: 'redact' as const,
      id: 'r1',
      pageId: e.pages[0]!.id,
      rects: [{ x: 0, y: 0, w, h }],
    });
    expect(pdfEditsSchema.safeParse({ ...e, items: [redact(10, 10)] }).success).toBe(true);
    expect(pdfEditsSchema.safeParse({ ...e, items: [redact(10, 0)] }).success).toBe(false);
    expect(pdfEditsSchema.safeParse({ ...e, items: [redact(0, 10)] }).success).toBe(false);
  });
  it('keeps the valid rects of a redaction that also has a rect without area', () => {
    const e = sampleEdits();
    const item = {
      type: 'redact' as const,
      id: 'r1',
      pageId: e.pages[0]!.id,
      rects: [
        { x: 0, y: 0, w: 10, h: 10 },
        { x: 20, y: 20, w: 0, h: 5 },
      ],
    };
    const parsed = pdfEditsSchema.parse({ ...e, items: [item] });
    expect(parsed.items[0]).toMatchObject({ rects: [{ x: 0, y: 0, w: 10, h: 10 }] });
  });
});
