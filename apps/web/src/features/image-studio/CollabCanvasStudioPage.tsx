import './canvasHost';
import './canvasChrome.css';
import { useDocumentFormat } from '@ggraphic/editor/collab';
import { type ShareAction, type ShareNav, useIsCanvasMobile } from '@ggraphic/editor/shell';
import {
  commitOpenTextEdit,
  getCanvasFormatOrDefault,
  isSlideFormat,
  MasterCanvasEditor,
  preloadCanvasTemplate,
  readInitialDocument,
  type CanvasEditorExportApi,
  type InitialPageDef,
  type SidebarTabId,
} from '@gruenerator/canvas-editor';
import { CanvasEditorSkeleton } from '@gruenerator/canvas-editor/skeleton';
import {
  getAuthErrorMessage,
  PresenceAvatars,
  useCollaboration,
  useCollaborators,
} from '@gruenerator/collab';
import { type CanvasDocument } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { PillMenuItem, PillTitle } from '@gruenerator/shared/components/EditorChrome';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PiArrowLeft,
  PiCheck,
  PiEnvelopeSimple,
  PiPresentationChart,
  PiUsersThree,
} from 'react-icons/pi';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { DottedBackground } from '../../components/common/DottedBackground';
import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import ErrorBoundary from '../../components/ErrorBoundary';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { handleUnauthorized } from '../../components/utils/apiClient';
import { useCollaborationConfig } from '../../hooks/useCollaborationConfig';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { useAuthStore } from '../../stores/authStore';
import useCanvasUiStore from '../../stores/canvasUiStore';
import { isDesktopApp, isEmbedded, isInlineEmbed } from '../../utils/platform';
import { useTourAutostart } from '../tours/useTourAutostart';
import { useRecordItemUsage } from '../usage/useItemUsage';

import { CanvasChatDocContext } from './CanvasChatDocContext';
import { CanvasPresentMode } from './CanvasPresentMode';
import { canvasQueryOptions } from './canvasQuery';
import {
  CanvasCommentsPanel,
  CanvasCommentsProvider,
  CanvasCommentsToggle,
  renderCanvasComments,
} from './comments/CanvasComments';
import { openTabFromState } from './openTabState';
import { updateCanvasThumbnail } from './services/canvasThumbnailService';
import { useNativeEditorChrome } from './useNativeEditorChrome';
import { waitForCollabSync } from './waitForCollabSync';
import { WebCanvasEditorProvider } from './WebCanvasEditorProvider';

import { startTabLink } from '@/utils/startpage';

/** After this long without a first sync, say so and offer a reconnect. */
const SLOW_SYNC_MS = 8000;
/** How long closing the embedded editor waits for unacked collab updates. */
const CLOSE_FLUSH_MS = 1000;

// Loaded once the editor is up (see the preload effect): fetched on first open,
// the access section popped into an already open panel and shifted the tiles.
const loadCanvasShareAccess = () => import('./components/CanvasShareAccess');
const loadCanvasShareToProject = () => import('./components/CanvasShareToProject');
const SendCanvasByMail = lazy(() =>
  import('./components/SendCanvasByMail').then((m) => ({ default: m.SendCanvasByMail }))
);
const CanvasShareAccess = lazy(() =>
  loadCanvasShareAccess().then((m) => ({ default: m.CanvasShareAccess }))
);
const CanvasShareToProject = lazy(() =>
  loadCanvasShareToProject().then((m) => ({ default: m.CanvasShareToProject }))
);
const SaveAsTemplateDialog = lazy(() =>
  import('./components/SaveAsTemplateDialog').then((m) => ({ default: m.SaveAsTemplateDialog }))
);

