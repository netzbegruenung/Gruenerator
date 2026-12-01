import { describe, expect, it } from 'vitest';

import { pdfEditsSchema } from './pdfEditor.js';

const pageId = '11111111-1111-4111-8111-111111111111';
const box = { x: 1, y: 2, w: 3, h: 4 };

export function sampleEdits() {
  return {
    v: 1 as const,
    pages: [
      { id: pageId, source: 'blank', index: 0, rotation: 0 as const, width: 595, height: 842 },
    ],
    items: [
      {
        type: 'text' as const,
        id: 'a',
        pageId,
        box,
        text: 'Hi',
        fontSize: 12,
        bold: false,
        italic: false,
        underline: false,
        color: '#000000',
      },
      { type: 'highlight' as const, id: 'b', pageId, rects: [box], color: '#ffff00' },
      { type: 'ink' as const, id: 'c', pageId, paths: [[1, 2, 3, 4]], color: '#123abc', width: 2 },
      {
        type: 'shape' as const,
        id: 'd',
        pageId,
        box,
        shape: 'arrow' as const,
        stroke: '#000000',
        fill: null,
        width: 1,
      },
      { type: 'image' as const, id: 'e', pageId, box, imageId: 'img1' },
      { type: 'redact' as const, id: 'f', pageId, rects: [box] },
    ],
    fields: [
      {
        id: 'f1',
        origin: 'acroform' as const,
        name: 'n',
        label: 'Name',
        kind: 'text' as const,
        options: [],
        pageId,
        box,
      },
    ],
    fieldStates: { f1: { value: 'x', confirmed: true, filledBy: 'person' as const } },
    signatures: { f1: { mode: 'typed' as const, text: 'Max' } },
  };
}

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
});
