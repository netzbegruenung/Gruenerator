import { type StudioFormatAction } from '@gruenerator/shared/studio';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { useSearchParams } from 'react-router-dom';

import { OfficeTemplateGallery } from '../docs/OfficeTemplateGallery';
import { useOfficeCreate } from '../docs/useOfficeCreate';
import { usePdfUpload } from '../docs/usePdfUpload';

const LazyImportDialog = lazy(() => import('../import/ImportDialog'));

/** `?neu=vorlagen` opens the template gallery: the „Aus Vorlage" entry of the Arbeiten tab links here. */
const GALLERY_PARAM = 'neu';

/**
 * What the action tiles of the Workplace's strip do: create an empty document,
 * sheet, board or whiteboard, open a PDF in the PDF-Editor, import a file or
 * show the template gallery. Needs a `DocsProvider` above it.
 */
export function useWorkplaceActions() {
  const create = useOfficeCreate();
  const { open: openPdf, uploading: pdfUploading } = usePdfUpload();
  const pdfInput = useRef<HTMLInputElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const [galleryOpen, setGalleryOpen] = useState(params.get(GALLERY_PARAM) === 'vorlagen');

  // The link has done its work once the gallery is open; a reload should not reopen it.
  useEffect(() => {
    if (!params.has(GALLERY_PARAM)) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(GALLERY_PARAM);
        return next;
      },
      { replace: true }
    );
  }, [params, setParams]);

  const run = useCallback(
    (action: StudioFormatAction) => {
      if (action === 'doc') void create.createBlankDocument();
      else if (action === 'sheet') void create.createBlankSheet();
      else if (action === 'board') create.createBlankBoard();
      else if (action === 'whiteboard') create.createBlankBoard('whiteboard');
      else if (action === 'pdf') pdfInput.current?.click();
      else if (action === 'import') setImportOpen(true);
      else setGalleryOpen(true);
    },
    [create]
  );

  const dialogs: JSX.Element = (
    <>
      <input
        ref={pdfInput}
        type="file"
        accept="application/pdf"
        aria-label="PDF öffnen"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void openPdf(file);
        }}
      />
      {importOpen && (
        <Suspense fallback={null}>
          <LazyImportDialog open onOpenChange={setImportOpen} />
        </Suspense>
      )}
      {galleryOpen && <OfficeTemplateGallery onClose={() => setGalleryOpen(false)} />}
    </>
  );

  return { run, openPdf, pdfUploading, dialogs };
}
