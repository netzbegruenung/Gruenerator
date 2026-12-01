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
});
