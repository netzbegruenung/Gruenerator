import { PDF_CHAT_ORIGIN, PDF_LOCAL_ORIGIN } from '@gruenerator/contracts/pdf-editor-ydoc';

import type * as Y from 'yjs';

/** A person's own edit. The UndoManager tracks it. */
export function transactLocal(ydoc: Y.Doc, fn: () => void): void {
  ydoc.transact(fn, PDF_LOCAL_ORIGIN);
}

/** A value written from the chat. Tracked as well, so Strg+Z takes a chat fill back. */
export function transactChat(ydoc: Y.Doc, fn: () => void): void {
  ydoc.transact(fn, PDF_CHAT_ORIGIN);
}
