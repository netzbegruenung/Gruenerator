import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';

import { PDF_YDOC_KEYS, readPdfEdits, seedPdfYdoc } from './pdfEditorYdoc.js';
import { sampleEdits } from './__fixtures__/pdfEditsSample.js';

function seeded() {
  const ydoc = new Y.Doc();
  const edits = sampleEdits();
  seedPdfYdoc(ydoc, edits);
  return { ydoc, edits };
}

describe('pdf ydoc', () => {
  it('round-trips seed -> read', () => {
    const { ydoc, edits } = seeded();
    expect(readPdfEdits(ydoc)).toEqual({ edits, dropped: 0 });
  });
  it('drops an invalid item', () => {
    const { ydoc, edits } = seeded();
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries({ ...edits.items[0], id: 'bad', fontSize: 500 }))
      m.set(k, v);
    ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.items).push([m]);
    const r = readPdfEdits(ydoc);
    expect(r?.dropped).toBe(1);
    expect(r?.edits.items).toHaveLength(edits.items.length);
  });
  it('drops an item with unknown pageId', () => {
    const { ydoc, edits } = seeded();
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries({
      ...edits.items[0],
      id: 'x',
      pageId: '22222222-2222-4222-8222-222222222222',
    }))
      m.set(k, v);
    ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.items).push([m]);
    expect(readPdfEdits(ydoc)?.dropped).toBe(1);
  });
  it('drops a fieldState without field', () => {
    const { ydoc } = seeded();
    const m = new Y.Map<unknown>();
    m.set('value', 'v');
    m.set('confirmed', true);
    m.set('filledBy', 'person');
    ydoc.getMap<Y.Map<unknown>>(PDF_YDOC_KEYS.fieldStates).set('ghost', m);
    const r = readPdfEdits(ydoc);
    expect(r?.dropped).toBe(1);
    expect(Object.keys(r?.edits.fieldStates ?? {})).toEqual(['f1']);
  });
  it('returns null when no valid page survives', () => {
    const ydoc = new Y.Doc();
    seedPdfYdoc(ydoc, { ...sampleEdits(), pages: [] });
    const bad = new Y.Map<unknown>();
    bad.set('id', 'not-a-uuid');
    ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.pages).push([bad]);
    expect(readPdfEdits(ydoc)).toBeNull();
  });
  it('returns null for an empty doc', () => {
    expect(readPdfEdits(new Y.Doc())).toBeNull();
  });
});
