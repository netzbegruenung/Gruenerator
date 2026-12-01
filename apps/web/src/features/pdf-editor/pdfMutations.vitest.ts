import {
  PDF_SEED_ORIGIN,
  PDF_YDOC_KEYS,
  readPdfEdits,
} from '@gruenerator/contracts/pdf-editor-ydoc';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import {
  appendPages,
  deletePage,
  insertBlankAfter,
  movePage,
  rotatePage,
  transactChat,
  transactLocal,
} from './pdfMutations';
import { PAGE_ID, seededDoc, setFieldValue } from './testFixtures';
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

describe('page mutations', () => {
  const idOf = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

  function twoPageDoc() {
    const doc = seededDoc();
    const second = {
      id: idOf(2),
      source: 'blank',
      index: 0,
      rotation: 0 as const,
      width: 300,
      height: 400,
    };
    appendPages(doc, [second]);
    doc.transact(() => {
      const mk = (o: object) => {
        const m = new Y.Map<unknown>();
        for (const [k, v] of Object.entries(o)) m.set(k, v);
        return m;
      };
      doc
        .getArray(PDF_YDOC_KEYS.items)
        .push([mk({ id: 'i1', pageId: PAGE_ID }), mk({ id: 'i2', pageId: idOf(2) })]);
      doc.getArray(PDF_YDOC_KEYS.fields).push([mk({ id: 'f2', pageId: idOf(2) })]);
      doc.getMap(PDF_YDOC_KEYS.fieldStates).set('f2', mk({ value: 'x' }));
      doc.getMap(PDF_YDOC_KEYS.signatures).set('f2', { data: 'x' });
    });
    return doc;
  }
  const json = (doc: Y.Doc, key: string) =>
    (doc.getArray(key).toJSON() as { id: string }[]).map((e) => e.id);

  it('deletePage removes only that page and what hangs on it, in one undo step', () => {
    const doc = twoPageDoc();
    const um = createPdfUndoManager(doc);
    deletePage(doc, idOf(2));
    expect(json(doc, PDF_YDOC_KEYS.pages)).toEqual([PAGE_ID]);
    expect(json(doc, PDF_YDOC_KEYS.items)).toEqual(['i1']);
    expect(json(doc, PDF_YDOC_KEYS.fields)).toEqual(['f1']);
    expect(doc.getMap(PDF_YDOC_KEYS.fieldStates).has('f2')).toBe(false);
    expect(doc.getMap(PDF_YDOC_KEYS.signatures).has('f2')).toBe(false);
    um.undo();
    expect(json(doc, PDF_YDOC_KEYS.items)).toEqual(['i1', 'i2']);
    expect(doc.getMap(PDF_YDOC_KEYS.signatures).has('f2')).toBe(true);
  });

  it('never deletes the last page', () => {
    const doc = seededDoc();
    deletePage(doc, PAGE_ID);
    expect(json(doc, PDF_YDOC_KEYS.pages)).toEqual([PAGE_ID]);
  });

  it('four rotations are the identity', () => {
    const doc = seededDoc();
    const rot = () =>
      (doc.getArray(PDF_YDOC_KEYS.pages).toJSON() as { rotation: number }[])[0]!.rotation;
    rotatePage(doc, PAGE_ID);
    expect(rot()).toBe(90);
    for (let i = 0; i < 3; i++) rotatePage(doc, PAGE_ID);
    expect(rot()).toBe(0);
  });

  it('insertBlankAfter copies the size of the previous page', () => {
    const doc = twoPageDoc();
    const id = insertBlankAfter(doc, idOf(2))!;
    const pages = doc.getArray(PDF_YDOC_KEYS.pages).toJSON() as Record<string, unknown>[];
    expect(pages[2]).toMatchObject({ id, source: 'blank', rotation: 0, width: 300, height: 400 });
  });

  it('insertBlankAfter swaps the size after a sideways page', () => {
    const doc = twoPageDoc();
    rotatePage(doc, idOf(2));
    const id = insertBlankAfter(doc, idOf(2))!;
    const pages = doc.getArray(PDF_YDOC_KEYS.pages).toJSON() as Record<string, unknown>[];
    expect(pages[2]).toMatchObject({ id, rotation: 0, width: 400, height: 300 });
  });

  it('movePage reorders', () => {
    const doc = twoPageDoc();
    movePage(doc, PAGE_ID, 1);
    expect(json(doc, PDF_YDOC_KEYS.pages)).toEqual([idOf(2), PAGE_ID]);
  });
});
