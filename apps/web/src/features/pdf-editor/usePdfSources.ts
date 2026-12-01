import { useEffect, useState } from 'react';

import { resolveApiAssetUrl } from '../../utils/platform';
import { loadPdfJs } from '../notebook/citation-pdf/pdfDocument';

import type { PDFDocumentProxy } from 'pdfjs-dist';

const NO_DOCS: Record<string, PDFDocumentProxy> = {};

/**
 * One pdf.js document per source id that pages reference. Documents load by
 * range and are owned here (the citation viewer's shared cache evicts after
 * three, but a PDF-Editor document can have ten sources).
 */
export function usePdfSources(
  documentId: string,
  sourceIds: string[]
): Record<string, PDFDocumentProxy> {
  const [state, setState] = useState<{ scope: string; docs: Record<string, PDFDocumentProxy> }>({
    scope: '',
    docs: {},
  });
  const key = sourceIds.join('|');
  const scope = `${documentId}:${key}`;

  useEffect(() => {
    const wanted = key ? key.split('|') : [];
    let cancelled = false;
    const opened: { destroy: () => Promise<void> }[] = [];
    for (const sourceId of wanted) {
      void loadPdfJs()
        .then((pdfjs) => {
          const task = pdfjs.getDocument({
            url: resolveApiAssetUrl(
              `/api/pdf-documents/${documentId}/sources/${encodeURIComponent(sourceId)}`
            ),
            withCredentials: true,
            disableAutoFetch: true,
          });
          opened.push(task);
          return task.promise;
        })
        .then((doc) => {
          if (cancelled) return;
          setState((prev) => ({
            scope,
            docs: { ...(prev.scope === scope ? prev.docs : {}), [sourceId]: doc },
          }));
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
      for (const task of opened) void task.destroy().catch(() => undefined);
    };
  }, [documentId, key, scope]);

  return state.scope === scope ? state.docs : NO_DOCS;
}
