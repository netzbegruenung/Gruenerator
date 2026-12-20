import {
  CLOUD_EXPORT_LABELS,
  CONNECTOR_SEND_LABELS,
  ConnectorTargetDialog,
  EditorChatPanel,
  notifyCloudExportResult,
  notifyConnectorSendResult,
  sendToConnector,
  uploadToCloud,
  useConnectedProvidersQuery,
} from '@gruenerator/chat';
import {
  CollabUnavailable,
  useCollaboration,
  useCollaborators,
  useDelayedConnectionStatus,
  useSyncGate,
  getAuthErrorMessage,
} from '@gruenerator/collab';
import {
  type CloudExportProvider,
  type ConnectorTargetProvider,
  cloudExportProviderSchema,
  connectorTargetProviderSchema,
} from '@gruenerator/contracts';
import {
  DocsProvider,
  useDocumentChat,
  BlockNoteEditor as BlockNoteEditorComponent,
  SuggestionsSidebar,
  usePendingDocAI,
  useDocUndoState,
  useSuggestionMode,
  hasPendingSuggestions,
  useVersionHistoryShortcut,
  useDocsAdapter,
  useUpdateDocument,
  lazyWithRetry,
  highlightPassages,
  ErrorBoundary,
  type Document,
} from '@gruenerator/docs';
import { EditorTopBar } from '@gruenerator/shared/components/EditorTopBar';
import { useIsTouchDevice, useMediaQuery } from '@gruenerator/shared/hooks';
import { hasNativeHost } from '@gruenerator/shared/platform';
import { markdownToPlainText } from '@gruenerator/shared/utils';
import { Fab, Skeleton, useIsMobile, useScreenCornerReservation } from '@gruenerator/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  memo,
} from 'react';
import { createPortal } from 'react-dom';
import {
  FiCheck,
  FiChevronDown,
  FiClock,
  FiCornerUpLeft,
  FiCornerUpRight,
  FiDownload,
  FiEdit3,
  FiList,
  FiMessageCircle,
  FiMessageSquare,
  FiMoreVertical,
  FiShare2,
  FiSidebar,
  FiX,
} from 'react-icons/fi';
import { PiSun, PiMoon, PiDesktop } from 'react-icons/pi';
import { useBeforeUnload, useParams, useSearchParams } from 'react-router-dom';

import { CollaboratorAvatars } from '../../components/editor/CollaboratorAvatars';
import useDarkMode from '../../components/hooks/useDarkMode';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { useCanSeeSites } from '../../config/sitesGate';
import { useAuth } from '../../hooks/useAuth';
import { useCollaborationConfig } from '../../hooks/useCollaborationConfig';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { useNativeEditorBar } from '../../hooks/useNativeEditorBar';
import { useExportStore, type PdfExportOptions } from '../../stores/core/exportStore';
import { downloadBlob } from '../../utils/downloadFile';
import { isDesktopApp, isEmbedded } from '../../utils/platform';
import { platformFetch } from '../../utils/platformFetch';
import { useArtifactPanelExportCommand } from '../chat/useArtifactPanelExportCommand';
import { letterheadApi, LETTERHEADS_QUERY_KEY } from '../settings/letterheadApi';
import { useTourAutostart } from '../tours/useTourAutostart';

import { DocAiReviewBar } from './DocAiReviewBar';
import { webAppDocsAdapter } from './docsAdapter';
import { GuestBadge, GUEST_ANIMALS } from './GuestBadge';
import { getOrCreateGuestIdentity } from './guestIdentity';
import { blockLines, detectRecipient, stripDetectedBlocks } from './letterDetection';
import { PdfExportDialog, type PdfExportSubmit } from './PdfExportDialog';
import { type BlogArticleDraft, PublishToBlogDialog } from './PublishToBlogDialog';

import type { LetterheadChoice } from './LetterheadChooser';
import type { Block, BlockNoteEditor } from '@blocknote/core';

const MemoizedBlockNoteEditor = memo(BlockNoteEditorComponent);

const ShareModal = lazyWithRetry(() =>
  import('@gruenerator/docs').then((m) => ({ default: m.ShareModal }))
);
const ChatSidebar = lazyWithRetry(() =>
  import('@gruenerator/docs').then((m) => ({ default: m.ChatSidebar }))
);
const DocsChatPanel = lazyWithRetry(() =>
  import('./DocsChatPanel').then((m) => ({ default: m.DocsChatPanel }))
);

type SidebarPanel = 'chat' | 'legacy-chat' | 'comments' | 'versions' | 'suggestions';

const SIDEBAR_TITLES: Record<SidebarPanel, string> = {
  chat: 'Chat',
  'legacy-chat': 'Älterer Chat',
  comments: 'Kommentare',
  versions: 'Versionen',
  suggestions: 'Änderungen',
};

// Die Seitenleiste (Chat/Kommentare/Versionen/Änderungen) ist `w-80` und reicht
// bis zum rechten Viewport-Rand; unter `md` deckt sie ihn ganz. Als eigene
// Komponente, weil `effectivePanel` erst hinter den Lade- und Fehler-Rückgaben
// von `EditorContent` feststeht — ein Hook dort verletzte die Rules of Hooks.
const SIDEBAR_CORNERS = ['top-right', 'bottom-right'] as const;

function SidebarCornerReservation() {
  const isMobile = useIsMobile();
  useScreenCornerReservation({
    corner: SIDEBAR_CORNERS,
    horizontal: '20rem',
    blocked: isMobile,
  });
  return null;
}

function EditorFAB({
  showDisconnected,
  sidebarOpen,
  onToggleSidebar,
}: {
  showDisconnected: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}) {
  return (
    <Fab
      icon={<FiSidebar />}
      active={sidebarOpen}
      showDot={showDisconnected}
      dotLabel="Verbindung getrennt"
      onClick={onToggleSidebar}
      aria-label="Seitenleiste ein-/ausblenden"
    />
  );
}

