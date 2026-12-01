import { type PdfEdits } from '@gruenerator/contracts';
import { PDF_YDOC_KEYS, readPdfEdits } from '@gruenerator/contracts/pdf-editor-ydoc';
import { useCallback, useRef, useSyncExternalStore } from 'react';

import type * as Y from 'yjs';

/**
 * The validated edits of the Y.Doc. Subscribes with `observeDeep` to every
 * root and re-reads only after a change, so an unchanged doc gives the same
 * object back (stable for memoised children).
 */
export function usePdfEdits(ydoc: Y.Doc | null): PdfEdits | null {
  const version = useRef(0);
  const cache = useRef<{ doc: Y.Doc | null; version: number; value: PdfEdits | null } | null>(null);

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!ydoc) return () => {};
      // `any`: the observed roots are Y.Map and Y.Array, whose event types differ (invariant in AbstractType).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const roots: Y.AbstractType<any>[] = [
        ydoc.getMap(PDF_YDOC_KEYS.meta),
        ydoc.getArray(PDF_YDOC_KEYS.pages),
        ydoc.getArray(PDF_YDOC_KEYS.items),
        ydoc.getArray(PDF_YDOC_KEYS.fields),
        ydoc.getMap(PDF_YDOC_KEYS.fieldStates),
        ydoc.getMap(PDF_YDOC_KEYS.signatures),
      ];
      const handler = () => {
        version.current += 1;
        onChange();
      };
      for (const root of roots) root.observeDeep(handler);
      // Roots may have changed between render and subscribe.
      handler();
      return () => {
        for (const root of roots) root.unobserveDeep(handler);
      };
    },
    [ydoc]
  );

  const getSnapshot = useCallback((): PdfEdits | null => {
    const hit = cache.current;
    if (hit && hit.doc === ydoc && hit.version === version.current) return hit.value;
    const value = ydoc ? (readPdfEdits(ydoc)?.edits ?? null) : null;
    cache.current = { doc: ydoc, version: version.current, value };
    return value;
  }, [ydoc]);

  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
