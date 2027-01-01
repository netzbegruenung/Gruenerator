import { type PdfEdits } from '@gruenerator/contracts';
import { PDF_YDOC_KEYS, seedPdfYdoc } from '@gruenerator/contracts/pdf-editor-ydoc';
import * as Y from 'yjs';

export const PAGE_ID = '11111111-1111-4111-8111-111111111111';

export const baseEdits: PdfEdits = {
  v: 1,
  pages: [{ id: PAGE_ID, source: 'blank', index: 0, rotation: 0, width: 595, height: 842 }],
  items: [],
  fields: [
    {
      id: 'f1',
      origin: 'acroform',
      name: 'name',
      label: 'Name',
      kind: 'text',
      options: [],
      pageId: PAGE_ID,
      box: { x: 10, y: 10, w: 100, h: 20 },
    },
  ],
  fieldStates: {},
  signatures: {},
};

export function seededDoc(): Y.Doc {
  const doc = new Y.Doc();
  seedPdfYdoc(doc, baseEdits);
  return doc;
}

export function setFieldValue(doc: Y.Doc, value: string): void {
  const m = new Y.Map<unknown>();
  m.set('value', value);
  m.set('confirmed', true);
  m.set('filledBy', 'person');
  doc.getMap<Y.Map<unknown>>(PDF_YDOC_KEYS.fieldStates).set('f1', m);
}
