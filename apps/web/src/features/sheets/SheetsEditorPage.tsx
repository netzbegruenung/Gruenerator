import { EditorChatPanel } from '@gruenerator/chat';
import {
  CollabUnavailable,
  useCollaboration,
  useCollaborators,
  useDelayedConnectionStatus,
  useSyncGate,
  getAuthErrorMessage,
} from '@gruenerator/collab';
import {
  editorOperationsEventSchema,
  sheetOperationSchema,
  SHEET_YDOC_KEYS,
  type SheetOperation,
} from '@gruenerator/contracts';
import {
  DocsProvider,
  useDocsAdapter,
  useUpdateDocument,
  lazyWithRetry,
  ErrorBoundary,
  type Document,
} from '@gruenerator/docs';
import { getContractsClient } from '@gruenerator/shared/api';
import { EditorTopBar } from '@gruenerator/shared/components/EditorTopBar';
import {
  applySheetOperations,
  beginChatBatch,
  SheetsEditor,
  type FUniver,
  type IWorkbookData,
} from '@gruenerator/sheets';
import { Skeleton, announce, useScreenCornerReservation } from '@gruenerator/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiMessageSquare, FiShare2 } from 'react-icons/fi';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';

import { CollaboratorAvatars } from '../../components/editor/CollaboratorAvatars';
import useDarkMode from '../../components/hooks/useDarkMode';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { productPath } from '../../config/product';
import { useAuth } from '../../hooks/useAuth';
import { useCollaborationConfig } from '../../hooks/useCollaborationConfig';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { useNativeEditorBar } from '../../hooks/useNativeEditorBar';
import { isDesktopApp, isEmbedded } from '../../utils/platform';
import { platformFetch } from '../../utils/platformFetch';
import { useArtifactPanelExportCommand } from '../chat/useArtifactPanelExportCommand';
import { useDocAiEditEnabled } from '../docs/DocAiEditToggle';
import { webAppDocsAdapter } from '../docs/docsAdapter';
import { GuestBadge, GUEST_ANIMALS } from '../docs/GuestBadge';
import { getOrCreateGuestIdentity } from '../docs/guestIdentity';
import { useTourAutostart } from '../tours/useTourAutostart';

import { applyHighlight, touchedRanges, undoChatEdit } from './chatEditHighlight';
import { ChatEditReviewBar } from './ChatEditReviewBar';
import { downloadActiveWorkbook } from './exportSheetToXlsx';
import { drainPendingSheetOps } from './pendingSheetOps';
import { SHEET_DOWNLOADS, SheetFormatMenu, useSheetFormatActions } from './SheetFormatMenu';
import { SheetsChatPanel } from './SheetsChatPanel';

const ShareModal = lazyWithRetry(() =>
  import('@gruenerator/docs').then((m) => ({ default: m.ShareModal }))
);

