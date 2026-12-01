import { type PdfItem } from '@gruenerator/contracts';
import { PDF_YDOC_KEYS } from '@gruenerator/contracts/pdf-editor-ydoc';
import * as Y from 'yjs';

import { transactLocal } from './transact';

/** Fields of any item variant; `id` and `type` never change. */
export type PdfItemPatch = PdfItem extends infer I
  ? I extends PdfItem
    ? Partial<Omit<I, 'id' | 'type'>>
    : never
  : never;

/** Duplicates sit this far (PDF points) right and down of the original. */
export const DUPLICATE_OFFSET = 10;

const itemsOf = (ydoc: Y.Doc) => ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.items);

function toYMap(value: object): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(value)) m.set(k, v);
  return m;
}

function indexOfItem(ydoc: Y.Doc, id: string): number {
  return itemsOf(ydoc)
    .toArray()
    .findIndex((m) => m.get('id') === id);
}

/** Moves an item by (dx, dy) PDF points; returns the patch for `updateItem`. */
export function translateItem(item: PdfItem, dx: number, dy: number): PdfItemPatch {
  switch (item.type) {
    case 'text':
    case 'shape':
    case 'image':
      return { box: { ...item.box, x: item.box.x + dx, y: item.box.y + dy } };
    case 'highlight':
    case 'redact':
      return { rects: item.rects.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy })) };
    case 'ink':
      return {
        paths: item.paths.map((p) => p.map((v, i) => (i % 2 === 0 ? v + dx : v + dy))),
      };
  }
}

export function addItem(ydoc: Y.Doc, item: PdfItem): void {
  transactLocal(ydoc, () => {
    itemsOf(ydoc).push([toYMap(item)]);
  });
}

export function updateItem(ydoc: Y.Doc, id: string, patch: PdfItemPatch): void {
  transactLocal(ydoc, () => {
    const entry = itemsOf(ydoc).toArray()[indexOfItem(ydoc, id)];
    if (!entry) return;
    for (const [k, v] of Object.entries(patch)) entry.set(k, v);
  });
}

export function removeItem(ydoc: Y.Doc, id: string): void {
  transactLocal(ydoc, () => {
    const i = indexOfItem(ydoc, id);
    if (i >= 0) itemsOf(ydoc).delete(i, 1);
  });
}

/** The array order is the stacking order: 'front' = last, 'back' = first. */
export function moveItemZ(ydoc: Y.Doc, id: string, to: 'front' | 'back'): void {
  transactLocal(ydoc, () => {
    const arr = itemsOf(ydoc);
    const i = indexOfItem(ydoc, id);
    if (i < 0) return;
    const copy = toYMap(arr.get(i).toJSON());
    arr.delete(i, 1);
    if (to === 'front') arr.push([copy]);
    else arr.insert(0, [copy]);
  });
}

/** Returns the id of the copy, or null if the item does not exist. */
export function duplicateItem(ydoc: Y.Doc, id: string): string | null {
  const entry = itemsOf(ydoc).toArray()[indexOfItem(ydoc, id)];
  if (!entry) return null;
  const source = entry.toJSON() as PdfItem;
  const copy = {
    ...source,
    ...translateItem(source, DUPLICATE_OFFSET, DUPLICATE_OFFSET),
    id: crypto.randomUUID(),
  } as PdfItem;
  addItem(ydoc, copy);
  return copy.id;
}
