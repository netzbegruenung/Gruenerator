import { useEffect, useMemo, useRef, useState } from 'react';

import { resolveApiAssetUrl } from '../../utils/platform';
import { loadPdfJs } from '../notebook/citation-pdf/pdfDocument';

import { pdfApiPath } from './pdfApiPath';

import type { PDFDocumentProxy } from 'pdfjs-dist';

const NO_DOCS: Record<string, PDFDocumentProxy> = {};

interface Opened {
  cancelled: boolean;
  destroy: () => Promise<void>;
}

/**
 * One pdf.js document per source id that pages reference. Documents load by
 * range and are owned here (the citation viewer's shared cache evicts after
 * three, but a PDF-Editor document can have ten sources). Adding a source
 * leaves the documents of the unchanged sources open.
 */
export function usePdfSources(
  documentId: string,
  sourceIds: string[],
  guest = false
): Record<string, PDFDocumentProxy> {
  const [state, setState] = useState<{
    documentId: string;
    docs: Record<string, PDFDocumentProxy>;
  }>({ documentId: '', docs: {} });
  const key = sourceIds.join('|');
  const pool = useRef<{ documentId: string; opened: Map<string, Opened> }>({
    documentId,
    opened: new Map(),
  });

  useEffect(() => {
    const wanted = key ? key.split('|') : [];
    const current = pool.current;
    const release = (id: string) => {
      const entry = current.opened.get(id);
      if (!entry) return;
      entry.cancelled = true;
      void entry.destroy().catch(() => undefined);
      current.opened.delete(id);
    };
    if (current.documentId !== documentId) {
      for (const id of [...current.opened.keys()]) release(id);
      current.documentId = documentId;
    }
    for (const id of [...current.opened.keys()]) if (!wanted.includes(id)) release(id);

    for (const sourceId of wanted) {
      if (current.opened.has(sourceId)) continue;
      const entry: Opened = { cancelled: false, destroy: () => Promise.resolve() };
      current.opened.set(sourceId, entry);
      void loadPdfJs()
        .then((pdfjs) => {
          if (entry.cancelled) return null;
          const task = pdfjs.getDocument({
            url: resolveApiAssetUrl(
              `${pdfApiPath(documentId, guest)}/sources/${encodeURIComponent(sourceId)}`
            ),
            withCredentials: true,
            disableAutoFetch: true,
          });
          entry.destroy = () => task.destroy();
          return task.promise;
        })
        .then((doc) => {
          if (!doc || entry.cancelled) return;
          setState((prev) => ({
            documentId,
            docs: { ...(prev.documentId === documentId ? prev.docs : {}), [sourceId]: doc },
          }));
        })
        .catch(() => undefined);
    }
  }, [documentId, key, guest]);

  // Everything is released when the page goes away.
  useEffect(() => {
    const current = pool.current;
    return () => {
      for (const entry of current.opened.values()) {
        entry.cancelled = true;
        void entry.destroy().catch(() => undefined);
      }
      current.opened.clear();
    };
  }, []);

  return useMemo(() => {
    if (state.documentId !== documentId) return NO_DOCS;
    const wanted = new Set(key ? key.split('|') : []);
    const entries = Object.entries(state.docs).filter(([id]) => wanted.has(id));
    return entries.length === 0 ? NO_DOCS : Object.fromEntries(entries);
  }, [state, documentId, key]);
}
