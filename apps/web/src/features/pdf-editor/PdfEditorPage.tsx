import {
  CollabUnavailable,
  getAuthErrorMessage,
  useCollaborators,
  useDelayedConnectionStatus,
  useSyncGate,
} from '@gruenerator/collab';
import { lazyWithRetry, useUpdateDocument } from '@gruenerator/docs';
import { apiErrorFromResponse, getContractsClient } from '@gruenerator/shared/api';
import { EditorTopBar } from '@gruenerator/shared/components/EditorTopBar';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Skeleton,
  useAnnouncement,
  useIsMobile,
} from '@gruenerator/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { FiCornerUpLeft, FiCornerUpRight, FiDownload, FiShare2, FiX } from 'react-icons/fi';
import { useParams } from 'react-router-dom';

import { CollaboratorAvatars } from '../../components/editor/CollaboratorAvatars';
import { productPath } from '../../config/product';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { isDesktopApp } from '../../utils/platform';
import { loadPdfJs } from '../notebook/citation-pdf/pdfDocument';

import { downloadPdf, exportWarningMessages, PdfExportError } from './downloadPdf';
import { registerFill } from './fill';
import { fieldStatus } from './fill/fieldProgress';
import { useFillStore } from './fill/fillStore';
import { createPageOverlayRenderer } from './pageLayers';
import { PageRail } from './PageRail';
import { registerPdfChat } from './PdfChatPanel';
import { PdfPageView } from './PdfPageView';
import './registerItemTools';
import './registerComments';
import { pdfTools } from './pdfTools';
import { PDF_ZOOM_STEPS, usePdfUiStore } from './pdfUiStore';
import { usePdfCommentsStore } from './pdfCommentsStore';
import {
  getSidebarPanel,
  renderSidebarPanel,
  SIDEBAR_TABS,
  type SidebarPanelId,
} from './sidebarPanels';
import { useComments, useCommentsSync } from './useComments';
import { usePdfAwareness } from './usePdfAwareness';
import { usePdfCollab } from './usePdfCollab';
import { usePdfEdits } from './usePdfEdits';
import { usePdfSources } from './usePdfSources';
import { usePdfUndo } from './usePdfUndo';

const ShareModal = lazyWithRetry(() =>
  import('@gruenerator/docs').then((m) => ({ default: m.ShareModal }))
);

// A public PDF link only ever views (the server stores 'viewer' whatever is requested).
const PDF_SHARE_MODES = ['private', 'authenticated', 'public'] as const;
const PUBLIC_VIEW_ONLY_HINT = 'Öffentliche Links sind beim PDF-Editor immer nur zum Ansehen.';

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

registerFill();
registerPdfChat();

