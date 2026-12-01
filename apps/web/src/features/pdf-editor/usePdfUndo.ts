import {
  PDF_CHAT_ORIGIN,
  PDF_LOCAL_ORIGIN,
  PDF_YDOC_KEYS,
} from '@gruenerator/contracts/pdf-editor-ydoc';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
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
  // The manager unhooks itself when the doc is destroyed; creating it in render
  // (not in an effect) keeps StrictMode's effect re-run from killing it.
  const manager = useMemo(() => (ydoc ? createPdfUndoManager(ydoc) : null), [ydoc]);

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!manager) return () => {};
      manager.on('stack-item-added', onChange);
      manager.on('stack-item-popped', onChange);
      manager.on('stack-cleared', onChange);
      return () => {
        manager.off('stack-item-added', onChange);
        manager.off('stack-item-popped', onChange);
        manager.off('stack-cleared', onChange);
      };
    },
    [manager]
  );
  const flags = useSyncExternalStore(
    subscribe,
    () =>
      manager ? `${manager.undoStack.length > 0}|${manager.redoStack.length > 0}` : 'false|false',
    () => 'false|false'
  );

  const undo = useCallback(() => {
    manager?.undo();
  }, [manager]);
  const redo = useCallback(() => {
    manager?.redo();
  }, [manager]);

  return { undo, redo, canUndo: flags.startsWith('true'), canRedo: flags.endsWith('|true') };
}
