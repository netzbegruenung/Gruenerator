import { type PdfPageRef } from '@gruenerator/contracts';
import { PDF_YDOC_KEYS } from '@gruenerator/contracts/pdf-editor-ydoc';
import * as Y from 'yjs';

import { transactLocal } from './transact';

function pageMaps(ydoc: Y.Doc): Y.Array<Y.Map<unknown>> {
  return ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.pages);
}

function indexOfPage(arr: Y.Array<Y.Map<unknown>>, pageId: string): number {
  return arr.toArray().findIndex((m) => m.get('id') === pageId);
}

function toYMap(value: object): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(value)) m.set(k, v);
  return m;
}

/** Turns a page by 90 degrees; four turns are the identity. */
export function rotatePage(ydoc: Y.Doc, pageId: string): void {
  const page = pageMaps(ydoc)
    .toArray()
    .find((m) => m.get('id') === pageId);
  if (!page) return;
  const current = Number(page.get('rotation')) || 0;
  transactLocal(ydoc, () => page.set('rotation', (current + 90) % 360));
}

/** Inserts a blank page with the size of the page it follows. Returns the new id. */
export function insertBlankAfter(ydoc: Y.Doc, pageId: string): string | null {
  const arr = pageMaps(ydoc);
  const i = indexOfPage(arr, pageId);
  const ref = i >= 0 ? arr.get(i) : null;
  if (!ref) return null;
  const id = crypto.randomUUID();
  const rotation = Number(ref.get('rotation'));
  const sideways = rotation === 90 || rotation === 270;
  const blank: PdfPageRef = {
    id,
    source: 'blank',
    index: 0,
    rotation: 0,
    // The blank page opens upright, so a neighbour shown sideways hands over its visible size.
    ...(sideways
      ? { width: Number(ref.get('height')), height: Number(ref.get('width')) }
      : { width: Number(ref.get('width')), height: Number(ref.get('height')) }),
  };
  transactLocal(ydoc, () => arr.insert(i + 1, [toYMap(blank)]));
  return id;
}

/**
 * Removes a page together with everything that hangs on it: items, fields,
 * and the fieldStates/signatures of those fields. One transaction, so one undo.
 * The last page is never removed.
 */
export function deletePage(ydoc: Y.Doc, pageId: string): void {
  const arr = pageMaps(ydoc);
  const i = indexOfPage(arr, pageId);
  if (i < 0 || arr.length <= 1) return;
  transactLocal(ydoc, () => {
    const items = ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.items);
    const fields = ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.fields);
    const fieldStates = ydoc.getMap<unknown>(PDF_YDOC_KEYS.fieldStates);
    const signatures = ydoc.getMap<unknown>(PDF_YDOC_KEYS.signatures);

    const removeWhere = (list: Y.Array<Y.Map<unknown>>, onRemove?: (m: Y.Map<unknown>) => void) => {
      for (let k = list.length - 1; k >= 0; k--) {
        const m = list.get(k);
        if (m.get('pageId') !== pageId) continue;
        onRemove?.(m);
        list.delete(k, 1);
      }
    };
    removeWhere(items);
    removeWhere(fields, (m) => {
      const fieldId = String(m.get('id'));
      fieldStates.delete(fieldId);
      signatures.delete(fieldId);
    });
    arr.delete(i, 1);
  });
}

/** Moves a page to `toIndex` (clamped). */
export function movePage(ydoc: Y.Doc, pageId: string, toIndex: number): void {
  const arr = pageMaps(ydoc);
  const from = indexOfPage(arr, pageId);
  const to = Math.max(0, Math.min(arr.length - 1, toIndex));
  if (from < 0 || from === to) return;
  const snapshot = arr.get(from).toJSON() as object;
  transactLocal(ydoc, () => {
    arr.delete(from, 1);
    arr.insert(to, [toYMap(snapshot)]);
  });
}

/** Appends the pages the `POST …/sources` response describes. */
export function appendPages(ydoc: Y.Doc, pages: PdfPageRef[]): void {
  if (pages.length === 0) return;
  transactLocal(ydoc, () => pageMaps(ydoc).push(pages.map(toYMap)));
}