export default function PdfEditorPage() {
  const { id = '' } = useParams<{ id: string }>();
  const handleBack = useHostAwareBack(productPath('/workplace'));

  const meta = useQuery({
    queryKey: ['pdf-document', id],
    queryFn: async () => {
      const res = await getContractsClient().pdfEditor.get({ params: { id } });
      // Mit Status: ein 404 (gelöscht, kein PDF) ist kein Fehlerbericht wert.
      if (res.status !== 200) throw apiErrorFromResponse(res, 'PDF konnte nicht geladen werden.');
      return res.body;
    },
    enabled: !!id,
    retry: false,
  });

  const { ydoc, provider, isConnected, isSynced, isLocalLoaded, isReadOnly, authError } =
    usePdfCollab(id);
  const syncGate = useSyncGate(provider, isSynced, ydoc, isLocalLoaded);
  const connectionStatus = useDelayedConnectionStatus(isConnected, isLocalLoaded);
  const collaborators = useCollaborators(provider);
  const edits = usePdfEdits(ydoc);
  const { undo, redo, canUndo, canRedo } = usePdfUndo(ydoc);
  const focusedFieldId = useFillStore((s) => s.focusedFieldId);
  const pendingIds = useFillStore((s) => s.pendingIds);
  const remotes = usePdfAwareness(provider, focusedFieldId);
  useEffect(() => useFillStore.getState().setRemotes(remotes), [remotes]);
  useCommentsSync(id);
  const hasOpenComments = (useComments(id).data ?? []).some(
    (c) => c.parentId === null && !c.resolved
  );

  const mode = usePdfUiStore((s) => s.mode);
  const tool = usePdfUiStore((s) => s.tool);
  const zoom = usePdfUiStore((s) => s.zoom);
  useAnnouncement(`${Math.round(zoom * 100)} %`, 'polite');
  const setMode = usePdfUiStore((s) => s.setMode);
  const setTool = usePdfUiStore((s) => s.setTool);
  const zoomIn = usePdfUiStore((s) => s.zoomIn);
  const zoomOut = usePdfUiStore((s) => s.zoomOut);

  const readOnly = isReadOnly || meta.data?.canWrite === false;
  const hasFields = (edits?.fields.length ?? 0) > 0;

  // pdf.js and its worker load while Hocuspocus syncs, not after the sources are known.
  useEffect(() => {
    loadPdfJs().catch(() => undefined);
  }, []);

  // Fresh store per document; a form opens in "Ausfüllen" once its fields are known.
  const modeChosenFor = useRef<string | null>(null);
  useEffect(() => {
    usePdfUiStore.getState().reset();
    usePdfCommentsStore.getState().reset();
    useFillStore.getState().reset();
    modeChosenFor.current = null;
  }, [id]);
  useEffect(() => {
    if (!edits || modeChosenFor.current === id) return;
    modeChosenFor.current = id;
    if (edits.fields.length > 0) usePdfUiStore.getState().setMode('fill');
  }, [edits, id]);
  const effectiveMode = hasFields ? mode : 'edit';
  const allFieldsDone =
    effectiveMode === 'fill' &&
    (edits?.fields ?? []).every(
      (f) => fieldStatus(f, edits?.fieldStates[f.id] ?? null, pendingIds) === 'done'
    );

  const sourceIds = useMemo(
    () => [...new Set((edits?.pages ?? []).map((p) => p.source).filter((s) => s !== 'blank'))],
    [edits?.pages]
  );
  const docs = usePdfSources(id, sourceIds);

  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarPanelId>('properties');
  const [showShare, setShowShare] = useState(false);
  // Below md the sidebar is a full-screen overlay (like the Dokument editor); from md up it is always there.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  // Below md both panels cover the whole screen; what lies behind must leave the Tab order
  // and the accessibility tree, or focus walks into controls nobody can see (WCAG 2.4.3).
  const isMobile = useIsMobile();
  const railCovers = isMobile && railOpen;
  const sidebarCovers = isMobile && sidebarOpen;
  const panelCovers = railCovers || sidebarCovers;
  const closeRail = useCallback(() => {
    // The opener sits in the inert main column until this render lands; focus after it.
    flushSync(() => setRailOpen(false));
    document.getElementById('pdfe-rail-open')?.focus();
  }, []);
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      flushSync(() => setSidebarOpen(false));
      document.getElementById('pdfe-sidebar-open')?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);
  const revealRequest = useFillStore((s) => s.revealRequest);

  const tabs = SIDEBAR_TABS[effectiveMode];
  const commentsRequested = usePdfCommentsStore((s) => s.openRequest);
  useEffect(() => {
    if (commentsRequested > 0) setSidebarTab('comments');
  }, [commentsRequested]);
  useEffect(() => {
    if (!revealRequest) return;
    setSidebarOpen(true);
    setSidebarTab('fields');
  }, [revealRequest]);
  const activeTab = tabs.some((t) => t.id === sidebarTab) ? sidebarTab : tabs[0]!.id;

  useEffect(() => {
    if (!authError) return;
    const message = getAuthErrorMessage(authError);
    if (message) void import('sonner').then(({ toast }) => toast.error(message));
  }, [authError]);

  const title = meta.data?.title ?? 'PDF';
  const queryClient = useQueryClient();
  const { mutateAsync: updateDocument } = useUpdateDocument();
  const handleTitleChange = useCallback(
    async (newTitle: string) => {
      try {
        await updateDocument({ id, updates: { title: newTitle } });
      } catch {
        const { toast } = await import('sonner');
        toast.error('Titel konnte nicht gespeichert werden');
      }
      await queryClient.invalidateQueries({ queryKey: ['pdf-document', id] });
    },
    [id, updateDocument, queryClient]
  );

  // Strg/Cmd+Z, +Umschalt+Z and +Y; never while typing in a field.
  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) undo();
      else if ((key === 'z' && e.shiftKey) || key === 'y') redo();
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [readOnly, undo, redo]);
  const handleDownload = useCallback(
    async (withComments = false) => {
      const { toast } = await import('sonner');
      try {
        const warnings = await downloadPdf(id, title, { withComments });
        for (const message of exportWarningMessages(warnings)) toast.warning(message);
      } catch (error) {
        toast.error(
          error instanceof PdfExportError ? error.message : 'Herunterladen fehlgeschlagen'
        );
      }
    },
    [id, title]
  );

  const renderPageOverlays = useMemo(
    () => (edits ? createPageOverlayRenderer({ ydoc, edits, readOnly }) : undefined),
    [ydoc, edits, readOnly]
  );

  if (meta.isError) {
    return (
      <div role="alert" className="p-lg text-center">
        PDF konnte nicht geladen werden.
      </div>
    );
  }
  if (meta.isLoading) return <PageSkeleton />;

  const ActivePanel = getSidebarPanel(activeTab);
  const chatPanel = edits
    ? renderSidebarPanel('chat', {
        documentId: id,
        ydoc,
        edits,
        readOnly,
        docs,
        active: activeTab === 'chat',
      })
    : null;
  const activeTabLabel = tabs.find((t) => t.id === activeTab)?.label ?? '';

  return (
    <div className="flex flex-col h-dvh bg-background">
      <div className="contents" inert={panelCovers}>
        <EditorTopBar
          title={title}
          connectionStatus={connectionStatus}
          onBack={isDesktopApp() ? undefined : handleBack}
          editable={!!meta.data?.canWrite}
          onTitleChange={(t) => void handleTitleChange(t)}
          rightActions={
            <>
              {readOnly && (
                <div className="flex items-center py-1 px-2.5 text-[0.75rem] rounded-full bg-grey-100/60 dark:bg-grey-800/40 text-grey-600 dark:text-grey-400 border border-grey-200/50 dark:border-grey-700/50">
                  Lesezugriff
                </div>
              )}
              <span className="max-sm:hidden">
                <CollaboratorAvatars collaborators={collaborators} />
              </span>
              {hasFields && !readOnly && (
                <div
                  role="group"
                  aria-label="Modus"
                  className="flex items-center overflow-hidden rounded-md border border-grey-200 dark:border-grey-700"
                >
                  {(['edit', 'fill'] as const).map((m) => (
                    <Button
                      key={m}
                      type="button"
                      variant={effectiveMode === m ? 'default' : 'ghost'}
                      size="sm"
                      className="rounded-none"
                      aria-pressed={effectiveMode === m}
                      onClick={() => setMode(m)}
                    >
                      {m === 'edit' ? 'Bearbeiten' : 'Ausfüllen'}
                    </Button>
                  ))}
                </div>
              )}
              {/* Hidden on phones like in the document editor: the mode toggle and the icon
                buttons otherwise cover the back button and the title of a 400 px bar. */}
              {!readOnly && (
                <span className="flex items-center gap-1 max-sm:hidden">
                  <button
                    type="button"
                    className="glass-btn"
                    onClick={undo}
                    disabled={!canUndo}
                    aria-label="Rückgängig"
                    title="Rückgängig (Strg+Z)"
                  >
                    <FiCornerUpLeft />
                  </button>
                  <button
                    type="button"
                    className="glass-btn"
                    onClick={redo}
                    disabled={!canRedo}
                    aria-label="Wiederholen"
                    title="Wiederholen (Strg+Umschalt+Z)"
                  >
                    <FiCornerUpRight />
                  </button>
                </span>
              )}
              {meta.data?.canWrite && (
                <button
                  type="button"
                  className="glass-btn"
                  onClick={() => setShowShare(true)}
                  aria-label="Teilen"
                  title="Teilen"
                >
                  <FiShare2 />
                </button>
              )}
              {hasOpenComments ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className={`glass-btn ${allFieldsDone ? 'pdfe-download-primary' : ''}`}
                      aria-label="Herunterladen"
                      title="Herunterladen"
                    >
                      <FiDownload />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => void handleDownload()}>
                      Herunterladen
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void handleDownload(true)}>
                      Mit Kommentaren herunterladen
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <button
                  type="button"
                  className={`glass-btn ${allFieldsDone ? 'pdfe-download-primary' : ''}`}
                  onClick={() => void handleDownload()}
                  aria-label="Herunterladen"
                  title="Herunterladen"
                >
                  <FiDownload />
                </button>
              )}
            </>
          }
        />
      </div>

      {syncGate === 'unavailable' ? (
        <CollabUnavailable provider={provider} />
      ) : syncGate === 'waiting' || !edits ? (
        <PageSkeleton />
      ) : (
        <div className="flex flex-1 min-h-0">
          <PageRail
            pages={edits.pages}
            docs={docs}
            documentId={id}
            ydoc={ydoc}
            readOnly={readOnly}
            open={railOpen}
            onClose={closeRail}
            inert={sidebarCovers}
          />

          <div className="flex flex-col flex-1 min-w-0" inert={panelCovers}>
            {!readOnly && effectiveMode === 'edit' && (
              <div
                role="toolbar"
                aria-label="Werkzeuge"
                className="flex flex-wrap items-center gap-1 px-md py-xs border-b border-grey-200 dark:border-grey-700 bg-background"
              >
                {[...pdfTools]
                  .sort((a, b) => a.order - b.order)
                  .filter((t) => t.mode === effectiveMode)
                  .map((t) => (
                    <Button
                      key={t.id}
                      type="button"
                      variant={tool === t.id ? 'default' : 'outline'}
                      size="sm"
                      aria-pressed={tool === t.id}
                      onClick={() => setTool(t.id)}
                    >
                      {t.label}
                    </Button>
                  ))}
              </div>
            )}

            <div
              ref={setScrollRoot}
              className="flex-1 overflow-auto bg-grey-100 dark:bg-grey-900 p-md"
              data-testid="pdf-scroll"
            >
              <div className="flex flex-col items-center gap-md w-fit min-w-full">
                {edits.pages.map((page, i) => (
                  <PdfPageView
                    key={page.id}
                    page={page}
                    doc={docs[page.source] ?? null}
                    scale={zoom}
                    root={scrollRoot}
                    renderPageOverlays={renderPageOverlays}
                    label={`Seite ${i + 1} von ${edits.pages.length}`}
                  />
                ))}
              </div>
            </div>

            <div
              role="group"
              aria-label="Zoom"
              className="flex items-center justify-end gap-1 px-md py-xs border-t border-grey-200 dark:border-grey-700 bg-background"
            >
              <Button
                variant="outline"
                size="sm"
                className="md:hidden"
                id="pdfe-rail-open"
                aria-expanded={railOpen}
                aria-controls="pdfe-rail"
                onClick={() => {
                  setRailOpen(true);
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLElement>('#pdfe-rail [aria-label^="Zu Seite "]')
                      ?.focus()
                  );
                }}
              >
                Seiten
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="mr-auto md:hidden"
                aria-expanded={sidebarOpen}
                aria-controls="pdfe-sidebar"
                id="pdfe-sidebar-open"
                onClick={() => {
                  setSidebarOpen(true);
                  requestAnimationFrame(() =>
                    document.getElementById(`pdfe-tab-${activeTab}`)?.focus()
                  );
                }}
              >
                Seitenleiste
              </Button>
              <button
                type="button"
                className="glass-btn"
                onClick={zoomOut}
                disabled={zoom <= PDF_ZOOM_STEPS[0]}
                aria-label="Verkleinern"
              >
                −
              </button>
              <span className="text-sm min-w-12 text-center">{Math.round(zoom * 100)} %</span>
              <button
                type="button"
                className="glass-btn"
                onClick={zoomIn}
                disabled={zoom >= PDF_ZOOM_STEPS[PDF_ZOOM_STEPS.length - 1]!}
                aria-label="Vergrößern"
              >
                +
              </button>
            </div>
          </div>

          <aside
            id="pdfe-sidebar"
            aria-label="Seitenleiste"
            inert={railCovers}
            className={`md:flex flex-col md:w-[20rem] shrink-0 border-l border-grey-200 dark:border-grey-700 bg-background ${
              sidebarOpen
                ? 'flex max-md:fixed max-md:inset-0 max-md:z-[200] max-md:w-full max-md:border-l-0'
                : 'hidden'
            }`}
          >
            <div className="flex items-center border-b border-grey-200 dark:border-grey-700">
              <div role="tablist" aria-label="Seitenleiste" className="flex flex-1 min-w-0">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    id={`pdfe-tab-${t.id}`}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.id}
                    aria-controls="pdfe-tabpanel"
                    tabIndex={activeTab === t.id ? 0 : -1}
                    className={`flex-1 px-sm py-xs text-sm bg-transparent border-0 border-b-2 cursor-pointer ${
                      activeTab === t.id
                        ? 'border-primary-600 text-foreground-heading font-semibold'
                        : 'border-transparent text-foreground'
                    }`}
                    onClick={() => setSidebarTab(t.id)}
                    onKeyDown={(e) => {
                      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                      if (!step) return;
                      const at = tabs.findIndex((x) => x.id === t.id);
                      const next = tabs[(at + step + tabs.length) % tabs.length]!;
                      setSidebarTab(next.id);
                      document.getElementById(`pdfe-tab-${next.id}`)?.focus();
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                className="m-1 shrink-0 md:hidden"
                aria-label="Seitenleiste schließen"
                onClick={() => {
                  flushSync(() => setSidebarOpen(false));
                  document.getElementById('pdfe-sidebar-open')?.focus();
                }}
              >
                <FiX aria-hidden="true" />
              </Button>
            </div>
            <div
              id="pdfe-tabpanel"
              role="tabpanel"
              aria-labelledby={`pdfe-tab-${activeTab}`}
              className="flex-1 overflow-auto p-md"
            >
              {activeTab === 'chat' ? null : ActivePanel ? (
                <ActivePanel documentId={id} ydoc={ydoc} edits={edits} readOnly={readOnly} />
              ) : (
                <p className="text-sm text-grey-500">{activeTabLabel}: folgt.</p>
              )}
              {/* Stays mounted across tab switches so the stream and the edit handler survive. */}
              {chatPanel ? (
                <div hidden={activeTab !== 'chat'} className="h-full">
                  {chatPanel}
                </div>
              ) : activeTab === 'chat' ? (
                <p className="text-sm text-grey-500">{activeTabLabel}: folgt.</p>
              ) : null}
            </div>
          </aside>
        </div>
      )}

      {showShare && (
        <Suspense fallback={null}>
          <ShareModal
            documentId={id}
            documentTitle={title}
            shareModes={PDF_SHARE_MODES}
            publicViewOnlyHint={PUBLIC_VIEW_ONLY_HINT}
            onClose={() => setShowShare(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