function CollabCanvasStudioContent() {
  const { id } = useParams<{ id: string }>();
  // Set by whoever just created the canvas (the app's sharepic hand-off): its
  // initial_state is still the whole truth, so the editor may show it before
  // the collab doc has synced.
  const [searchParams, setSearchParams] = useSearchParams();
  const fresh = searchParams.get('fresh') === '1';
  const user = useAuthStore((s) => s.user);
  const config = useCollaborationConfig();
  const exportApi = useRef<CanvasEditorExportApi>(null);
  const [presenting, setPresenting] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  // Einmal geöffnet bleibt der Dialog gemountet, damit seine Schließ-Animation läuft.
  const [saveTemplateMounted, setSaveTemplateMounted] = useState(false);
  // Read once per canvas: the editor only seeds its tab from it on mount. The
  // creator's router state (Studio „Neues Sharepic" → Vorlagen) wins.
  const routerState: unknown = useLocation().state;
  const initialTab = useMemo(
    () =>
      openTabFromState(routerState) ?? (id ? useCanvasUiStore.getState().initialTabFor(id) : null),
    [id, routerState]
  );
  const handleActiveTabChange = useCallback(
    (tab: SidebarTabId | null) => {
      if (id) useCanvasUiStore.getState().setActiveTab(id, tab);
    },
    [id]
  );

  const queryClient = useQueryClient();

  const {
    data: canvas,
    isLoading,
    isError,
  } = useQuery({ ...canvasQueryOptions(id ?? ''), enabled: !!id });

  // A sharepic from a chat gets its own row under „Zuletzt“ once it was opened here.
  useRecordItemUsage('canvas', canvas?.id ?? null);

  // Config chunk and fonts load alongside the collab sync instead of after it.
  const templateType = canvas?.template_type;
  const canvasFormat = canvas?.format;
  useEffect(() => {
    if (templateType) void preloadCanvasTemplate(templateType, canvasFormat);
  }, [templateType, canvasFormat]);

  // initial_state is a stored canvas document: read it through the version
  // check, so a document from a newer build is never seeded or written here.
  const initialDocument = useMemo(
    () => (canvas ? readInitialDocument(canvas.initial_state) : null),
    [canvas]
  );
  const initialPages: InitialPageDef[] | null = initialDocument?.pages ?? null;
  const documentRefusal = initialDocument?.refusal ?? null;

  const canEdit = canvas?.can_edit === true;

  // Only owners may manage who has access; everyone else would get a share
  // dialog stuck loading on the owner-only share-settings endpoint (403).
  const isOwner = useMemo(() => {
    if (!canvas || !user) return false;
    const uid = String(user.id);
    return canvas.created_by === uid || canvas.permissions?.[uid]?.level === 'owner';
  }, [canvas, user]);

  const handleTitleChange = useCallback(
    async (newTitle: string) => {
      if (!id) return;
      const key = ['canvas', id];
      const previous = queryClient.getQueryData<CanvasDocument>(key);
      queryClient.setQueryData<CanvasDocument>(key, (old) =>
        old ? { ...old, title: newTitle } : old
      );
      try {
        const result = await getContractsClient().canvas.update({
          params: { id },
          body: { title: newTitle },
        });
        if (result.status !== 200) {
          throw new ApiError(result.status, `PATCH returned HTTP ${result.status}`);
        }
      } catch (err) {
        console.error('[canvas-rename] PATCH failed, reverting', err);
        queryClient.setQueryData(key, previous);
      }
    },
    [id, queryClient]
  );

  useDocumentTitle(canvas?.title);

  const hostChrome = useNativeEditorChrome({
    title: canvas?.title ?? null,
    canEdit,
    exportApi,
    onRename: handleTitleChange,
  });

  const collaborationUser = useMemo(
    () =>
      user
        ? {
            id: String(user.id),
            display_name: user.display_name,
            email: user.email,
            avatar_robot_id: user.avatar_robot_id ? Number(user.avatar_robot_id) : null,
          }
        : null,
    // Depend on the specific fields, not the user object identity, so collab
    // isn't re-initialized when `user` gets a new reference with equal fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, user?.display_name, user?.email, user?.avatar_robot_id]
  );

  const commentUser = useMemo(
    () => ({
      id: collaborationUser?.id ?? '',
      name: collaborationUser?.display_name ?? 'Du',
      avatarRobotId: collaborationUser?.avatar_robot_id || 1,
    }),
    [collaborationUser]
  );

  const collab = useCollaboration({
    documentId: id || '',
    user: collaborationUser,
    config,
  });

  // The Y.Doc's format (Größe ändern) outranks the stored row: it also moves on undo, redo and a
  // peer's resize, none of which pass the editor's persistFormat. A writer brings the row along, so
  // gallery, thumbnails and template saving keep the size the document actually has.
  // Only the synced room of THIS canvas counts: right after „Kopieren & Größe ändern" navigates, `id`
  // is the copy's while `collab.ydoc` is still the original, whose format must not land on the copy.
  const rawDocFormat = useDocumentFormat(collab.ydoc);
  const docIsThisCanvas =
    collab.isSynced &&
    collab.provider?.configuration.name === id &&
    collab.provider?.document === collab.ydoc;
  const docFormat = docIsThisCanvas ? rawDocFormat : null;
  const format = docFormat ?? canvas?.format;
  const storedFormat = canvas?.format;
  const canWriteFormat = canEdit && !collab.isReadOnly;
  const formatSyncRef = useRef<string | null>(null);
  useEffect(() => {
    if (!id || !docFormat || !storedFormat || !canWriteFormat) return;
    if (docFormat === storedFormat || formatSyncRef.current === docFormat) return;
    formatSyncRef.current = docFormat;
    getContractsClient()
      .canvas.update({ params: { id }, body: { format: docFormat } })
      .then((result) => {
        if (result.status !== 200) throw new ApiError(result.status, `HTTP ${result.status}`);
        queryClient.setQueryData<CanvasDocument>(['canvas', id], (old) =>
          old ? { ...old, format: docFormat } : old
        );
      })
      .catch((err) => console.error('[canvas-format] sync to the stored row failed', err))
      .finally(() => {
        formatSyncRef.current = null;
      });
  }, [id, docFormat, storedFormat, canWriteFormat, queryClient]);

  const collabProvider = collab.provider;
  const flushBeforeClose = useCallback(async () => {
    commitOpenTextEdit();
    await waitForCollabSync(collabProvider, CLOSE_FLUSH_MS);
  }, [collabProvider]);
  const handleCancel = useHostAwareBack(startTabLink('arbeiten'), flushBeforeClose);

  // A durable Hocuspocus auth failure otherwise leaves "Verbindung getrennt"
  // forever. The probe in handleUnauthorized tells a dead session (SESSION_LOST
  // when embedded, login redirect on web) from a deleted/denied canvas, which
  // only gets a message.
  const { authError } = collab;
  const [accessError, setAccessError] = useState<string | null>(null);
  useEffect(() => {
    if (!authError) return;
    handleUnauthorized('collab-auth')
      .then((outcome) => {
        if (outcome === 'logout') return;
        // The server refused this canvas for a live session, so reconnecting
        // cannot help: replace the editor rather than toast over a skeleton
        // that waits forever.
        const message = getAuthErrorMessage(authError);
        if (message) setAccessError(message);
      })
      .catch((error) => console.error('[Canvas] Auth failure handling failed', error));
  }, [authError]);

  const handleExport = useCallback((_base64: string) => {
    // No-op in collab mode — Hocuspocus persists state.
  }, []);

  // Fresh gallery thumbnail from every full-res render: downloads and the
  // editor's debounced collab snapshots (without the latter, recents kept
  // showing the pre-edit state). Only the list key is invalidated — the open
  // document's ['canvas', id] query must not refetch (it would race the
  // optimistic title rename).
  const refreshThumbnail = useCallback(
    (base64: string) => {
      if (!id || !canEdit) return;
      updateCanvasThumbnail(id, base64)
        .then(() => queryClient.invalidateQueries({ queryKey: ['canvas', 'list'] }))
        .catch((err) => console.warn('[CollabCanvasStudioPage] thumbnail refresh failed:', err));
    },
    [id, canEdit, queryClient]
  );

  const collaborators = useCollaborators(collab.provider);

  const chatDoc = useMemo(
    () => (id ? { documentId: id, title: canvas?.title ?? null } : null),
    [id, canvas?.title]
  );

  // Once synced the doc is the truth; a reload must not preview initial_state
  // again, it may be stale by then.
  useEffect(() => {
    if (!fresh || !collab.isSynced) return;
    setSearchParams(
      (params) => {
        params.delete('fresh');
        return params;
      },
      { replace: true }
    );
  }, [fresh, collab.isSynced, setSearchParams]);

  const [syncSlow, setSyncSlow] = useState(false);
  useEffect(() => {
    if (collab.isSynced) return undefined;
    const timer = setTimeout(() => setSyncSlow(true), SLOW_SYNC_MS);
    return () => {
      clearTimeout(timer);
      setSyncSlow(false);
    };
  }, [collab.isSynced]);

  const isLive = collab.isSynced && collab.isConnected;
  const offlineReason = !collab.isSynced
    ? syncSlow
      ? 'Verbindung dauert länger...'
      : 'Synchronisiere...'
    : 'Verbindung getrennt';
  const reconnectButton =
    syncSlow && collab.provider ? (
      <button
        type="button"
        onClick={() => void collab.provider?.connect()}
        className="shrink-0 rounded px-1.5 text-xs font-semibold text-white underline underline-offset-2 hover:bg-white/15"
      >
        Erneut verbinden
      </button>
    ) : null;

  // No isSynced gate: runTour polls for visible anchors anyway, and the tour
  // should also appear when collab sync is slow.
  // Not embedded: the tour paints a full-viewport overlay with its own
  // controls over a WebView the user cannot navigate away from.
  // Read-only (viewer scope) gets no editing tour: it explains how to edit.
  useTourAutostart(
    'canvas',
    !isLoading && !!canvas && canEdit && !collab.isReadOnly && !isEmbedded(),
    () => {
      void import('../tours/canvasTour').then((m) => m.startCanvasTour());
    }
  );

  const navigate = useNavigate();
  const [resizeOpen, setResizeOpen] = useState(false);
  // „Größe ändern“ opens once the title menu has closed (see `onMenuCloseAutoFocus`).
  const resizeAfterMenuRef = useRef(false);
  const resizeControl = useMemo(
    () => ({ open: resizeOpen, onOpenChange: setResizeOpen }),
    [resizeOpen]
  );
  const handleDuplicate = useCallback(async () => {
    if (!id) return;
    try {
      // Erst offene Bearbeitungen sichern, sonst fehlt der Kopie die letzte Änderung.
      await flushBeforeClose();
      const result = await getContractsClient().canvas.clone({ params: { id }, body: {} });
      if (result.status !== 201) throw new ApiError(result.status, `HTTP ${result.status}`);
      void queryClient.invalidateQueries({ queryKey: ['canvas', 'list'] });
      void navigate(`/studio/canvas/${result.body.newCanvasId}`);
    } catch (err) {
      console.error('[canvas-duplicate] clone failed', err);
    }
  }, [id, flushBeforeClose, queryClient, navigate]);

  const chromeCenter = canvas ? (
    <div className="flex items-center gap-sm min-w-0 max-canvas-mobile:flex-col max-canvas-mobile:items-start max-canvas-mobile:gap-0">
      <div className="canvas-title-on-bar">
        <PillTitle
          title={canvas.title}
          editable={canEdit}
          onTitleChange={(next) => void handleTitleChange(next)}
          onDuplicate={() => void handleDuplicate()}
          {...(canEdit && !collab.isReadOnly
            ? {
                leadingItems: (
                  <PillMenuItem
                    onSelect={() => {
                      resizeAfterMenuRef.current = true;
                    }}
                  >
                    Größe ändern
                  </PillMenuItem>
                ),
              }
            : {})}
          onMenuCloseAutoFocus={(e) => {
            if (!resizeAfterMenuRef.current) return;
            resizeAfterMenuRef.current = false;
            e.preventDefault();
            setResizeOpen(true);
          }}
          menuLabel="Designmenü"
          inputLabel="Designtitel"
        />
      </div>
      {!isLive && (
        <span
          className="size-2 rounded-full bg-amber-300 shrink-0 max-canvas-mobile:hidden"
          title={offlineReason}
          aria-label={offlineReason}
          role="status"
        />
      )}
      {/* Mobil ist Platz für eine Zeile unter dem Titel statt eines Punkts. */}
      <span className="canvas-mobile:hidden flex items-center gap-1 text-xs text-white">
        {isLive ? (
          <>
            <PiCheck size={12} aria-hidden="true" />
            Gespeichert
          </>
        ) : (
          offlineReason
        )}
      </span>
      {reconnectButton}
    </div>
  ) : null;

  // Comments hang on what is in the document, so they wait for the synced one.
  const commentsReady = docIsThisCanvas && user !== null;
  // The app draws its own bar, and on a phone the button would leave nothing of the title.
  const isMobile = useIsCanvasMobile();
  const commentsInBar = !hostChrome && !isMobile;
  const chromeRight = (
    <div className="flex items-center gap-2">
      <PresenceAvatars collaborators={collaborators} compact />
      {commentsReady && commentsInBar && <CanvasCommentsToggle />}
    </div>
  );

  const isSlides = !!canvas && isSlideFormat(getCanvasFormatOrDefault(format));
  const canvasId = canvas?.id ?? null;
  const shareActions = useMemo<ShareAction[]>(
    () => [
      {
        id: 'to-project',
        label: 'Ins Projekt',
        icon: <PiUsersThree size={18} aria-hidden="true" />,
        page: {
          title: 'Ins Projekt',
          render: (nav) => (
            <Suspense fallback={null}>
              <CanvasShareToProject nav={nav} />
            </Suspense>
          ),
        },
      },
      ...(canvasId
        ? [
            {
              id: 'mail',
              label: 'Per Mail senden',
              icon: <PiEnvelopeSimple size={18} aria-hidden="true" />,
              page: {
                title: 'Per Mail senden',
                render: () => (
                  <Suspense fallback={null}>
                    <SendCanvasByMail canvasId={canvasId} />
                  </Suspense>
                ),
              },
            },
          ]
        : []),
      ...(isSlides
        ? [
            {
              id: 'present',
              label: 'Präsentieren',
              icon: <PiPresentationChart size={18} aria-hidden="true" />,
              onSelect: (nav: ShareNav) => {
                nav.close();
                setPresenting(true);
              },
            },
          ]
        : []),
    ],
    [isSlides, canvasId]
  );
  useEffect(() => {
    if (!canvasId) return;
    void loadCanvasShareAccess();
    void loadCanvasShareToProject();
  }, [canvasId]);
  const accessSection = useCallback(
    (nav: ShareNav) =>
      canvasId ? (
        <Suspense fallback={null}>
          <CanvasShareAccess
            canvasId={canvasId}
            isOwner={isOwner}
            canEdit={!collab.isReadOnly}
            nav={nav}
          />
        </Suspense>
      ) : null,
    [canvasId, isOwner, collab.isReadOnly]
  );

  // Immersive layout hides the global app sidebar, so this back button is the
  // way out of the editor — mirrors the docs EditorTopBar back button. Docked
  // in the chat's artifact panel there is nowhere to go back to: the button
  // would load the whole app start page into the panel. The panel's own close
  // is the way out there, and in the desktop app the content's tab is.
  const chromeLeft =
    isInlineEmbed() || isDesktopApp() ? null : (
      <button
        type="button"
        onClick={handleCancel}
        aria-label="Zurück zum Workplace"
        title="Zurück zum Workplace"
        // contrast-ok: icon on the editor menubar gradient, white/90 on its darkest stop (#00553B) is 7.5:1
        className="flex items-center justify-center size-[34px] max-canvas-mobile:size-8 rounded-[10px] border-none bg-transparent cursor-pointer text-white/90 transition-[background-color,color] duration-200 hover:bg-white/15 hover:text-white"
      >
        <PiArrowLeft size={20} />
      </button>
    );

  if (isError || accessError || documentRefusal) {
    return (
      <div className="relative flex flex-col h-[var(--editor-height)] bg-background">
        <DottedBackground />
        {/* The back button is styled for the editor's green bar. */}
        {!hostChrome && (
          <div className="z-10 h-[var(--editor-topbar-height)] shrink-0 bg-[image:var(--editor-menubar-gradient)] px-4 flex items-center max-canvas-mobile:h-[52px] max-canvas-mobile:px-2.5">
            {chromeLeft}
          </div>
        )}
        <p className="z-10 p-md text-sm text-foreground" role="alert">
          {/* Refusal texts: same wording as the editor's `shell.schemaRefusal`. */}
          {accessError ??
            (documentRefusal?.status === 'newer'
              ? 'Dieses Design wurde mit einer neueren Version gespeichert und kann hier nicht bearbeitet werden. Aktualisiere die App oder lade die Seite neu.'
              : documentRefusal
                ? 'Dieses Design kann hier nicht sicher geöffnet werden und bleibt unverändert.'
                : 'Der Canvas konnte nicht geladen werden.')}
        </p>
      </div>
    );
  }

  if (isLoading || !canvas) {
    return <CanvasEditorSkeleton chromeLeft={chromeLeft} topBar={!hostChrome} />;
  }

  return (
    <WebCanvasEditorProvider allowVorlagen={canEdit} canvasId={id ?? null}>
      <CanvasChatDocContext.Provider value={chatDoc}>
        <CanvasCommentsProvider
          key={canvas.id}
          canvasId={canvas.id}
          ydoc={collab.ydoc}
          user={commentUser}
        >
          <div className="relative flex flex-col h-[var(--editor-height)] bg-[var(--editor-bg)]">
            {/* In flow above the editor, so it never covers canvas controls. A
              document newer than this build is announced by the editor itself
              (its `shell.schemaRefusal` alert), also when that happens in an open tab. */}
            {collab.isReadOnly && (
              <p
                role="status"
                className="m-0 shrink-0 border-b border-[var(--editor-border-strong)] bg-[var(--editor-surface)] px-3 py-2 text-sm text-[var(--editor-text)]"
              >
                Nur Ansicht: Du hast nur Leserechte für dieses Design und kannst es nicht ändern.
              </p>
            )}
            <div className="canvas-studio-page relative flex-1 min-h-0">
              <MasterCanvasEditor
                key={canvas.id}
                showPageElements={user?.show_page_elements ?? false}
                type={canvas.template_type}
                formatId={format}
                documentTitle={canvas.title}
                initialState={canvas.initial_state}
                {...(initialPages ? { initialPages } : {})}
                onExport={handleExport}
                onDownload={refreshThumbnail}
                onCollabSnapshot={refreshThumbnail}
                onCancel={handleCancel}
                collaborative={
                  collab.ydoc
                    ? {
                        ydoc: collab.ydoc,
                        isSynced: collab.isSynced,
                        provider: collab.provider,
                        previewBeforeSync: fresh,
                        isLocalLoaded: collab.isLocalLoaded,
                      }
                    : undefined
                }
                {...(hostChrome
                  ? { hostChrome }
                  : { chromeLeft, chromeCenter, chromeRight, resizeControl })}
                exportApiRef={exportApi}
                accessSection={accessSection}
                shareActions={shareActions}
                onSaveAsTemplate={() => {
                  setSaveTemplateMounted(true);
                  setSaveTemplateOpen(true);
                }}
                initialTab={initialTab}
                onActiveTabChange={handleActiveTabChange}
                // The connection's scope, not canEdit: project shares and editor links grant writes `permissions` lacks.
                readOnly={collab.isReadOnly}
                {...(commentsReady ? { renderPageOverlay: renderCanvasComments } : {})}
              />
              {commentsReady && (
                <>
                  {!commentsInBar && <CanvasCommentsToggle floating />}
                  <CanvasCommentsPanel />
                </>
              )}
            </div>
            {/* Lazy und erst beim ersten Öffnen gemountet: der Share-Dialog zieht
              den Docs-Editor (BlockNote) nach, den der Canvas sonst nie braucht. */}
            {presenting && (
              <CanvasPresentMode exportApi={exportApi} onClose={() => setPresenting(false)} />
            )}
            <Suspense fallback={null}>
              {saveTemplateMounted && (
                <SaveAsTemplateDialog
                  canvasId={canvas.id}
                  canvasType={canvas.template_type}
                  initialState={canvas.initial_state}
                  formatId={format}
                  defaultTitle={canvas.title}
                  open={saveTemplateOpen}
                  onOpenChange={setSaveTemplateOpen}
                />
              )}
            </Suspense>
          </div>
        </CanvasCommentsProvider>
      </CanvasChatDocContext.Provider>
    </WebCanvasEditorProvider>
  );
}

function CollabCanvasStudioPage() {
  return (
    <ErrorBoundary>
      <CollabCanvasStudioContent />
    </ErrorBoundary>
  );
}

export default withAuthRequired(CollabCanvasStudioPage, { title: 'Canvas' });
