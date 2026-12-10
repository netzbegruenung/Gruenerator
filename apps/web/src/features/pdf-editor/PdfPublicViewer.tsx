import { EditorTopBar } from '@gruenerator/shared/components/EditorTopBar';
import { Skeleton, useAnnouncement } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FiDownload } from 'react-icons/fi';
import { useParams } from 'react-router-dom';
import { z } from 'zod';

import { platformFetch } from '../../utils/platformFetch';
import { loadPdfJs } from '../notebook/citation-pdf/pdfDocument';

import { exportError, PdfExportError, saveBlob } from './downloadPdf';
import { PdfPageView } from './PdfPageView';
import { PDF_ZOOM_STEPS } from './pdfUiStore';

import type { PdfPageRef } from '@gruenerator/contracts';
import type { PDFDocumentProxy } from 'pdfjs-dist';

const NOT_PUBLIC_MESSAGE = 'Dieses PDF ist nicht öffentlich oder wurde gelöscht.';
const LOAD_ERROR_MESSAGE = 'PDF konnte nicht geladen werden.';

const metaSchema = z.object({ title: z.string() });

type Rotation = PdfPageRef['rotation'];

type ViewState =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: boolean }
  | { status: 'ready'; doc: PDFDocumentProxy; pages: PdfPageRef[]; blob: Blob };

/** The pages of the rendered export; its rotation is already baked into the viewport. */
async function pageRefs(doc: PDFDocumentProxy): Promise<PdfPageRef[]> {
  const refs: PdfPageRef[] = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const viewport = (await doc.getPage(n)).getViewport({ scale: 1 });
    const turned = viewport.rotation === 90 || viewport.rotation === 270;
    refs.push({
      id: `export-${n}`,
      source: 'export',
      index: n - 1,
      rotation: (((viewport.rotation % 360) + 360) % 360) as Rotation,
      width: turned ? viewport.height : viewport.width,
      height: turned ? viewport.width : viewport.height,
    });
  }
  return refs;
}

function PageSkeleton() {
  return (
    <div className="flex flex-col h-full" role="status" aria-label="PDF wird geladen">
      <div className="flex items-center gap-sm px-md py-xs border-b border-grey-200 dark:border-grey-700">
        <Skeleton className="h-5 w-48" />
      </div>
      <div className="flex-1 flex justify-center p-lg">
        <Skeleton className="h-[40rem] w-[28rem] max-w-full" />
      </div>
    </div>
  );
}

/**
 * Guests of a public PDF link see only the rendered export (redaction burned in, forms flattened,
 * no comments) — no Yjs room, no source bytes. The same blob serves the page view and the download.
 */
