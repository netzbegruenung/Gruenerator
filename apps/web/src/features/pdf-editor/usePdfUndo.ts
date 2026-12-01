import { PDF_CHAT_ORIGIN, PDF_LOCAL_ORIGIN, PDF_YDOC_KEYS } from '@gruenerator/contracts';
import { useCallback, useEffect, useState } from 'react';
import * as Y from 'yjs';

/**
 * Per-person undo: only transactions with the local or chat origin are
 * tracked, so remote updates and the seed are never undone.
 */
export function createPdfUndoManager(ydoc: Y.Doc): Y.UndoManager {
  return new Y.UndoManager(
    [
      ydoc.getArray(PDF_YDOC_KEYS.pages),
      ydoc.getArray(PDF_YDOC_KEYS.items),
      ydoc.getArray(PDF_YDOC_KEYS.fields),
      ydoc.getMap(PDF_YDOC_KEYS.fieldStates),
      ydoc.getMap(PDF_YDOC_KEYS.signatures),
    ],
    { trackedOrigins: new Set<unknown>([PDF_LOCAL_ORIGIN, PDF_CHAT_ORIGIN]) }
  );
}

export function usePdfUndo(ydoc: Y.Doc | null) {
  const [manager, setManager] = useState<Y.UndoManager | null>(null);
  const [flags, setFlags] = useState({ canUndo: false, canRedo: false });

  useEffect(() => {
    if (!ydoc) return;
    const um = createPdfUndoManager(ydoc);
    const sync = () =>
      setFlags({ canUndo: um.undoStack.length > 0, canRedo: um.redoStack.length > 0 });
    um.on('stack-item-added', sync);
    um.on('stack-item-popped', sync);
    um.on('stack-cleared', sync);
    setManager(um);
    sync();
    return () => {
      um.destroy();
      setManager(null);
      setFlags({ canUndo: false, canRedo: false });
    };
  }, [ydoc]);

  const undo = useCallback(() => {
    manager?.undo();
  }, [manager]);
  const redo = useCallback(() => {
    manager?.redo();
  }, [manager]);

  return { undo, redo, ...flags };
}