function SheetsEditorContent() {
  const { id } = useParams<{ id: string }>();
  const handleBack = useHostAwareBack(productPath('/workplace'));
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // Set by the chat panel's docked preview iframe (ArtifactPanel) — drops the
  // topbar there, matching DocsEditorPage's `isInlineEmbed`.
  //
  // Not to be confused with `isEmbedded()` from utils/platform: same query key,
  // different value (`embedded=1`) and a different host (the mobile app's
  // WebView). Two flags, deliberately distinct — this one only hides the
  // topbar, that one strips the whole app chrome.
  const isInlineEmbed = searchParams.get('embedded') === 'true';
  const adapter = useDocsAdapter();

  // Template picked at creation (SPA nav-state from useOfficeTemplates). Seeds the fresh
  // sheet's workbook on first open; the bridge's `seeded` guard ignores it
  // once the doc has content, so a reload (state gone) is a no-op.
  const seedWorkbook = (location.state as { sheetTemplate?: Partial<IWorkbookData> } | null)
    ?.sheetTemplate;
  const { user, isAuthResolved } = useAuth({ lazy: true });
  const isGuest = Boolean(isAuthResolved) && !user;

  const guestIdentity = useMemo(() => (isGuest ? getOrCreateGuestIdentity() : null), [isGuest]);

  const API_BASE = useMemo(() => adapter.getApiBaseUrl(), [adapter]);

  const { data: docData, isLoading: docIsLoading } = useQuery<Document | null>({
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

  useDocumentTitle(docData?.title);

  // Write access comes from the server, from the rule the collab connection
  // enforces; a missing field reads as read-only (#4893).
  const canEdit = docData?.can_edit === true;

  const queryClient = useQueryClient();
  const { mutateAsync: updateDocument } = useUpdateDocument();

  const handleTitleChange = useCallback(
    async (newTitle: string) => {
      if (!id) return;
      const activeKey = ['document', id];
      queryClient.setQueryData(activeKey, (old: Document | undefined) =>
        old ? { ...old, title: newTitle } : old
      );
      try {
        await updateDocument({ id, updates: { title: newTitle } });
      } catch {
        await queryClient.invalidateQueries({ queryKey: activeKey });
      }
    },
    [id, queryClient, updateDocument]
  );

  const [showShareModal, setShowShareModal] = useState(false);
  const [univerAPI, setUniverAPI] = useState<FUniver | null>(null);
  const [darkMode] = useDarkMode();
  // Univers Fußleiste (Blatt-Reiter, Zoom, Blattmenü) reicht bis zur unteren
  // rechten Ecke. Ohne Anmeldung legt sich der Support-Button über Zoom-Regler
  // und Zoomwert und verdeckt sie samt Fokusring (WCAG 2.4.11, #6270).
  useScreenCornerReservation({ corner: 'bottom-right', vertical: '2.5rem' });
  const [chatOpen, setChatOpen] = useState(false);
  // Sticky: once opened, the chat panel stays mounted so runtime + Hocuspocus
  // connection survive close/reopen (docs pattern).
  const [hasOpenedChat, setHasOpenedChat] = useState(false);
  useEffect(() => {
    // Sticky latch: flips once when chat first opens, then settles (guarded by
    // !hasOpenedChat). Keeps the chat panel mounted across close/reopen.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (chatOpen && !hasOpenedChat) setHasOpenedChat(true);
  }, [chatOpen, hasOpenedChat]);

  const currentUser = useMemo(
    () => (user ? { userID: String(user.id), name: user.display_name ?? 'Unbekannt' } : null),
    [user]
  );

  const collabConfig = useCollaborationConfig();
  const { ydoc, provider, isConnected, isSynced, isLocalLoaded, authError } = useCollaboration({
    documentId: isAuthResolved ? id || '' : '',
    user: isGuest
      ? null
      : user
        ? { id: String(user.id), display_name: user.display_name, email: user.email }
        : null,
    config: collabConfig,
    isGuest,
    guestId: guestIdentity?.guestId,
    guestName: guestIdentity?.guestName,
  });
  const collaborators = useCollaborators(provider);
  const syncGate = useSyncGate(provider, isSynced, ydoc, isLocalLoaded);
  const editorReady = syncGate === 'ready';
  const connectionStatus = useDelayedConnectionStatus(isConnected, isLocalLoaded);

  // Not embedded: the tour paints a full-viewport overlay with its own controls
  // over a WebView the user cannot navigate away from.
  useTourAutostart('sheets', editorReady && !!univerAPI && !isGuest && !isEmbedded(), () => {
    void import('../tours/sheetsTour').then((m) => m.startSheetsTour());
  });

  useEffect(() => {
    if (!authError) return;
    const message = getAuthErrorMessage(authError);
    if (message) {
      void import('sonner').then(({ toast }) => toast.error(message));
    }
  }, [authError]);

  const isEditable = canEdit && !authError;

  // The app's native bar: the same actions as the bar below, as menu entries.
  // Univer reports no undo state to the facade, so both stay enabled once it is
  // live, as its own ribbon does.
  const formatActions = useSheetFormatActions(isEditable ? univerAPI : null, docData?.title);
  const nativeBar = useNativeEditorBar({
    title: docData?.title ?? null,
    canEdit: isEditable,
    onRename: (title) => void handleTitleChange(title),
    history: {
      canUndo: !!univerAPI,
      canRedo: !!univerAPI,
      undo: () => void univerAPI?.undo(),
      redo: () => void univerAPI?.redo(),
    },
    onShare: isGuest ? undefined : () => setShowShareModal(true),
    actions: [
      ...(isGuest ? [] : [{ id: 'chat', label: 'Chat', run: () => setChatOpen((v) => !v) }]),
      ...(formatActions
        ? [
            { id: 'crosshair', label: 'Fadenkreuz', run: formatActions.toggleCrosshair },
            ...SHEET_DOWNLOADS.map(({ format, label }) => ({
              id: `export-${format}`,
              label,
              run: () => formatActions.exportAs(format),
            })),
          ]
        : []),
    ],
  });
  const { enabled: aiEditEnabled } = useDocAiEditEnabled(id || '');

  // Embedded (docked-in-chat) mode has no chat sidebar of its own — the loop's
  // edit_document tool on the docked sheet is planned server-side and relayed
  // here from the OUTER chat page's SSE stream via postMessage (ArtifactPanel), since an
  // iframe is a separate JS realm the outer page's own store can't reach.
  // Applies through the exact same executor the in-editor AI assistant uses
  // (applySheetOperations — Univer Facade, so it flows through the collab
  // bridge and lands on the native undo stack). Gated on the same "KI darf
  // bearbeiten" lock (useDocAiEditEnabled) the in-editor chat's own
  // registerEditHandler respects — this path must not bypass it.
  // Docked chat edits: highlighted locally (never in the workbook/Yjs) until the
  // person keeps or undoes them.
  const reviewRef = useRef<{ steps: number; cleanup: () => void } | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [reviewCanUndo, setReviewCanUndo] = useState(false);
  useEffect(() => () => reviewRef.current?.cleanup(), []);
  const handleKeepChatEdit = useCallback(() => {
    reviewRef.current?.cleanup();
    reviewRef.current = null;
    setReviewCount(0);
  }, []);
  const handleUndoChatEdit = useCallback(async () => {
    const review = reviewRef.current;
    reviewRef.current = null;
    setReviewCount(0);
    if (!review || !univerAPI) return;
    const workbook = univerAPI.getActiveWorkbook();
    await undoChatEdit({
      // The workbook's own undo, not `univerAPI.undo()` (which needs a focused unit).
      undo: () => workbook?.undo(),
      steps: review.steps,
      cleanup: review.cleanup,
    });
  }, [univerAPI]);

  // Applies one chat batch. Docked in the chat panel it also opens the review —
  // highlight plus „Rückgängig“/„Behalten“ — for both chat paths: the queued
  // edit_sheet batches (the main one) and editor_operations the panel forwards.
  const applyChatBatch = useCallback(
    async (ops: SheetOperation[]) => {
      const workbook = univerAPI?.getActiveWorkbook();
      if (!univerAPI || !workbook) return { applied: 0, skipped: [] };
      if (!isInlineEmbed) return applySheetOperations(workbook, ops, univerAPI);
      const batch = beginChatBatch(univerAPI);
      const result = await applySheetOperations(workbook, ops, univerAPI);
      // Read right after the batch: nothing else runs in between that could add steps.
      const steps = batch.steps();
      if (result.applied > 0) {
        reviewRef.current?.cleanup();
        const ranges = touchedRanges(ops);
        const clearHighlight = applyHighlight(univerAPI, ranges);
        // Any later change — the person's own or a peer's — settles the review as „Behalten“,
        // so „Rückgängig“ can never undo anything but this batch.
        const stopWatching = batch.watchForeignChanges(handleKeepChatEdit);
        reviewRef.current = {
          steps,
          cleanup: () => {
            stopWatching();
            clearHighlight();
          },
        };
        setReviewCount(ranges.length || result.applied);
        setReviewCanUndo(steps > 0);
      }
      return result;
    },
    [univerAPI, isInlineEmbed, handleKeepChatEdit]
  );

  useEffect(() => {
    if (!isInlineEmbed || !univerAPI || !isEditable || !id) return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { source: string | null; payload: unknown } | null;
      if (data?.source !== 'gruenerator-artifact-panel') return;
      const parsed = editorOperationsEventSchema.safeParse(data.payload);
      if (!parsed.success) return;
      const payload = parsed.data;
      if (payload.targetId !== id || payload.surface !== 'sheet') return;
      void (async () => {
        const { toast } = await import('sonner');
        if (!aiEditEnabled) {
          toast.info('KI-Bearbeitung ist deaktiviert — es wurde nichts an der Tabelle geändert.');
          return;
        }
        const ops: SheetOperation[] = [];
        for (const raw of payload.operations) {
          const op = sheetOperationSchema.safeParse(raw);
          if (op.success) ops.push(op.data);
        }
        if (ops.length === 0) return;
        const { applied, skipped } = await applyChatBatch(ops);
        if (applied > 0) {
          toast.success(`${applied} Änderung${applied === 1 ? '' : 'en'} übernommen.`, {
            id: 'sheet-edit-applied',
            duration: 2000,
          });
        }
        if (skipped.length > 0) toast.warning(skipped.join(' · '));
      })();
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isInlineEmbed, univerAPI, isEditable, id, aiEditEnabled, applyChatBatch]);

  // Docked in the chat panel: its „Exportieren“ menu commands this editor, since
  // the workbook only exists in the live Univer instance.
  const title = docData?.title || 'Tabelle';
  useArtifactPanelExportCommand(
    isInlineEmbed,
    {
      xlsx: univerAPI ? () => downloadActiveWorkbook(univerAPI, title, 'xlsx') : null,
      ods: univerAPI ? () => downloadActiveWorkbook(univerAPI, title, 'ods') : null,
      csv: univerAPI ? () => downloadActiveWorkbook(univerAPI, title, 'csv') : null,
    },
    () => void queryClient.invalidateQueries({ queryKey: ['document', id] })
  );

  // Chat edits (edit_sheet) are queued on the Y.Doc, not streamed: only a live
  // Univer editor can run them. Claiming goes through the API so exactly one
  // tab removes (and applies) each batch.
  useEffect(() => {
    if (!univerAPI || !isEditable || !id || !ydoc || !editorReady) return;
    const pending = ydoc.getArray(SHEET_YDOC_KEYS.pendingOps);
    let lockedToasted = false;
    const drain = async () => {
      const { toast } = await import('sonner');
      const result = await drainPendingSheetOps({
        aiEditEnabled,
        claim: async () => {
          const res = await getContractsClient().sheets.claimPendingOps({
            params: { id },
            body: {},
          });
          return res.status === 200 ? res.body.batches : [];
        },
        apply: applyChatBatch,
      });
      if (result.status === 'locked') {
        if (!lockedToasted) {
          lockedToasted = true;
          toast.info(
            'KI-Bearbeitung ist deaktiviert — Änderungen aus dem Chat warten, bis du sie wieder erlaubst.'
          );
        }
        return;
      }
      if (result.applied > 0) {
        toast.success(
          `${result.applied} Änderung${result.applied === 1 ? '' : 'en'} aus dem Chat übernommen.`,
          { id: 'sheet-edit-applied', duration: 2000 }
        );
      }
      if (result.skipped.length > 0) toast.warning(result.skipped.join(' · '));
    };
    const onChange = () => {
      if (pending.length > 0) void drain().catch(() => undefined);
    };
    onChange();
    pending.observe(onChange);
    return () => pending.unobserve(onChange);
  }, [univerAPI, isEditable, id, ydoc, editorReady, aiEditEnabled, applyChatBatch]);

  if (docIsLoading || !isAuthResolved) {
    return (
      <div className="flex flex-col h-full">
        {!nativeBar && (
          <div className="flex items-center gap-sm px-md py-xs border-b border-grey-200 dark:border-grey-700">
            <Skeleton className="h-5 w-48" />
            <div className="ml-auto flex gap-xs">
              <Skeleton className="h-8 w-8 rounded-md" />
              <Skeleton className="h-8 w-8 rounded-md" />
            </div>
          </div>
        )}
        <div className="flex-1" />
      </div>
    );
  }

  if (docData?.share_mode === 'authenticated' && isGuest) {
    return (
      <div className="flex items-center justify-center h-full flex-col gap-4 text-grey-500">
        <span className="text-foreground-heading font-medium">{docData.title || 'Tabelle'}</span>
        <span>Diese Tabelle erfordert eine Anmeldung.</span>
        <a
          href={`/login?redirectTo=${encodeURIComponent(`/office/${id}`)}`}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 no-underline transition-colors"
        >
          Anmelden
        </a>
      </div>
    );
  }

  if (!docData) {
    return (
      <div className="flex items-center justify-center h-full flex-col gap-4 text-grey-500">
        <span>Tabelle nicht gefunden oder nicht öffentlich</span>
        {isGuest && (
          <a
            href={`/login?redirectTo=${encodeURIComponent(`/office/${id}`)}`}
            className="text-secondary-600 dark:text-secondary-400 underline"
          >
            Anmelden
          </a>
        )}
      </div>
    );
  }

  if (isGuest && authError) {
    return (
      <div className="flex items-center justify-center h-full flex-col gap-4 text-grey-500">
        <span>{getAuthErrorMessage(authError) || 'Verbindung zur Tabelle fehlgeschlagen.'}</span>
        <a
          href={`/login?redirectTo=${encodeURIComponent(`/office/${id}`)}`}
          className="text-secondary-600 dark:text-secondary-400 underline"
        >
          Anmelden
        </a>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col relative">
      {isInlineEmbed && reviewCount > 0 && (
        <ChatEditReviewBar
          count={reviewCount}
          onUndo={reviewCanUndo ? () => void handleUndoChatEdit() : null}
          onKeep={handleKeepChatEdit}
        />
      )}
      {!isInlineEmbed && !nativeBar && (
        <EditorTopBar
          dataTour="sheets-topbar"
          title={docData.title}
          connectionStatus={connectionStatus}
          onBack={isGuest || isDesktopApp() ? undefined : handleBack}
          editable={isEditable}
          onTitleChange={handleTitleChange}
          rightActions={
            <>
              {isGuest && guestIdentity && (
                <GuestBadge
                  guestName={guestIdentity.guestName}
                  guestColor={guestIdentity.guestColor}
                  guestIcon={GUEST_ANIMALS[guestIdentity.guestAnimalIndex].icon}
                  loginUrl={`/login?redirectTo=${encodeURIComponent(`/office/${id}`)}`}
                />
              )}
              {!isGuest && !canEdit && (
                <div className="flex items-center py-1 px-2.5 text-[0.75rem] rounded-full bg-grey-100/60 dark:bg-grey-800/40 text-grey-600 dark:text-grey-400 border border-grey-200/50 dark:border-grey-700/50">
                  Lesezugriff
                </div>
              )}
              <span className="max-sm:hidden">
                <CollaboratorAvatars collaborators={collaborators} />
              </span>
              {!isGuest && (
                <button
                  className={`glass-btn ${chatOpen ? 'active' : ''}`}
                  onClick={() => setChatOpen((v) => !v)}
                  aria-label="Chat"
                  title="Chat"
                  data-tour="sheets-chat-toggle"
                >
                  <FiMessageSquare />
                </button>
              )}
              {/* Undo/redo are the ribbon's first group now — a second pair here
                would just be a duplicate. */}
              {isEditable && univerAPI && (
                <SheetFormatMenu univerAPI={univerAPI} documentTitle={docData.title} />
              )}
              {!isGuest && (
                <button
                  className="glass-btn"
                  onClick={() => setShowShareModal(true)}
                  aria-label="Teilen"
                  title="Teilen"
                >
                  <FiShare2 />
                </button>
              )}
            </>
          }
        />
      )}

      <div className="flex-1 min-h-0 flex flex-row overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col" data-tour="sheets-grid">
          {editorReady && ydoc ? (
            <SheetsEditor
              key={id}
              documentId={id!}
              ydoc={ydoc}
              awareness={provider?.awareness ?? null}
              editable={isEditable}
              darkMode={darkMode}
              onReady={setUniverAPI}
              seedWorkbook={seedWorkbook}
              currentUser={currentUser}
              onAnnounce={announce}
            />
          ) : syncGate === 'unavailable' ? (
            <CollabUnavailable provider={provider} />
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-grey-500">
              Tabelle wird geladen…
            </div>
          )}
        </div>

        {hasOpenedChat && id && (
          <EditorChatPanel
            open={chatOpen}
            onClose={() => setChatOpen(false)}
            closeLabel="Chat schließen"
            placement="inline"
            dataTour="sheets-chat"
          >
            <SheetsChatPanel
              documentId={id}
              userId={user ? String(user.id) : null}
              userName={user?.display_name ?? null}
              documentTitle={docData?.title ?? null}
              univerAPI={univerAPI}
              isOpen={chatOpen}
            />
          </EditorChatPanel>
        )}
      </div>

      {showShareModal && (
        <Suspense fallback={null}>
          <ShareModal
            heading="Sheet teilen"
            documentId={id!}
            documentTitle={docData.title}
            onClose={() => setShowShareModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function SheetsEditorPage() {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <ErrorBoundary>
        <SheetsEditorContent />
      </ErrorBoundary>
    </DocsProvider>
  );
}
