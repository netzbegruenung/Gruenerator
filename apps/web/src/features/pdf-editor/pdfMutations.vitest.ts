import { PDF_SEED_ORIGIN, PDF_YDOC_KEYS, readPdfEdits } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { transactChat, transactLocal } from './pdfMutations';
import { seededDoc, setFieldValue } from './testFixtures';
import { createPdfUndoManager } from './usePdfUndo';

const stateOf = (doc: Y.Doc) => readPdfEdits(doc)?.edits.fieldStates['f1']?.value ?? null;

describe('pdf undo', () => {
  it('undoes a local mutation', () => {
    const doc = seededDoc();
    const um = createPdfUndoManager(doc);
    transactLocal(doc, () => setFieldValue(doc, 'Anna'));
    expect(stateOf(doc)).toBe('Anna');
    um.undo();
    expect(stateOf(doc)).toBeNull();
    um.redo();
    expect(stateOf(doc)).toBe('Anna');
  });

  it('also undoes a chat fill', () => {
    const doc = seededDoc();
    const um = createPdfUndoManager(doc);
    transactChat(doc, () => setFieldValue(doc, 'Chat'));
    um.undo();
    expect(stateOf(doc)).toBeNull();
  });

  it('does not undo a change that arrived from another doc', () => {
    const doc = seededDoc();
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    const um = createPdfUndoManager(doc);
    setFieldValue(other, 'Remote');
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
    expect(stateOf(doc)).toBe('Remote');
    expect(um.undoStack).toHaveLength(0);
    um.undo();
    expect(stateOf(doc)).toBe('Remote');
  });

  it('has nothing to undo after a seed', () => {
    const doc = new Y.Doc();
    const um = createPdfUndoManager(doc);
    doc.transact(() => doc.getMap(PDF_YDOC_KEYS.meta).set('v', 1), PDF_SEED_ORIGIN);
    expect(um.undoStack).toHaveLength(0);
    expect(um.canUndo()).toBe(false);
  });
});
