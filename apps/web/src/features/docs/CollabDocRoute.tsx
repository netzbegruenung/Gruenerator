import { postToNativeHost } from '@gruenerator/shared/platform';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';

import { useAuth } from '../../hooks/useAuth';
import { hostHidesBarForPageChrome } from '../../hooks/useNativeEditorBar';
import useSidebarStore from '../../stores/sidebarStore';
import { isEmbedded } from '../../utils/platform';

import { documentQueryOptions } from './docQuery';
import { DocsEditorSkeleton } from './DocsEditorSkeleton';
import {
  loadDocsEditor,
  loadPdfEditor,
  loadPresentationsEditor,
  loadSheetsEditor,
} from './officeEditors';

const DocsEditorPage = lazy(loadDocsEditor);
const SheetsEditorPage = lazy(loadSheetsEditor);
const PresentationsEditorPage = lazy(loadPresentationsEditor);
const PdfEditorPage = lazy(loadPdfEditor);
const PdfPublicViewer = lazy(() => import('../pdf-editor/PdfPublicViewer'));

const EditorSkeleton = () => {
  // In the app the host shows the header until the editor takes over.
  const skeleton = <DocsEditorSkeleton header={!isEmbedded()} />;
  return isEmbedded() ? <div className="h-dvh">{skeleton}</div> : skeleton;
};

const TYPES_WITH_HOST_BAR: ReadonlySet<string> = new Set([
  'sheets',
  'presentations',
  'pdf',
  'canvas',
]);

/**
 * `/office/:id` dispatcher: resolves the document once (same query key the
 * editor pages use, so React Query dedupes) and mounts the matching editor —
 * BlockNote for text docs, Univer for `document_subtype === 'sheets'`,
 * reveal.js for `'presentations'`. Keeps the editors in separate lazy chunks.
 */
export default function CollabDocRoute() {
  const { id } = useParams<{ id: string }>();
  const { user, isAuthResolved } = useAuth({ lazy: true });

  const { data: docData, isLoading } = useQuery(documentQueryOptions(id));

  const subtype = docData?.document_subtype;
  // The route shows the app's icon rail (`rail` layout) for the text editor
  // only; the other editors keep their full width, and the chat's inline
  // preview iframe has no room for app navigation.
  const [searchParams] = useSearchParams();
  const hideRail =
    searchParams.get('embedded') === 'true' ||
    subtype === 'sheets' ||
    subtype === 'presentations' ||
    subtype === 'pdf';
  const requestHideSidebar = useSidebarStore((s) => s.requestHideSidebar);
  const releaseHideSidebar = useSidebarStore((s) => s.releaseHideSidebar);
  useEffect(() => {
    if (!hideRail) return;
    requestHideSidebar('collab-doc-route');
    return () => releaseHideSidebar('collab-doc-route');
  }, [hideRail, requestHideSidebar, releaseHideSidebar]);

  // The app opens documents without its native bar, since the text editor draws its own header.
  // The other editors have none in the app: ask for the bar as soon as the kind is known.
  const needsHostBar = !!docData && TYPES_WITH_HOST_BAR.has(subtype ?? '');
  useEffect(() => {
    if (needsHostBar && hostHidesBarForPageChrome()) {
      postToNativeHost({ type: 'PAGE_CHROME', active: false });
    }
  }, [needsHostBar]);

  if (isLoading) return <EditorSkeleton />;

  // Canvas-Folien gehören in den Canvas-Editor; BlockNote würde den Y.Doc leer anzeigen.
  if (subtype === 'canvas') return <Navigate to={`/studio/canvas/${id}`} replace />;
  // A PDF opened without a session is a public link: only the rendered export, no editor.
  if (subtype === 'pdf' && !isAuthResolved) return <EditorSkeleton />;
  const Editor =
    subtype === 'sheets'
      ? SheetsEditorPage
      : subtype === 'presentations'
        ? PresentationsEditorPage
        : DocsEditorPage;
  const editor = (
    <Suspense fallback={<EditorSkeleton />}>
      {subtype === 'pdf' ? user ? <PdfEditorPage /> : <PdfPublicViewer /> : <Editor />}
    </Suspense>
  );
  // Embedded, the route renders in `noChrome`, whose <main> only has a
  // min-height — the editors' `h-full` then resolves to auto and the sheet
  // grid and the slide canvas collapse. Give them the viewport like
  // `immersive` does.
  return isEmbedded() ? <div className="h-dvh">{editor}</div> : editor;
}