export default function PdfPublicViewer() {
  const { id = '' } = useParams<{ id: string }>();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ViewState>({ status: 'loading' });
  const [zoom, setZoom] = useState(1);
  useAnnouncement(`${Math.round(zoom * 100)} %`, 'polite');
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
  const opened = useRef<(() => Promise<void>) | null>(null);

  const meta = useQuery({
    queryKey: ['pdf-public-meta', id],
    queryFn: async () => {
      const res = await platformFetch(`/api/pdf-documents/public/${id}`, {
        credentials: 'include',
      });
      if (res.status === 404) throw new Error(NOT_PUBLIC_MESSAGE);
      if (!res.ok) throw new Error(LOAD_ERROR_MESSAGE);
      return metaSchema.parse(await res.json());
    },
    enabled: !!id,
    retry: false,
  });

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await platformFetch(`/api/pdf-documents/public/${id}/export`, {
          credentials: 'include',
        });
        if (cancelled) return;
        if (res.status === 404) {
          setState({ status: 'error', message: NOT_PUBLIC_MESSAGE, retry: false });
          return;
        }
        if (!res.ok) {
          const error = await exportError(res);
          if (cancelled) return;
          setState({
            status: 'error',
            message: error instanceof PdfExportError ? error.message : LOAD_ERROR_MESSAGE,
            retry: res.status !== 422,
          });
          return;
        }
        const blob = await res.blob();
        const pdfjs = await loadPdfJs();
        const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
        const destroy = () => task.destroy();
        const doc = await task.promise;
        if (cancelled) {
          void destroy().catch(() => undefined);
          return;
        }
        opened.current = destroy;
        setState({ status: 'ready', doc, pages: await pageRefs(doc), blob });
      } catch {
        if (!cancelled) setState({ status: 'error', message: LOAD_ERROR_MESSAGE, retry: true });
      }
    })();
    return () => {
      cancelled = true;
      void opened.current?.().catch(() => undefined);
      opened.current = null;
    };
  }, [id, attempt]);

  const zoomBy = useCallback((direction: 1 | -1) => {
    setZoom((current) => {
      const steps = direction === 1 ? PDF_ZOOM_STEPS : [...PDF_ZOOM_STEPS].reverse();
      return steps.find((z) => (direction === 1 ? z > current : z < current)) ?? current;
    });
  }, []);

  const title = meta.data?.title ?? '';

  if (meta.isError || (state.status === 'error' && !state.retry)) {
    const message =
      state.status === 'error' && !state.retry
        ? state.message
        : meta.error instanceof Error
          ? meta.error.message
          : LOAD_ERROR_MESSAGE;
    return (
      <div role="alert" className="p-lg text-center">
        {message}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-dvh bg-background">
      <EditorTopBar
        title={title}
        rightActions={
          <>
            <div className="flex items-center py-1 px-2.5 text-[0.75rem] rounded-full bg-grey-100/60 dark:bg-grey-800/40 text-grey-600 dark:text-grey-400 border border-grey-200/50 dark:border-grey-700/50">
              Lesezugriff
            </div>
            {state.status === 'ready' && (
              <button
                type="button"
                className="glass-btn"
                onClick={() => saveBlob(state.blob, title || 'PDF')}
                aria-label="Herunterladen"
                title="Herunterladen"
              >
                <FiDownload />
              </button>
            )}
          </>
        }
      />

      {state.status === 'loading' ? (
        <PageSkeleton />
      ) : state.status === 'error' ? (
        <div role="alert" className="p-lg text-center flex flex-col items-center gap-sm">
          <p>{state.message}</p>
          <button
            type="button"
            className="glass-btn"
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            Erneut versuchen
          </button>
        </div>
      ) : (
        <div className="flex flex-col flex-1 min-w-0 min-h-0">
          <div
            ref={setScrollRoot}
            className="flex-1 overflow-auto bg-grey-100 dark:bg-grey-900 p-md"
            data-testid="pdf-scroll"
          >
            <div className="flex flex-col items-center gap-md w-fit min-w-full">
              {state.pages.map((page, i) => (
                <PdfPageView
                  key={page.id}
                  page={page}
                  doc={state.doc}
                  scale={zoom}
                  root={scrollRoot}
                  label={`Seite ${i + 1} von ${state.pages.length}`}
                />
              ))}
            </div>
          </div>
          <div
            role="group"
            aria-label="Zoom"
            className="flex items-center justify-end gap-1 px-md py-xs border-t border-grey-200 dark:border-grey-700 bg-background"
          >
            <button
              type="button"
              className="glass-btn"
              onClick={() => zoomBy(-1)}
              disabled={zoom <= PDF_ZOOM_STEPS[0]}
              aria-label="Verkleinern"
            >
              −
            </button>
            <span className="text-sm min-w-12 text-center">{Math.round(zoom * 100)} %</span>
            <button
              type="button"
              className="glass-btn"
              onClick={() => zoomBy(1)}
              disabled={zoom >= PDF_ZOOM_STEPS[PDF_ZOOM_STEPS.length - 1]!}
              aria-label="Vergrößern"
            >
              +
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
