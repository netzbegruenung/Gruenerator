import { type Document } from '@gruenerator/docs';
import { Skeleton } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Navigate, useParams } from 'react-router-dom';

import { useAuth } from '../../hooks/useAuth';
import { isEmbedded } from '../../utils/platform';
import { platformFetch } from '../../utils/platformFetch';

import { webAppDocsAdapter } from './docsAdapter';

const DocsEditorPage = lazy(() => import('./DocsEditorPage'));
const SheetsEditorPage = lazy(() => import('../sheets/SheetsEditorPage'));
const PresentationsEditorPage = lazy(() => import('../presentations/PresentationsEditorPage'));
const PdfEditorPage = lazy(() => import('../pdf-editor/PdfEditorPage'));
const PdfPublicViewer = lazy(() => import('../pdf-editor/PdfPublicViewer'));

const EditorSkeleton = () => (
  <div className="flex flex-col h-full">
    <div className="flex items-center gap-sm px-md py-xs border-b border-grey-200 dark:border-grey-700">
      <Skeleton className="h-5 w-48" />
      <div className="ml-auto flex gap-xs">
        <Skeleton className="h-8 w-8 rounded-md" />
        <Skeleton className="h-8 w-8 rounded-md" />
      </div>
    </div>
    <div className="flex-1 max-w-[720px] mx-auto w-full px-md py-lg">
      <Skeleton className="h-8 w-3/4 mb-md" />
      <Skeleton className="h-4 w-full mb-sm" />
      <Skeleton className="h-4 w-5/6 mb-sm" />
    </div>
  </div>
);

/**
 * `/office/:id` dispatcher: resolves the document once (same query key the
 * editor pages use, so React Query dedupes) and mounts the matching editor —
 * BlockNote for text docs, Univer for `document_subtype === 'sheets'`,
 * reveal.js for `'presentations'`. Keeps the editors in separate lazy chunks.
 */
export default function CollabDocRoute() {
  const { id } = useParams<{ id: string }>();
  const API_BASE = webAppDocsAdapter.getApiBaseUrl();
  const { user, isAuthResolved } = useAuth({ lazy: true });

  const { data: docData, isLoading } = useQuery<Document | null>({
    queryKey: ['document', id],
    queryFn: async () => {
      const res = await platformFetch(`${API_BASE}/docs/resolve/${id}`, {
        credentials: 'include',
      });
      if (!res.ok) return null;
      return (await res.json()) as Document;
    },
    enabled: !!id,
    retry: false,
    staleTime: 30_000,
  });

  if (isLoading) return <EditorSkeleton />;

  const subtype = docData?.document_subtype;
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
