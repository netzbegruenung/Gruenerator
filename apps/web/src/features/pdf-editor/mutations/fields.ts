import { type PdfBox, type PdfFieldState, type PdfSignature } from '@gruenerator/contracts';
import {
  PDF_CHAT_ORIGIN,
  PDF_LOCAL_ORIGIN,
  PDF_YDOC_KEYS,
} from '@gruenerator/contracts/pdf-editor-ydoc';
import * as Y from 'yjs';

type FieldOrigin = typeof PDF_LOCAL_ORIGIN | typeof PDF_CHAT_ORIGIN;

const fieldMaps = (ydoc: Y.Doc) => ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.fields);
const stateMap = (ydoc: Y.Doc) => ydoc.getMap<Y.Map<unknown>>(PDF_YDOC_KEYS.fieldStates);

function findField(ydoc: Y.Doc, fieldId: string): Y.Map<unknown> | null {
  for (const entry of fieldMaps(ydoc).toArray()) {
    if (entry.get('id') === fieldId) return entry;
  }
  return null;
}

function writeState(ydoc: Y.Doc, fieldId: string, patch: Partial<PdfFieldState>): void {
  const states = stateMap(ydoc);
  let m = states.get(fieldId);
  if (!m) {
    m = new Y.Map<unknown>();
    m.set('value', '');
    m.set('confirmed', false);
    m.set('filledBy', 'person');
    states.set(fieldId, m);
  }
  for (const [k, v] of Object.entries(patch)) m.set(k, v);
}

/**
 * Sets a field value. `origin` decides who filled it. A form field (acroform)
 * is confirmed by being filled; a detected anchor keeps its confirmation until
 * the person checks the position.
 */
export function setFieldValue(ydoc: Y.Doc, fieldId: string, value: string, origin: FieldOrigin) {
  const field = findField(ydoc, fieldId);
  if (!field) return;
  ydoc.transact(() => {
    const confirmed = field.get('origin') === 'acroform' ? true : undefined;
    writeState(ydoc, fieldId, {
      value,
      filledBy: origin === PDF_CHAT_ORIGIN ? 'gruenerator' : 'person',
      ...(confirmed === undefined ? {} : { confirmed }),
    });
  }, origin);
}

export function confirmField(ydoc: Y.Doc, fieldId: string): void {
  if (!findField(ydoc, fieldId)) return;
  ydoc.transact(() => writeState(ydoc, fieldId, { confirmed: true }), PDF_LOCAL_ORIGIN);
}

export function confirmAllFields(ydoc: Y.Doc): void {
  ydoc.transact(() => {
    for (const field of fieldMaps(ydoc).toArray()) {
      const id = field.get('id');
      if (typeof id !== 'string' || field.get('origin') !== 'anchor') continue;
      if (stateMap(ydoc).get(id)?.get('confirmed') === true) continue;
      writeState(ydoc, id, { confirmed: true });
    }
  }, PDF_LOCAL_ORIGIN);
}

/**
 * Moves a field's box. A drag places the field in one gesture, so by default it counts as
 * confirmed. Typed values come one at a time (`confirm: false`): confirming after the first
 * would move the field to another list group mid-edit and take the focus with it.
 */
export function moveFieldBox(
  ydoc: Y.Doc,
  fieldId: string,
  box: PdfBox,
  { confirm = true }: { confirm?: boolean } = {}
): void {
  const field = findField(ydoc, fieldId);
  if (!field) return;
  ydoc.transact(() => {
    field.set('box', { x: box.x, y: box.y, w: box.w, h: box.h });
    if (confirm) writeState(ydoc, fieldId, { confirmed: true });
  }, PDF_LOCAL_ORIGIN);
}

/** Stores the signature of a signature field; its state value marks it as filled. */
export function setSignature(ydoc: Y.Doc, fieldId: string, signature: PdfSignature): void {
  if (!findField(ydoc, fieldId)) return;
  ydoc.transact(() => {
    ydoc.getMap<unknown>(PDF_YDOC_KEYS.signatures).set(fieldId, signature);
    writeState(ydoc, fieldId, { value: 'signiert', filledBy: 'person', confirmed: true });
  }, PDF_LOCAL_ORIGIN);
}

/** Inserts an `image` item (the signature tool). Returns the item id. */
export function placeSignatureImage(
  ydoc: Y.Doc,
  pageId: string,
  box: PdfBox,
  imageId: string
): string {
  const id = crypto.randomUUID();
  const item = new Y.Map<unknown>();
  item.set('type', 'image');
  item.set('id', id);
  item.set('pageId', pageId);
  item.set('box', { x: box.x, y: box.y, w: box.w, h: box.h });
  item.set('imageId', imageId);
  ydoc.transact(() => {
    ydoc.getArray<Y.Map<unknown>>(PDF_YDOC_KEYS.items).push([item]);
  }, PDF_LOCAL_ORIGIN);
  return id;
}