function EditorContent() {
  const { id } = useParams<{ id: string }>();
  const handleBack = useHostAwareBack('/workplace');
  const [searchParams, setSearchParams] = useSearchParams();
  // The chat panel's docked preview iframe (ArtifactPanel). Distinct from
  // `isEmbedded()` in utils/platform, which is the mobile WebView host and
  // uses `embedded=1` on the same query key.
  const isInlineEmbed = searchParams.get('embedded') === 'true';
  const adapter = useDocsAdapter();
  const { user, isAuthResolved } = useAuth({ lazy: true });
  // Drives both the menu's availability hint and the chooser's options.
  const { data: letterheads = [] } = useQuery({
    queryKey: LETTERHEADS_QUERY_KEY,
    queryFn: letterheadApi.list,
    enabled: Boolean(user),
    staleTime: 5 * 60 * 1000,
  });
  const isGuest = Boolean(isAuthResolved) && !user;
  const [, , themePreference, cycleTheme] = useDarkMode();

  const guestIdentity = useMemo(() => (isGuest ? getOrCreateGuestIdentity() : null), [isGuest]);

  // Reliable identity for track-changes attribution — the auth user (or guest),
  // the same source the assistant chat uses for the display name. Passed to the
  // editor so suggestions aren't left "Unbekannt" when Yjs awareness is empty.
  const suggestionAuthor = useMemo(() => {
    if (user) {
      return {
        id: String(user.id),
        name: user.display_name || user.email || 'Unbekannt',
      };
    }
    if (guestIdentity) {
      return {
        id: guestIdentity.guestId,
        name: guestIdentity.guestName,
        color: guestIdentity.guestColor,
      };
    }
    return null;
  }, [user, guestIdentity]);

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
        // useUpdateDocument also syncs the documents-list cache on success,
        // so the rename shows up on the list page immediately.
        await updateDocument({ id, updates: { title: newTitle } });
      } catch {
        // Refetch the canonical state instead of writing back the closure's
        // possibly outdated docData snapshot.
        await queryClient.invalidateQueries({ queryKey: activeKey });
      }
    },
    [id, queryClient, updateDocument]
  );

  const [showShareModal, setShowShareModal] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [showExportSubmenu, setShowExportSubmenu] = useState(false);
  // The old export was local and instant; the server round-trip takes seconds,
  // so a second click has to be blocked rather than queueing another render.
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showPdfDialog, setShowPdfDialog] = useState(false);
  const [blogDraft, setBlogDraft] = useState<BlogArticleDraft | null>(null);
  const canSeeSites = useCanSeeSites();
  const [activeSidebar, setActiveSidebar] = useState<SidebarPanel | null>(null);
  // Sticky: once the chat panel is opened, DocsChatPanel stays mounted to
  // preserve its runtime + Hocuspocus connection across close/reopen. Avoids
  // paying the chat infra cost for users who never open the panel.
  const [hasOpenedChat, setHasOpenedChat] = useState(false);
  useEffect(() => {
    // Sticky latch: flips once when chat first opens, then settles (guarded by
    // !hasOpenedChat). Keeps DocsChatPanel mounted across close/reopen.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (activeSidebar === 'chat' && !hasOpenedChat) setHasOpenedChat(true);
  }, [activeSidebar, hasOpenedChat]);
  const [editor, setEditor] = useState<BlockNoteEditor | null>(null);

  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const actionsButtonRef = useRef<HTMLButtonElement>(null);
  const [actionsMenuRect, setActionsMenuRect] = useState<{ top: number; right: number } | null>(
    null
  );
  const commentsPortalRef = useRef<HTMLDivElement>(null);
  const [commentsPortalTarget, setCommentsPortalTarget] = useState<HTMLElement | null>(null);
  const versionsPortalRef = useRef<HTMLDivElement>(null);
  const [versionsPortalTarget, setVersionsPortalTarget] = useState<HTMLElement | null>(null);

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
  // Gate the editor mount until the initial Yjs sync completes (or times out).
  // Binding the y-prosemirror view to a not-yet-synced doc crashes with
  // "nodeSize undefined" when the first server state restructures the doc.
  const syncGate = useSyncGate(provider, isSynced, ydoc, isLocalLoaded);
  const editorReady = syncGate === 'ready';

  // Not embedded: the tour paints a full-viewport overlay with its own controls
  // over a WebView the user cannot navigate away from.
  useTourAutostart('docs', editorReady && !!docData && !isGuest && !isEmbedded(), () => {
    void import('../tours/docsTour').then((m) => m.startDocsTour());
  });

  const commentCount = useSyncExternalStore(
    useCallback(
      (onChange) => {
        if (!ydoc) return () => {};
        const threads = ydoc.getMap('threads');
        threads.observe(onChange);
        return () => threads.unobserve(onChange);
      },
      [ydoc]
    ),
    () => (ydoc ? ydoc.getMap('threads').size : 0),
    () => 0
  );

  const { enabled: suggestionModeEnabled, toggle: toggleSuggestionMode } = useSuggestionMode(
    ydoc,
    id ?? ''
  );
  // Tailwind max-md boundary — below it the sidebar is a full-screen overlay.
  const isMobile = useMediaQuery('(max-width: 767px)');
  // BlockNote pins `bn-scroll-container` to the visual viewport, so the keyboard
  // shrinks the page instead of panning it, and the mobile toolbar stays on the
  // keyboard. Touch only: on desktop it would pin the page to a pinch zoom. Not
  // in the chat's embed iframe, whose viewport the keyboard doesn't resize.
  const pinToVisualViewport = useIsTouchDevice() && !isInlineEmbed;
  // Mode and panel are independent: on desktop enabling still auto-opens the
  // sidebar for review, but on mobile the panel is a full-screen overlay that
  // would trap the user, so it only opens via "Änderungen prüfen".
  const toggleSuggestions = useCallback(() => {
    const willEnable = !suggestionModeEnabled;
    toggleSuggestionMode();
    if (willEnable) {
      if (!isMobile) setActiveSidebar('suggestions');
    } else {
      setActiveSidebar((prev) => (prev === 'suggestions' ? null : prev));
    }
  }, [suggestionModeEnabled, toggleSuggestionMode, isMobile]);

  const { messages, sendMessage, getLocalUser, setTyping, typingUsers } = useDocumentChat({
    ydoc,
    provider,
    isSynced,
  });

  useEffect(() => {
    if (!authError) return;
    const message = getAuthErrorMessage(authError);
    if (message) {
      void import('sonner').then(({ toast }) => toast.error(message));
    }
  }, [authError]);

  // A WebSocket auth failure (deleted / access denied) means we've lost live
  // access even if the REST permissions in docData still say we can edit. Once
  // that happens the collab session is torn down (cache deleted, socket gone),
  // so any further edit would persist nowhere and silently vanish on reload —
  // lock editing down.
  const isEditable = canEdit && !authError;

  const handleEditorReady = useCallback((editorInstance: BlockNoteEditor) => {
    setEditor(editorInstance);
  }, []);

  // While AI suggestions are pending review, the changes live in a detached
  // (un-synced) Y.Doc fork. Warn before a hard navigation (refresh / tab close /
  // browser back) so they aren't silently lost. In-app route changes are not
  // blocked here — that needs a react-router data router (tracked separately).
  const hasPendingAIChanges = usePendingDocAI(editor);
  // Discoverable undo/redo over BlockNote's existing per-user collab undo stack
  // (the same one Cmd+Z drives). Also covers accepted AI changes (see
  // reviewDocumentAI.ts) and works when no keyboard is present.
  const { canUndo, canRedo, undo, redo } = useDocUndoState(editor);
  useBeforeUnload(
    useCallback(
      (event: BeforeUnloadEvent) => {
        if (!hasPendingAIChanges) return;
        event.preventDefault();
        event.returnValue = '';
      },
      [hasPendingAIChanges]
    )
  );

  useEffect(() => {
    if (!showActionsMenu) {
      // Collapse the submenu when its parent menu closes; this effect also owns
      // the click-outside listener below, so the reset lives here.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShowExportSubmenu(false);
      return;
    }
    const handleClickOutside = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setShowActionsMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showActionsMenu]);

  // Exporters render suggestion marks as normal text (deletions would leak,
  // insertions lose their pending status), so block export while any are open.
  // The message is actionable only for editors; viewers (who can't resolve
  // suggestions) get a plain statement instead of a dead-end instruction.
  const exportBlockedBySuggestions = useCallback(() => {
    const view = editor?.prosemirrorView;
    if (!view || !hasPendingSuggestions(view.state.doc)) return false;
    const message = canEdit
      ? 'Das Dokument enthält offene Änderungsvorschläge. Bitte zuerst alle annehmen oder ablehnen.'
      : 'Das Dokument enthält offene Änderungsvorschläge und kann derzeit nicht exportiert werden.';
    void import('sonner').then(({ toast }) => toast.error(message));
    return true;
  }, [editor, canEdit]);

  const handleExport = useCallback(async () => {
    if (!docData || !editor) return;
    if (exportBlockedBySuggestions()) return;
    try {
      const { createDocxExporter } = await import('./documentExporters');
      const exporter = createDocxExporter();
      const blob = await exporter.toBlob(editor.document);
      await downloadBlob(blob, `${docData.title || 'Dokument'}.docx`);
      setShowActionsMenu(false);
    } catch (error) {
      console.error('Export failed:', error);
      void import('sonner').then(({ toast }) => toast.error('Export fehlgeschlagen'));
    }
  }, [docData, editor, exportBlockedBySuggestions]);

  /**
   * PDF export goes through the SERVER renderer (POST /api/exports/pdf).
   *
   * The old client-side @blocknote/xl-pdf-exporter path produced an untagged
   * PDF with no Grünen CI — a screen reader got nothing out of it — and a
   * letterhead was impossible there. The HTML is serialised from the LIVE
   * editor rather than fetched from /api/docs/:id/export/html, because that
   * route reads a Yjs snapshot written only every 5 minutes: typing a sentence
   * and exporting immediately would silently drop it.
   */
  const runPdfExport = useCallback(
    async (options?: PdfExportOptions, selectBlocks?: (blocks: Block[]) => Block[]) => {
      if (!docData || !editor) return;
      if (exportBlockedBySuggestions()) return;
      if (isExportingPdf) return;
      const { toast } = await import('sonner');
      setIsExportingPdf(true);
      setShowActionsMenu(false);
      const pending = toast.loading('PDF wird erstellt …');
      try {
        const { blocksToHTML } = await import('@gruenerator/docs');
        // Any block filtering happens BEFORE serialising: a line-based
        // transform on HTML matches nothing, which is how the "remove
        // recognised lines" option silently did nothing.
        const blocks = selectBlocks ? selectBlocks(editor.document) : editor.document;
        const html = await blocksToHTML(editor, blocks);
        // blocksToHTML swallows its errors and returns '' — exporting that
        // would download a PDF reading "enthält keinen Inhalt".
        if (!html.trim()) throw new Error('Das Dokument konnte nicht gelesen werden.');
        const content = html;
        await useExportStore.getState().generatePDF(content, docData.title || 'Dokument', options);
        toast.success('PDF erstellt', { id: pending });
      } catch (error) {
        console.error('PDF export failed:', error);
        toast.error(error instanceof Error ? error.message : 'PDF-Export fehlgeschlagen', {
          id: pending,
        });
      } finally {
        setIsExportingPdf(false);
      }
    },
    [docData, editor, exportBlockedBySuggestions, isExportingPdf]
  );

  const handleExportPDF = useCallback(() => void runPdfExport(), [runPdfExport]);

  const handleExportODT = useCallback(async () => {
    if (!docData || !editor) return;
    if (exportBlockedBySuggestions()) return;
    try {
      const { createOdtExporter } = await import('./documentExporters');
      const exporter = createOdtExporter();
      const blob = await exporter.toODTDocument(editor.document);
      await downloadBlob(blob, `${docData.title || 'Dokument'}.odt`);
      setShowActionsMenu(false);
    } catch (error) {
      console.error('ODT export failed:', error);
      void import('sonner').then(({ toast }) => toast.error('ODT-Export fehlgeschlagen'));
    }
  }, [docData, editor, exportBlockedBySuggestions]);

  /**
   * Markdown is BlockNote's own serialisation (the one Slack already gets);
   * text is that Markdown without its markup, the same conversion the chat's
   * answer menu uses.
   */
  const handleExportText = useCallback(
    async (format: 'md' | 'txt') => {
      if (!docData || !editor) return;
      if (exportBlockedBySuggestions()) return;
      try {
        const markdown = editor.blocksToMarkdownLossy(editor.document);
        const body = format === 'md' ? markdown : markdownToPlainText(markdown);
        const type = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
        await downloadBlob(new Blob([body], { type }), `${docData.title || 'Dokument'}.${format}`);
        setShowActionsMenu(false);
      } catch (error) {
        console.error(`${format} export failed:`, error);
        void import('sonner').then(({ toast }) => toast.error('Export fehlgeschlagen'));
      }
    },
    [docData, editor, exportBlockedBySuggestions]
  );

  /** The live editor's Markdown as a blog article draft; the dialog picks the Website. */
  const handleExportToBlog = useCallback(async () => {
    if (!docData || !editor) return;
    if (exportBlockedBySuggestions()) return;
    setShowActionsMenu(false);
    const [{ docMarkdownToArticle }, { isArticleDocEmpty }] = await Promise.all([
      import('@gruenerator/contracts/site-markdown'),
      import('@gruenerator/contracts'),
    ]);
    const title = docData.title?.trim() || 'Ohne Titel';
    const article = docMarkdownToArticle(editor.blocksToMarkdownLossy(editor.document), title);
    if (isArticleDocEmpty(article.body)) {
      void import('sonner').then(({ toast }) => toast.error('Das Dokument ist leer.'));
      return;
    }
    setBlogDraft({ title, ...article });
  }, [docData, editor, exportBlockedBySuggestions]);

  // Docked in the chat panel: its „Exportieren“ menu commands this editor, since
  // docx/pdf are built from the live editor, not by the server. runPdfExport
  // needs no user gesture, so the command can call it directly.
  const editorReadyForExport = !!docData && !!editor;
  // `?export=docx|pdf` is the order of a Workplace card's „Herunterladen": run it
  // once the content has synced (an earlier run would export an empty document),
  // then drop it so a reload does not download again.
  const exportOrder = searchParams.get('export');
  const exportOrderDone = useRef(false);
  useEffect(() => {
    if (exportOrderDone.current || !editorReady || !editorReadyForExport) return;
    if (exportOrder !== 'docx' && exportOrder !== 'pdf') return;
    exportOrderDone.current = true;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('export');
        return next;
      },
      { replace: true }
    );
    if (exportOrder === 'docx') void handleExport();
    else void runPdfExport();
  }, [editorReady, editorReadyForExport, exportOrder, handleExport, runPdfExport, setSearchParams]);
  const stopHighlightRef = useRef<() => void>(() => {});
  // Unmount ends the highlight at once (listeners and timers), not after its 8 s.
  useEffect(() => () => stopHighlightRef.current(), []);
  useArtifactPanelExportCommand(
    isInlineEmbed,
    {
      docx: editorReadyForExport ? handleExport : null,
      pdf: editorReadyForExport ? () => runPdfExport() : null,
      odt: editorReadyForExport ? handleExportODT : null,
      md: editorReadyForExport ? () => handleExportText('md') : null,
      txt: editorReadyForExport ? () => handleExportText('txt') : null,
    },
    () => void queryClient.invalidateQueries({ queryKey: ['document', id] }),
    (passages) => {
      // Marker only (a decoration in this view): never written to the document.
      if (!editor) return;
      stopHighlightRef.current();
      stopHighlightRef.current = highlightPassages(editor, passages);
    }
  );

  /**
   * Run an export from a chooser result, saving the Absender first when the
   * user ticked "für später speichern" — through the same create call the
   * settings tab uses, so both paths produce the same thing.
   */
  const runWithChoice = useCallback(
    async (
      choice: LetterheadChoice,
      layout: 'letterhead' | 'letter',
      letter?: PdfExportSubmit['letter'],
      selectBlocks?: (blocks: Block[]) => Block[]
    ) => {
      let letterheadId = choice.letterheadId;
      if (choice.saveForLater) {
        try {
          const saved = await letterheadApi.create(choice.saveForLater);
          letterheadId = saved.id;
          await queryClient.invalidateQueries({ queryKey: LETTERHEADS_QUERY_KEY });
        } catch (error) {
          // Saving is a convenience — it must never block the export the user
          // actually asked for.
          const { toast } = await import('sonner');
          toast.error(error instanceof Error ? error.message : 'Briefkopf nicht gespeichert');
        }
      }
      await runPdfExport(
        {
          layout,
          ...(letterheadId ? { letterheadId } : {}),
          ...(!letterheadId && choice.inline ? { letterhead: choice.inline } : {}),
          ...(letter ? { letter } : {}),
        },
        selectBlocks
      );
    },
    [runPdfExport, queryClient]
  );

  const handlePdfExportSubmit = useCallback(
    (result: PdfExportSubmit) => {
      setShowPdfDialog(false);
      void runWithChoice(result.letterhead, result.layout, result.letter, (blocks) =>
        result.stripDetected
          ? stripDetectedBlocks(blocks, detectRecipient(blockLines(blocks).join('\n')))
          : blocks
      );
    },
    [runWithChoice]
  );

  // Fetched when the export submenu opens: a drive connected in the settings
  // since the page loaded shows up without a reload.
  const connectedProviders = useConnectedProvidersQuery(showExportSubmenu);
  const cloudTargets = (connectedProviders.data ?? []).filter(
    (p): p is CloudExportProvider => cloudExportProviderSchema.safeParse(p).success
  );
  const sendTargets = (connectedProviders.data ?? []).filter(
    (p): p is ConnectorTargetProvider => connectorTargetProviderSchema.safeParse(p).success
  );
  const [sendProvider, setSendProvider] = useState<ConnectorTargetProvider | null>(null);
  const authedFetch = useCallback(
    (url: string, init?: RequestInit) => platformFetch(url, { ...init, credentials: 'include' }),
    []
  );

  /** The same Word file as „Als Word (.docx)“, saved into a connected drive. */
  const handleExportToCloud = useCallback(
    async (provider: CloudExportProvider) => {
      if (!docData || !editor) return;
      if (exportBlockedBySuggestions()) return;
      setShowActionsMenu(false);
      const { toast } = await import('sonner');
      const pending = toast.loading('Wird gespeichert …');
      try {
        const { createDocxExporter } = await import('./documentExporters');
        const blob = await createDocxExporter().toBlob(editor.document);
        const result = await uploadToCloud(
          authedFetch,
          provider,
          blob,
          `${docData.title || 'Dokument'}.docx`
        );
        toast.dismiss(pending);
        notifyCloudExportResult(provider, { ok: true, result });
      } catch (error) {
        toast.dismiss(pending);
        notifyCloudExportResult(provider, { ok: false, error });
      }
    },
    [docData, editor, exportBlockedBySuggestions, authedFetch]
  );

  /** Teams takes the Word file, Slack the document as markdown. */
  const handleSendToConnector = useCallback(
    async (provider: ConnectorTargetProvider, target: { id: string; name: string }) => {
      if (!docData || !editor) return;
      if (exportBlockedBySuggestions()) return;
      const { toast } = await import('sonner');
      const pending = toast.loading('Wird gesendet …');
      try {
        const title = docData.title || 'Dokument';
        let input: Parameters<typeof sendToConnector>[2];
        if (provider === 'microsoft-teams') {
          const { createDocxExporter } = await import('./documentExporters');
          const blob = await createDocxExporter().toBlob(editor.document);
          input = { targetId: target.id, title, docx: { blob, filename: `${title}.docx` } };
        } else {
          const text = editor.blocksToMarkdownLossy(editor.document);
          input = { targetId: target.id, title, text };
        }
        const result = await sendToConnector(authedFetch, provider, input);
        toast.dismiss(pending);
        notifyConnectorSendResult(provider, { ok: true, result });
      } catch (error) {
        toast.dismiss(pending);
        notifyConnectorSendResult(provider, { ok: false, error });
      }
    },
    [docData, editor, exportBlockedBySuggestions, authedFetch]
  );

  const togglePanel = useCallback((panel: SidebarPanel) => {
    setActiveSidebar((prev) => (prev === panel ? null : panel));
  }, []);

  useVersionHistoryShortcut(
    activeSidebar !== null,
    activeSidebar ?? 'chat',
    // Opening the history forks the doc; during an AI review that fork is
    // taken, and closing the history would discard the review.
    (open) => setActiveSidebar(open && !hasPendingAIChanges ? 'versions' : null),
    (tab) => setActiveSidebar(tab)
  );

  useEffect(() => {
    setCommentsPortalTarget(activeSidebar === 'comments' ? commentsPortalRef.current : null);
    setVersionsPortalTarget(activeSidebar === 'versions' ? versionsPortalRef.current : null);
  }, [activeSidebar]);

  // The app's native bar: the same actions as the bar below and its menu.
  const nativeBar = useNativeEditorBar({
    title: docData?.title ?? null,
    canEdit: isEditable,
    onRename: (title) => void handleTitleChange(title),
    history: { canUndo, canRedo, undo, redo },
    onShare: !isGuest && canEdit ? () => setShowShareModal(true) : undefined,
    onInsertText: editor ? (text) => editor.insertInlineContent(text) : undefined,
    actions: [
      { id: 'chat', label: 'Chat', run: () => togglePanel('chat') },
      ...(!isGuest && commentCount > 0
        ? [{ id: 'comments', label: 'Kommentare', run: () => togglePanel('comments') }]
        : []),
      ...(isGuest || hasPendingAIChanges
        ? []
        : [{ id: 'versions', label: 'Versionshistorie', run: () => togglePanel('versions') }]),
      ...(!isGuest && canEdit && !hasPendingAIChanges
        ? [
            {
              id: 'track-changes',
              label: 'Änderungen nachverfolgen',
              checked: suggestionModeEnabled,
              run: toggleSuggestions,
            },
          ]
        : []),
      ...(!isGuest && canEdit && suggestionModeEnabled
        ? [{ id: 'review', label: 'Änderungen prüfen', run: () => togglePanel('suggestions') }]
        : []),
      { id: 'export-docx', label: 'Als Word herunterladen', run: () => void handleExport() },
      ...(isExportingPdf
        ? []
        : [
            { id: 'export-pdf', label: 'Als PDF herunterladen', run: handleExportPDF },
            {
              id: 'export-letter',
              label: 'Als PDF mit Briefkopf oder Brief …',
              run: () => setShowPdfDialog(true),
            },
          ]),
      { id: 'export-odt', label: 'Als ODT herunterladen', run: () => void handleExportODT() },
      {
        id: 'export-md',
        label: 'Als Markdown herunterladen',
        run: () => void handleExportText('md'),
      },
      {
        id: 'export-txt',
        label: 'Als Text herunterladen',
        run: () => void handleExportText('txt'),
      },
    ],
  });

  const closeVersions = useCallback(() => setActiveSidebar(null), []);

  const initialContent = useMemo(() => docData?.content || '', [docData?.content]);

  const connectionStatus = useDelayedConnectionStatus(isConnected, isLocalLoaded);
  const showDisconnected = connectionStatus !== undefined;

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
        <div className="flex-1 max-w-[720px] mx-auto w-full px-md py-lg">
          <Skeleton className="h-8 w-3/4 mb-md" />
          <Skeleton className="h-4 w-full mb-sm" />
          <Skeleton className="h-4 w-5/6 mb-sm" />
          <Skeleton className="h-4 w-4/6 mb-md" />
          <Skeleton className="h-4 w-full mb-sm" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      </div>
    );
  }

  if (docData?.share_mode === 'authenticated' && isGuest) {
    return (
      <div className="flex items-center justify-center h-full flex-col gap-4 text-grey-500">
        <span className="text-foreground-heading font-medium">{docData.title || 'Dokument'}</span>
        <span>Dieses Dokument erfordert eine Anmeldung.</span>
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
        <span>Dokument nicht gefunden oder nicht öffentlich</span>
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
    console.error('[Docs] Guest auth failed, showing error state:', authError);
    return (
      <div className="flex items-center justify-center h-full flex-col gap-4 text-grey-500">
        <span>{getAuthErrorMessage(authError) || 'Verbindung zum Dokument fehlgeschlagen.'}</span>
        <a
          href={`/login?redirectTo=${encodeURIComponent(`/office/${id}`)}`}
          className="text-secondary-600 dark:text-secondary-400 underline"
        >
          Anmelden
        </a>
      </div>
    );
  }

  const localUser = getLocalUser();

  const hasLegacyMessages = messages.length > 0;
  const effectivePanel: SidebarPanel | null =
    activeSidebar === 'legacy-chat' && !hasLegacyMessages
      ? 'chat'
      : activeSidebar === 'comments' && commentCount === 0
        ? null
        : activeSidebar;

  return (
    <div
      className={`h-full flex flex-col relative${pinToVisualViewport ? ' bn-scroll-container' : ''}`}
    >
      {isInlineEmbed ? (
        <EditorFAB
          showDisconnected={showDisconnected}
          sidebarOpen={activeSidebar !== null}
          onToggleSidebar={() => setActiveSidebar((prev) => (prev ? null : 'chat'))}
        />
      ) : nativeBar ? null : (
        <EditorTopBar
          dataTour="docs-topbar"
          title={docData.title}
          connectionStatus={connectionStatus}
          onBack={isGuest ? undefined : handleBack}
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
              {!isGuest && !canEdit && docData && (
                <div className="flex items-center py-1 px-2.5 text-[0.75rem] rounded-full bg-grey-100/60 dark:bg-grey-800/40 text-grey-600 dark:text-grey-400 border border-grey-200/50 dark:border-grey-700/50">
                  Lesezugriff
                </div>
              )}
              {/* Presence is informational — on a phone the width is better
                  spent on the actions themselves. */}
              <span className="max-sm:hidden">
                <CollaboratorAvatars collaborators={collaborators} />
              </span>

              {/* Undo/redo move into the actions menu below sm; keeping five
                  icon buttons plus the title overflowed a 390px bar. */}
              {isEditable && (
                <span className="flex items-center gap-1 max-sm:hidden">
                  <button
                    className="glass-btn"
                    onClick={undo}
                    disabled={!canUndo}
                    aria-label="Rückgängig"
                    title="Rückgängig (Strg+Z)"
                  >
                    <FiCornerUpLeft />
                  </button>
                  <button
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

              <button
                className={`glass-btn ${effectivePanel === 'chat' || effectivePanel === 'legacy-chat' ? 'active' : ''}`}
                onClick={() => togglePanel('chat')}
                aria-label="Chat"
                title="Chat"
                data-tour="docs-chat-toggle"
              >
                <FiMessageSquare />
              </button>

              {!isGuest && commentCount > 0 && (
                <button
                  className={`glass-btn ${effectivePanel === 'comments' ? 'active' : ''}`}
                  onClick={() => togglePanel('comments')}
                  aria-label="Kommentare"
                  title="Kommentare"
                >
                  <FiMessageCircle />
                </button>
              )}

              <button
                ref={actionsButtonRef}
                className="glass-btn"
                onClick={() => {
                  if (showActionsMenu) {
                    setShowActionsMenu(false);
                    return;
                  }
                  const rect = actionsButtonRef.current?.getBoundingClientRect();
                  if (rect) {
                    setActionsMenuRect({
                      top: rect.bottom + 8,
                      right: window.innerWidth - rect.right,
                    });
                  }
                  setShowActionsMenu(true);
                }}
                aria-label="Mehr Aktionen"
                title="Mehr"
              >
                <FiMoreVertical />
              </button>
              {showActionsMenu &&
                actionsMenuRect &&
                createPortal(
                  <div
                    ref={actionsMenuRef}
                    // max-h/overflow so a long menu stays reachable on a short
                    // phone viewport instead of running off the bottom.
                    className="fixed min-w-[200px] max-h-[70dvh] overflow-y-auto p-1.5 bg-white/90 dark:bg-grey-900/90 backdrop-blur-xl border border-white/30 dark:border-white/10 rounded-xl shadow-[0_4px_24px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)] z-[1000]"
                    style={{ top: actionsMenuRect.top, right: actionsMenuRect.right }}
                  >
                    {/* Mirrors the top-bar buttons that are hidden below sm. */}
                    {isEditable && (
                      <div className="sm:hidden">
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                          disabled={!canUndo}
                          onClick={() => {
                            setShowActionsMenu(false);
                            undo();
                          }}
                        >
                          <FiCornerUpLeft />
                          Rückgängig
                        </button>
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                          disabled={!canRedo}
                          onClick={() => {
                            setShowActionsMenu(false);
                            redo();
                          }}
                        >
                          <FiCornerUpRight />
                          Wiederholen
                        </button>
                        <div className="my-1 h-px bg-black/5 dark:bg-white/10" />
                      </div>
                    )}
                    {!isGuest && (
                      <>
                        {canEdit && (
                          <button
                            className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                            onClick={() => {
                              setShowActionsMenu(false);
                              setShowShareModal(true);
                            }}
                          >
                            <FiShare2 />
                            Teilen
                          </button>
                        )}
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                          disabled={hasPendingAIChanges}
                          title={
                            hasPendingAIChanges
                              ? 'Während einer KI-Überprüfung nicht verfügbar'
                              : undefined
                          }
                          onClick={() => {
                            setShowActionsMenu(false);
                            togglePanel('versions');
                          }}
                        >
                          <FiClock />
                          Versionshistorie
                        </button>
                        {canEdit && (
                          <button
                            className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                            disabled={hasPendingAIChanges}
                            title={
                              hasPendingAIChanges
                                ? 'Während einer KI-Überprüfung nicht verfügbar'
                                : undefined
                            }
                            onClick={() => {
                              setShowActionsMenu(false);
                              toggleSuggestions();
                            }}
                          >
                            <FiEdit3 />
                            <span className="flex-1">Änderungen nachverfolgen (Experimentell)</span>
                            {suggestionModeEnabled && (
                              <FiCheck className="!h-4 !w-4 text-primary-600 dark:text-primary-400" />
                            )}
                          </button>
                        )}
                        {canEdit && suggestionModeEnabled && (
                          <button
                            className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                            onClick={() => {
                              setShowActionsMenu(false);
                              togglePanel('suggestions');
                            }}
                          >
                            <FiList />
                            Änderungen prüfen
                          </button>
                        )}
                        <div className="my-1 h-px bg-black/5 dark:bg-white/10" />
                      </>
                    )}
                    <button
                      className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                      onClick={() => {
                        // Cycle Hell → Dunkel → System; keep the menu open to click through.
                        cycleTheme();
                      }}
                    >
                      {themePreference === 'light' ? (
                        <PiSun />
                      ) : themePreference === 'dark' ? (
                        <PiMoon />
                      ) : (
                        <PiDesktop />
                      )}
                      {themePreference === 'light'
                        ? 'Heller Modus'
                        : themePreference === 'dark'
                          ? 'Dunkler Modus'
                          : 'System'}
                    </button>
                    <button
                      className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                      onClick={() => setShowExportSubmenu((v) => !v)}
                      aria-expanded={showExportSubmenu}
                    >
                      <FiDownload />
                      <span className="flex-1">Exportieren</span>
                      <FiChevronDown
                        className={`!h-3.5 !w-3.5 transition-transform ${showExportSubmenu ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {showExportSubmenu && (
                      <div className="flex flex-col pl-4">
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                          onClick={handleExport}
                        >
                          Als Word (.docx)
                        </button>
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500 disabled:opacity-50"
                          onClick={handleExportPDF}
                          disabled={isExportingPdf}
                        >
                          Als PDF (.pdf)
                        </button>
                        {/* One entry for both: the dialog decides between
                            document and DIN letter from the recipient. Two
                            entries let the shorter route quietly win. */}
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500 disabled:opacity-50 aria-disabled:opacity-50"
                          onClick={() => {
                            setShowActionsMenu(false);
                            setShowPdfDialog(true);
                          }}
                          disabled={isExportingPdf}
                        >
                          Als PDF mit Briefkopf oder Brief …
                        </button>
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                          onClick={handleExportODT}
                        >
                          Als ODT (.odt)
                        </button>
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                          onClick={() => void handleExportText('md')}
                        >
                          Als Markdown (.md)
                        </button>
                        <button
                          className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                          onClick={() => void handleExportText('txt')}
                        >
                          Als Text (.txt)
                        </button>
                        {canSeeSites && !isGuest && (
                          <button
                            className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                            onClick={() => void handleExportToBlog()}
                          >
                            Als Blogbeitrag auf Website …
                          </button>
                        )}
                        {cloudTargets.map((provider) => (
                          <button
                            key={provider}
                            className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                            onClick={() => void handleExportToCloud(provider)}
                          >
                            {CLOUD_EXPORT_LABELS[provider]}
                          </button>
                        ))}
                        {sendTargets.map((provider) => (
                          <button
                            key={provider}
                            className="flex items-center gap-2.5 w-full py-2 max-sm:min-h-11 px-3 text-[0.8125rem] text-foreground bg-transparent border-none rounded-lg cursor-pointer text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:text-grey-500"
                            onClick={() => {
                              setShowActionsMenu(false);
                              setSendProvider(provider);
                            }}
                          >
                            {CONNECTOR_SEND_LABELS[provider]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>,
                  document.body
                )}
            </>
          }
        />
      )}

      {sendProvider && (
        <ConnectorTargetDialog
          provider={sendProvider}
          open
          fetchFn={authedFetch}
          onOpenChange={(next) => {
            if (!next) setSendProvider(null);
          }}
          onPick={(target) => void handleSendToConnector(sendProvider, target)}
        />
      )}

      <div className="flex-1 flex flex-row overflow-hidden max-md:flex-col">
        <div
          data-tour="docs-surface"
          className={`flex-1 min-w-0 overflow-y-auto scrollbar-thin py-4 px-6 max-sm:px-0 max-sm:pt-0 ${
            isDesktopApp()
              ? // Desktop app only: match the editor backdrop to the top bar so
                // there's no white-bar-over-gray seam. The `docs-editor-desktop`
                // class (App.css) adds a subtle border so the page still reads as
                // a page on the matching backdrop. Web keeps its gray backdrop.
                'docs-editor-desktop bg-background'
              : 'bg-grey-100 dark:bg-grey-900 max-sm:bg-background dark:max-sm:bg-background'
          }`}
        >
          {editorReady ? (
            <MemoizedBlockNoteEditor
              documentId={id!}
              initialContent={initialContent}
              documentSubtype={docData.document_subtype}
              ydoc={ydoc}
              provider={provider}
              isSynced={isSynced}
              editable={isEditable}
              commentsPortalTarget={commentsPortalTarget}
              versionsPortalTarget={versionsPortalTarget}
              onCloseVersions={closeVersions}
              onEditorReady={handleEditorReady}
              localUser={suggestionAuthor}
              // The app's WebView grants no microphone, so getUserMedia fails there.
              showDictationButton={!hasNativeHost()}
            />
          ) : syncGate === 'unavailable' ? (
            <CollabUnavailable provider={provider} />
          ) : (
            <div className="flex items-center justify-center h-[200px] text-grey-500 text-sm">
              Verbinde mit Server...
            </div>
          )}
          <div className="sticky bottom-4 z-[150] flex justify-center pointer-events-none [&>*]:pointer-events-auto">
            <DocAiReviewBar documentId={id!} editor={editor} />
          </div>
        </div>

        {effectivePanel && <SidebarCornerReservation />}

        {hasOpenedChat && id && (
          // Mount the chat infra (runtime, Hocuspocus, thread query) outside
          // the conditional so closing/reopening the panel preserves messages
          // and in-flight streams. The aside is hidden via CSS when the chat
          // panel isn't the active sidebar.
          <EditorChatPanel
            open={effectivePanel === 'chat'}
            onClose={() => setActiveSidebar(null)}
            closeLabel="KI-Chat schließen"
            placement="inline"
            dataTour="docs-chat"
          >
            <Suspense fallback={null}>
              <DocsChatPanel
                documentId={id}
                userId={user ? String(user.id) : null}
                userName={user?.display_name ?? null}
                documentTitle={docData?.title ?? null}
                isOpen={effectivePanel === 'chat'}
              />
            </Suspense>
          </EditorChatPanel>
        )}

        {effectivePanel && effectivePanel !== 'chat' && (
          <aside className="w-80 min-w-80 max-w-80 flex flex-col border-l border-grey-200 dark:border-grey-700 bg-background dark:bg-grey-900 overflow-hidden max-md:fixed max-md:inset-0 max-md:w-full max-md:min-w-full max-md:max-w-full max-md:border-l-0 max-md:z-[200]">
            {/* BlockNote's history sidebar brings its own header (title, close, filter). */}
            {effectivePanel !== 'versions' && (
              <div className="py-2 px-3 border-b border-grey-200 dark:border-grey-700 shrink-0 flex items-center gap-2">
                <span className="text-sm font-medium text-foreground flex-1">
                  {SIDEBAR_TITLES[effectivePanel]}
                </span>
                {effectivePanel === 'legacy-chat' && (
                  <button
                    onClick={() => setActiveSidebar('chat')}
                    className="text-xs text-grey-500 hover:text-foreground underline"
                  >
                    KI-Chat
                  </button>
                )}
                <button
                  onClick={() => setActiveSidebar(null)}
                  className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg text-grey-500 hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-700"
                  aria-label="Seitenleiste schließen"
                >
                  <FiX size={18} />
                </button>
              </div>
            )}

            {effectivePanel === 'legacy-chat' && hasLegacyMessages && (
              <div className="flex flex-1 flex-col overflow-hidden">
                <div className="bg-amber-50 dark:bg-amber-950/40 border-l-4 border-amber-400 px-3 py-2 text-sm text-amber-900 dark:text-amber-200 shrink-0">
                  Dieser Chat wurde durch den KI-Assistenten ersetzt. Verlauf bleibt einsehbar; neue
                  Nachrichten bitte im KI-Chat.
                </div>
                <Suspense fallback={null}>
                  <ChatSidebar
                    messages={messages}
                    currentUserId={localUser?.id ?? null}
                    onSend={sendMessage}
                    isConnected={isConnected}
                    hideHeader
                    typingUsers={typingUsers}
                    onTypingChange={setTyping}
                    embedded
                  />
                </Suspense>
              </div>
            )}

            {effectivePanel === 'comments' && (
              <div className="flex-1 overflow-y-auto">
                <div className="p-2" ref={commentsPortalRef} />
              </div>
            )}

            {effectivePanel === 'versions' && (
              <div className="flex-1 overflow-y-auto" ref={versionsPortalRef} />
            )}

            {effectivePanel === 'suggestions' && editor && (
              <SuggestionsSidebar editor={editor} ydoc={ydoc} canEdit={isEditable} />
            )}
          </aside>
        )}
      </div>

      {showShareModal && !isGuest && (
        <Suspense fallback={null}>
          <ShareModal
            documentId={id!}
            documentTitle={docData?.title}
            onClose={() => setShowShareModal(false)}
          />
        </Suspense>
      )}

      {showPdfDialog && editor && (
        <PdfExportDialog
          documentTitle={docData?.title || 'Dokument'}
          // Plain text is enough for the prefill proposal — the detection works
          // line-wise, and the export itself uses the full HTML.
          documentText={blockLines(editor.document).join('\n')}
          letterheads={letterheads}
          onCancel={() => setShowPdfDialog(false)}
          onSubmit={handlePdfExportSubmit}
        />
      )}

      {blogDraft && <PublishToBlogDialog draft={blogDraft} onClose={() => setBlogDraft(null)} />}
    </div>
  );
}

export default function DocsEditorPage() {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <ErrorBoundary>
        <EditorContent />
      </ErrorBoundary>
    </DocsProvider>
  );
}
