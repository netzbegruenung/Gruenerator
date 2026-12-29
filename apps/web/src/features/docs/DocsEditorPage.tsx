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
  useCollaborators,
  useDelayedConnectionStatus,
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
  useUpdateDocument,
  useDuplicateDocument,
  lazyWithRetry,
  highlightPassages,
  ErrorBoundary,
} from '@gruenerator/docs';
import {
  FloatingEditorHeader,
  FloatingPill,
  PillButton,
  PillMenuContent,
  PillMenuItem,
  PillMenuSeparator,
  PillTitle,
} from '@gruenerator/shared/components/EditorChrome';
import { useIsTouchDevice, useMediaQuery } from '@gruenerator/shared/hooks';
import { uploadMedia } from '@gruenerator/shared/media-library';
import { ImagePicker, type ImageSource } from '@gruenerator/shared/media-library/ui';
import { hasNativeHost } from '@gruenerator/shared/platform';
import { markdownToPlainText } from '@gruenerator/shared/utils';
import {
  blogPanelRef,
  useArticleTextRefresh,
  usePostOfDocument,
} from '@gruenerator/sites/blog/usePostOfDocument';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  Fab,
  useIsMobile,
  useScreenCornerReservation,
  useAnnouncement,
} from '@gruenerator/ui';
import { useVoxtralDictation } from '@gruenerator/voice';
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
import {
  FiArrowLeft,
  FiCheckSquare,
  FiChevronLeft,
  FiClock,
  FiDownload,
  FiGlobe,
  FiEdit3,
  FiMic,
  FiSquare,
  FiMessageSquare,
  FiShare2,
  FiSidebar,
  FiX,
} from 'react-icons/fi';
import { useBeforeUnload, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { CollaboratorAvatars } from '../../components/editor/CollaboratorAvatars';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { useCanSeeSites } from '../../config/sitesGate';
import { useAuth } from '../../hooks/useAuth';
import { useCollaborationConfig } from '../../hooks/useCollaborationConfig';
import { useHideOnScroll } from '../../hooks/useHideOnScroll';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { useNativeDictation } from '../../hooks/useNativeDictation';
import { useNativeEditorBar } from '../../hooks/useNativeEditorBar';
import { useExportStore, type PdfExportOptions } from '../../stores/core/exportStore';
import { downloadBlob } from '../../utils/downloadFile';
import { isEmbedded } from '../../utils/platform';
import { platformFetch } from '../../utils/platformFetch';
import { useArtifactPanelExportCommand } from '../chat/useArtifactPanelExportCommand';
import { letterheadApi, LETTERHEADS_QUERY_KEY } from '../settings/letterheadApi';
import { useTourAutostart } from '../tours/useTourAutostart';

import { isDocumentOwner, useArticleFlush, useOpenBlogPanel } from './blogArticle';
import { DocAiReviewBar } from './DocAiReviewBar';
import { documentQueryOptions } from './docQuery';
import { webAppDocsAdapter } from './docsAdapter';
import { DocLinesSkeleton, DocsEditorSkeleton } from './DocsEditorSkeleton';
import { GuestBadge, GUEST_ANIMALS } from './GuestBadge';
import { getOrCreateGuestIdentity } from './guestIdentity';
import { blockLines, detectRecipient, stripDetectedBlocks } from './letterDetection';
import { PdfExportDialog, type PdfExportSubmit } from './PdfExportDialog';
import { useDocSession } from './useDocSession';

import type { LetterheadChoice } from './LetterheadChooser';
import type { Block, BlockNoteEditor } from '@blocknote/core';

const MemoizedBlockNoteEditor = memo(BlockNoteEditorComponent);

const DOC_IMAGE_SOURCES: ImageSource[] = ['mediathek'];
/** A blog article is public anyway, so it may also take stock photos. */
const ARTICLE_IMAGE_SOURCES: ImageSource[] = ['mediathek', 'unsplash'];

async function uploadDocImage(file: File): Promise<{ url: string }> {
  const res = await uploadMedia(file, { title: file.name, uploadSource: 'upload' });
  if (!res.success || !res.data) throw new Error(res.error ?? 'Upload failed');
  // The preview address is readable without a session, as readers of a shared doc need.
  return { url: `/api/share/${res.data.shareToken}/preview` };
}

const ShareModal = lazyWithRetry(() =>
  import('@gruenerator/docs').then((m) => ({ default: m.ShareModal }))
);
// Its own entry point, so a document without an article loads nothing of Websites.
const BlogPanel = lazyWithRetry(() =>
  import('@gruenerator/sites/blog/BlogPanel').then((m) => ({ default: m.BlogPanel }))
);
const ConnectBlogDialog = lazyWithRetry(() =>
  import('@gruenerator/sites/blog/ConnectBlogDialog').then((m) => ({
    default: m.ConnectBlogDialog,
  }))
);
const ChatSidebar = lazyWithRetry(() =>
  import('@gruenerator/docs').then((m) => ({ default: m.ChatSidebar }))
);
const DocsChatPanel = lazyWithRetry(() =>
  import('./DocsChatPanel').then((m) => ({ default: m.DocsChatPanel }))
);

type SidebarPanel = 'chat' | 'legacy-chat' | 'comments' | 'versions' | 'suggestions' | 'blog';

const SIDEBAR_TITLES: Record<SidebarPanel, string> = {
  chat: 'Chat',
  'legacy-chat': 'Älterer Chat',
  comments: 'Kommentare',
  versions: 'Versionen',
  suggestions: 'Änderungen',
  blog: 'Blog',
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

// The chat toggle sits in the bottom-left corner; floating neighbours (the
// feedback launcher) move out of its way.
/** Dictation as a pill button next to export; text goes in at the cursor. */
function DictationPill({ dictating, onToggle }: { dictating: boolean; onToggle: () => void }) {
  const label = dictating ? 'Diktat stoppen' : 'Diktat starten';
  return (
    <PillButton aria-label={label} aria-pressed={dictating} onClick={onToggle}>
      {dictating ? <FiSquare /> : <FiMic />}
    </PillButton>
  );
}

/** In the browser: Voxtral over the page's own microphone. */
function BrowserDictationPill({ editor }: { editor: BlockNoteEditor }) {
  const handleDelta = useCallback(
    (delta: string) => {
      if (delta) editor.insertInlineContent(delta);
    },
    [editor]
  );
  const { isDictating, toggle } = useVoxtralDictation({ onDelta: handleDelta });
  return <DictationPill dictating={isDictating} onToggle={toggle} />;
}

function ChatToggleCornerReservation() {
  useScreenCornerReservation({ corner: 'bottom-left', vertical: '4.5rem' });
  return null;
}

/**
 * Mobile: the tool pill sits in the bottom-right corner, and the open chat card
 * spans the full width above it — floating neighbours move up or step aside.
 */
function MobileToolsCornerReservation({ chatOpen }: { chatOpen: boolean }) {
  useScreenCornerReservation({ corner: 'bottom-right', vertical: '4.5rem', blocked: chatOpen });
  return null;
}

const CONNECTION_LABELS = {
  connected: 'Gespeichert',
  syncing: 'Speichert …',
  disconnected: 'Offline',
  'offline-cached': 'Lokal gespeichert',
} as const;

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
  const { user, isAuthResolved } = useAuth({ lazy: true });
  // Drives both the menu's availability hint and the chooser's options.
  const { data: letterheads = [] } = useQuery({
    queryKey: LETTERHEADS_QUERY_KEY,
    queryFn: letterheadApi.list,
    enabled: Boolean(user),
    staleTime: 5 * 60 * 1000,
  });
  const isGuest = Boolean(isAuthResolved) && !user;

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

  const { data: docData, isLoading: docIsLoading } = useQuery(documentQueryOptions(id));

  useDocumentTitle(docData?.title);

  // Write access comes from the server, from the rule the collab connection
  // enforces; a missing field reads as read-only (#4893).
  const canEdit = docData?.can_edit === true;

  const queryClient = useQueryClient();
  const { mutateAsync: updateDocument } = useUpdateDocument();

  const { trackRename, flush } = useArticleFlush();

  const rename = useCallback(
    async (newTitle: string) => {
      if (!id) return true;
      const activeKey = ['document', id];
      queryClient.setQueryData(activeKey, (old: Document | undefined) =>
        old ? { ...old, title: newTitle } : old
      );
      try {
        // useUpdateDocument also syncs the documents-list cache on success,
        // so the rename shows up on the list page immediately.
        await updateDocument({ id, updates: { title: newTitle } });
        // The title of a blog article is the document's.
        void queryClient.invalidateQueries({ queryKey: ['sites', 'blog'] });
        return true;
      } catch {
        // Refetch the canonical state instead of writing back the closure's
        // possibly outdated docData snapshot.
        await queryClient.invalidateQueries({ queryKey: activeKey });
        return false;
      }
    },
    [id, queryClient, updateDocument]
  );

  const handleTitleChange = useCallback(
    (newTitle: string) => {
      trackRename(rename(newTitle));
    },
    [rename, trackRename]
  );

  const navigate = useNavigate();
  const { mutateAsync: duplicateDocument } = useDuplicateDocument();
  const handleDuplicate = useCallback(async (): Promise<string | null> => {
    if (!id) return null;
    const { toast } = await import('sonner');
    try {
      const copy = await duplicateDocument(id);
      toast.success('Kopie angelegt');
      void navigate(`/office/${copy.id}`);
      return copy.id;
    } catch {
      toast.error('Duplizieren fehlgeschlagen');
      return null;
    }
  }, [id, duplicateDocument, navigate]);

  const [showShareModal, setShowShareModal] = useState(false);
  // Also gates the connected-providers query: only fetched once export opens.
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  // The old export was local and instant; the server round-trip takes seconds,
  // so a second click has to be blocked rather than queueing another render.
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showPdfDialog, setShowPdfDialog] = useState(false);
  // The document „Als Blogartikel verwenden …“ is open for; after duplicating, the copy.
  const [connectFor, setConnectFor] = useState<string | null>(null);
  const canSeeSites = useCanSeeSites();
  const [activeSidebar, setActiveSidebar] = useState<SidebarPanel | null>(null);
  // Sticky: once the chat panel is opened, DocsChatPanel stays mounted to
  // preserve its runtime + Hocuspocus connection across close/reopen. Avoids
  // paying the chat infra cost for users who never open the panel.
  const [hasOpenedChat, setHasOpenedChat] = useState(false);
  useEffect(() => {
    // Sticky latch: flips once when chat first opens, then settles (guarded by
    // !hasOpenedChat). Keeps DocsChatPanel mounted across close/reopen.

    if (activeSidebar === 'chat' && !hasOpenedChat) setHasOpenedChat(true);
  }, [activeSidebar, hasOpenedChat]);
  const [editor, setEditor] = useState<BlockNoteEditor | null>(null);
  const blogToggleRef = useRef<HTMLButtonElement>(null);

  const chatToggleRef = useRef<HTMLButtonElement>(null);
  const commentsPortalRef = useRef<HTMLDivElement>(null);
  const [commentsPortalTarget, setCommentsPortalTarget] = useState<HTMLElement | null>(null);
  const versionsPortalRef = useRef<HTMLDivElement>(null);
  const [versionsPortalTarget, setVersionsPortalTarget] = useState<HTMLElement | null>(null);

  const collabConfig = useCollaborationConfig();
  const session = useDocSession({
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
  const { ydoc, provider, isConnected, isSynced, isLocalLoaded, authError, syncGate } = session;
  const collaborators = useCollaborators(provider);

  // Whether this document is a blog article on a Website; then it gets the „Blog“ panel.
  const { data: articleOfDocument } = usePostOfDocument(user && id ? id : null);
  const ownsDocument = isDocumentOwner(docData, user ? String(user.id) : null);
  const blogRef = blogPanelRef(articleOfDocument, { canSeeSites, ownsDocument });
  const canConnectBlog = canSeeSites && !isGuest && !blogRef;
  // The way back to the Website, for who has a role there.
  const blogSite = blogRef && 'role' in blogRef && !blogRef.deleteOnly ? blogRef.subdomain : null;
  useArticleTextRefresh(provider);
  const flushDocument = useCallback(
    () => flush(provider, isConnected),
    [flush, provider, isConnected]
  );
  const openBlogPanel = useCallback(() => setActiveSidebar('blog'), []);
  useOpenBlogPanel(id, searchParams.get('bereich'), !!blogRef, openBlogPanel);

  // Gate the editor mount until the initial Yjs sync completes (or times out).
  // Binding the y-prosemirror view to a not-yet-synced doc crashes with
  // "nodeSize undefined" when the first server state restructures the doc.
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
  // On a phone the floating pills cover a good part of the text: out of the way while reading.
  const { hidden: chromeHidden, onScroll: onSurfaceScroll } = useHideOnScroll(
    isMobile && activeSidebar === null
  );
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
      const { createDocxExporter, docsBlocks } = await import('./documentExporters');
      const exporter = createDocxExporter();
      const blob = await exporter.toBlob(docsBlocks(editor));
      await downloadBlob(blob, `${docData.title || 'Dokument'}.docx`);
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
      const { createOdtExporter, docsBlocks } = await import('./documentExporters');
      const exporter = createOdtExporter();
      const blob = await exporter.toODTDocument(docsBlocks(editor));
      await downloadBlob(blob, `${docData.title || 'Dokument'}.odt`);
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
      } catch (error) {
        console.error(`${format} export failed:`, error);
        void import('sonner').then(({ toast }) => toast.error('Export fehlgeschlagen'));
      }
    },
    [docData, editor, exportBlockedBySuggestions]
  );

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
  const connectedProviders = useConnectedProvidersQuery(exportMenuOpen);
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
      const { toast } = await import('sonner');
      const pending = toast.loading('Wird gespeichert …');
      try {
        const { createDocxExporter, docsBlocks } = await import('./documentExporters');
        const blob = await createDocxExporter().toBlob(docsBlocks(editor));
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
          const { createDocxExporter, docsBlocks } = await import('./documentExporters');
          const blob = await createDocxExporter().toBlob(docsBlocks(editor));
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

  // Closing the floating chat hands focus back to its toggle.
  const closeChat = useCallback(() => {
    setActiveSidebar(null);
    chatToggleRef.current?.focus();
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

  const nativeDictation = useNativeDictation(
    isEditable && editor ? (text) => editor.insertInlineContent(text) : null
  );
  // Whether this page shows its own header; the error screens below have none.
  const pageHeader = (() => {
    if (docIsLoading || !isAuthResolved) return 'loading';
    if (!docData || isGuest) return !!docData && !authError;
    // Until the text itself stands there; without a connection its notice counts as that.
    return !authError && syncGate !== 'unavailable' && !editor ? 'loading' : true;
  })();
  // The app's native bar: the same actions as the bar below and its menu.
  const nativeBar = useNativeEditorBar({
    ownChrome: pageHeader,
    title: docData?.title ?? null,
    canEdit: isEditable,
    onRename: (title) => void handleTitleChange(title),
    history: { canUndo, canRedo, undo, redo },
    onShare: !isGuest && canEdit ? () => setShowShareModal(true) : undefined,
    onInsertText: editor ? (text) => editor.insertInlineContent(text) : undefined,
    // The chat has its own floating pill, in the app too.
    actions: [
      ...(!isGuest
        ? [{ id: 'duplicate', label: 'Duplizieren', run: () => void handleDuplicate() }]
        : []),
      ...(blogRef ? [{ id: 'blog', label: 'Blog', run: () => togglePanel('blog') }] : []),
      ...(canConnectBlog && id
        ? [
            {
              id: 'blog-connect',
              label: 'Als Blogartikel verwenden …',
              run: () => setConnectFor(id),
            },
          ]
        : []),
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

  /** „Zum Feld“ for what stands in the document itself. */
  const jumpFromBlogPanel = (target: 'title' | 'body') => {
    // On a phone the panel covers the document.
    if (isMobile) setActiveSidebar(null);
    requestAnimationFrame(() => {
      if (target === 'body') editor?.focus();
      else document.querySelector<HTMLElement>('button.ec-title--menu')?.focus();
    });
  };

  const closeVersions = useCallback(() => setActiveSidebar(null), []);

  const initialContent = useMemo(() => docData?.content || '', [docData?.content]);

  const connectionStatus = useDelayedConnectionStatus(isConnected, isLocalLoaded);
  useAnnouncement(connectionStatus ? CONNECTION_LABELS[connectionStatus] : '');
  const showDisconnected = connectionStatus !== undefined;

  if (docIsLoading || !isAuthResolved) {
    return (
      <DocsEditorSkeleton
        header={!isInlineEmbed && !nativeBar}
        onBack={isMobile || isEmbedded() ? handleBack : undefined}
      />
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

  // The app's native bar and the chat's preview iframe bring their own chrome.
  const showChrome = !isInlineEmbed && !nativeBar;

  const localUser = getLocalUser();

  const hasLegacyMessages = messages.length > 0;
  const effectivePanel: SidebarPanel | null =
    activeSidebar === 'legacy-chat' && !hasLegacyMessages
      ? 'chat'
      : (activeSidebar === 'comments' && commentCount === 0) ||
          (activeSidebar === 'blog' && !blogRef)
        ? null
        : activeSidebar;

  // Undo ⌄ (history and panels), export, track changes. Desktop: in the top
  // right pill; phone: in the pill at the bottom right.
  // Clock button whose menu holds undo, redo, version history and comments — a pill of its own.
  const historyTools = (
    <>
      {(isEditable || !isGuest) && (
        <DropdownMenu>
          {/* One clock button; the menu holds undo, redo and the version history. */}
          <DropdownMenuTrigger asChild>
            <PillButton aria-label="Versionshistorie">
              <FiClock />
            </PillButton>
          </DropdownMenuTrigger>
          <PillMenuContent side={isMobile ? 'top' : 'bottom'}>
            {isEditable && (
              <>
                <PillMenuItem disabled={!canUndo} onSelect={undo}>
                  Rückgängig
                </PillMenuItem>
                <PillMenuItem disabled={!canRedo} onSelect={redo}>
                  Wiederholen
                </PillMenuItem>
                {!isGuest && <PillMenuSeparator />}
              </>
            )}
            {!isGuest && (
              <PillMenuItem
                disabled={hasPendingAIChanges}
                title={
                  hasPendingAIChanges ? 'Während einer KI-Überprüfung nicht verfügbar' : undefined
                }
                onSelect={() => togglePanel('versions')}
              >
                Versionshistorie
              </PillMenuItem>
            )}
            {!isGuest && commentCount > 0 && (
              <PillMenuItem onSelect={() => togglePanel('comments')}>Kommentare</PillMenuItem>
            )}
          </PillMenuContent>
        </DropdownMenu>
      )}
    </>
  );

  // Dictation, track changes and their review, export.
  const documentTools = (
    <>
      {/* The app's WebView grants no microphone: there the app listens (`nativeDictation`). */}
      {isEditable && editor && nativeDictation && (
        <DictationPill dictating={nativeDictation.listening} onToggle={nativeDictation.toggle} />
      )}
      {isEditable && editor && !nativeDictation && !hasNativeHost() && (
        <BrowserDictationPill editor={editor} />
      )}
      {blogRef && (
        <PillButton
          ref={blogToggleRef}
          aria-label="Blog"
          aria-expanded={effectivePanel === 'blog'}
          onClick={() => togglePanel('blog')}
        >
          <FiGlobe />
        </PillButton>
      )}
      {!isGuest && canEdit && (
        <PillButton
          aria-label="Änderungen nachverfolgen (Experimentell)"
          aria-pressed={suggestionModeEnabled}
          disabled={hasPendingAIChanges}
          onClick={toggleSuggestions}
        >
          <FiEdit3 />
        </PillButton>
      )}
      {!isGuest && canEdit && suggestionModeEnabled && (
        <PillButton
          aria-label="Änderungen prüfen"
          aria-expanded={effectivePanel === 'suggestions'}
          onClick={() => togglePanel('suggestions')}
        >
          <FiCheckSquare />
        </PillButton>
      )}
      <DropdownMenu open={exportMenuOpen} onOpenChange={setExportMenuOpen}>
        <DropdownMenuTrigger asChild>
          <PillButton aria-label="Exportieren">
            <FiDownload />
          </PillButton>
        </DropdownMenuTrigger>
        <PillMenuContent side={isMobile ? 'top' : 'bottom'} className="w-[310px]">
          <PillMenuItem onSelect={() => void handleExport()}>Als Word (.docx)</PillMenuItem>
          <PillMenuItem disabled={isExportingPdf} onSelect={handleExportPDF}>
            Als PDF (.pdf)
          </PillMenuItem>
          {/* One entry for both: the dialog decides between document and DIN
              letter from the recipient. Two entries let the shorter route
              quietly win. */}
          <PillMenuItem disabled={isExportingPdf} onSelect={() => setShowPdfDialog(true)}>
            Als PDF mit Briefkopf oder Brief …
          </PillMenuItem>
          <PillMenuItem onSelect={() => void handleExportODT()}>Als ODT (.odt)</PillMenuItem>
          <PillMenuItem onSelect={() => void handleExportText('md')}>
            Als Markdown (.md)
          </PillMenuItem>
          <PillMenuItem onSelect={() => void handleExportText('txt')}>Als Text (.txt)</PillMenuItem>
          {(canConnectBlog || cloudTargets.length > 0 || sendTargets.length > 0) && (
            <PillMenuSeparator />
          )}
          {canConnectBlog && id && (
            <PillMenuItem onSelect={() => setConnectFor(id)}>
              Als Blogartikel verwenden …
            </PillMenuItem>
          )}
          {cloudTargets.map((provider) => (
            <PillMenuItem key={provider} onSelect={() => void handleExportToCloud(provider)}>
              {CLOUD_EXPORT_LABELS[provider]}
            </PillMenuItem>
          ))}
          {sendTargets.map((provider) => (
            <PillMenuItem key={provider} onSelect={() => setSendProvider(provider)}>
              {CONNECTOR_SEND_LABELS[provider]}
            </PillMenuItem>
          ))}
        </PillMenuContent>
      </DropdownMenu>
    </>
  );

  return (
    <div
      className={`h-full flex flex-col relative${pinToVisualViewport ? ' bn-scroll-container' : ''}`}
    >
      {isInlineEmbed && (
        <EditorFAB
          showDisconnected={showDisconnected}
          sidebarOpen={activeSidebar !== null}
          onToggleSidebar={() => setActiveSidebar((prev) => (prev ? null : 'chat'))}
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
        <div className="relative flex-1 min-w-0 min-h-0 flex flex-col">
          {showChrome && (
            <FloatingEditorHeader
              dataTour="docs-topbar"
              hidden={chromeHidden}
              start={
                <>
                  <FloatingPill className="min-w-0">
                    {(isMobile || isEmbedded()) && !isGuest && (
                      <PillButton aria-label="Zurück" onClick={handleBack}>
                        <FiArrowLeft />
                      </PillButton>
                    )}
                    {blogSite && (
                      <PillButton
                        variant="label"
                        aria-label="Zurück zum Blog"
                        onClick={() => void navigate(`/sites/${blogSite}/blog`)}
                      >
                        <FiChevronLeft aria-hidden="true" />
                        Blog
                      </PillButton>
                    )}
                    <PillTitle
                      title={docData.title}
                      editable={isEditable}
                      onTitleChange={handleTitleChange}
                      {...(!isGuest ? { onDuplicate: () => void handleDuplicate() } : {})}
                    />
                  </FloatingPill>
                  {connectionStatus && (
                    <span className="ec-status max-md:hidden">
                      {CONNECTION_LABELS[connectionStatus]}
                    </span>
                  )}
                </>
              }
              end={
                <>
                  {!isMobile && (isEditable || !isGuest) && (
                    <FloatingPill>{historyTools}</FloatingPill>
                  )}
                  {!isMobile && <FloatingPill>{documentTools}</FloatingPill>}
                  <FloatingPill className="ec-pill--people max-md:shrink-0">
                    {isGuest && guestIdentity && (
                      <GuestBadge
                        guestName={guestIdentity.guestName}
                        guestColor={guestIdentity.guestColor}
                        guestIcon={GUEST_ANIMALS[guestIdentity.guestAnimalIndex].icon}
                        loginUrl={`/login?redirectTo=${encodeURIComponent(`/office/${id}`)}`}
                      />
                    )}
                    {!isGuest && !canEdit && (
                      <span className="px-2 text-sm text-grey-600 dark:text-grey-400">
                        Lesezugriff
                      </span>
                    )}
                    <CollaboratorAvatars collaborators={collaborators} />
                    {!isGuest &&
                      canEdit &&
                      (isMobile ? (
                        <PillButton aria-label="Teilen" onClick={() => setShowShareModal(true)}>
                          <FiShare2 />
                        </PillButton>
                      ) : (
                        <PillButton variant="primary" onClick={() => setShowShareModal(true)}>
                          Teilen
                        </PillButton>
                      ))}
                  </FloatingPill>
                </>
              }
            />
          )}

          <div
            data-tour="docs-surface"
            onScroll={onSurfaceScroll}
            className={`docs-page-flat flex-1 min-h-0 overflow-y-auto scrollbar-thin bg-background ${
              showChrome ? 'pt-[88px] pb-[180px]' : 'pt-4 pb-24'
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
                // Dictation sits in the header pill, next to export.
                showDictationButton={false}
                {...(isGuest
                  ? {}
                  : {
                      uploadImage: uploadDocImage,
                      imageSources: blogRef ? ARTICLE_IMAGE_SOURCES : DOC_IMAGE_SOURCES,
                    })}
              />
            ) : syncGate === 'unavailable' ? (
              <CollabUnavailable provider={provider} />
            ) : (
              <DocLinesSkeleton />
            )}
            <div className="sticky bottom-6 max-md:bottom-20 z-[150] flex justify-center px-6 pointer-events-none [&>*]:pointer-events-auto">
              <DocAiReviewBar documentId={id!} editor={editor} />
            </div>
          </div>

          {showChrome && isMobile && (
            <>
              <MobileToolsCornerReservation chatOpen={effectivePanel === 'chat'} />
              <div
                data-hidden={chromeHidden}
                className="ec-autohide absolute z-20 right-3 bottom-4 flex gap-2 max-[359px]:right-1 max-[359px]:gap-0.5"
              >
                {(isEditable || !isGuest) && (
                  <FloatingPill className="px-0.5">{historyTools}</FloatingPill>
                )}
                <FloatingPill className="px-0.5">{documentTools}</FloatingPill>
              </div>
            </>
          )}

          {/* Not part of the chrome: the app's native bar has no chat button. */}
          {!isInlineEmbed && (
            <>
              <ChatToggleCornerReservation />
              <PillButton
                ref={chatToggleRef}
                data-hidden={chromeHidden}
                className="ec-pill ec-fab ec-autohide absolute z-20 left-4 bottom-3 max-md:left-3 max-md:bottom-4"
                aria-label="Chat"
                aria-expanded={effectivePanel === 'chat' || effectivePanel === 'legacy-chat'}
                onClick={() => togglePanel('chat')}
                data-tour="docs-chat-toggle"
              >
                <FiMessageSquare />
                <span className="max-md:hidden">Chat</span>
              </PillButton>
            </>
          )}

          {hasOpenedChat && id && (
            // Mount the chat infra (runtime, Hocuspocus, thread query) outside
            // the conditional so closing/reopening the panel preserves messages
            // and in-flight streams. The card is hidden via CSS while closed.
            <EditorChatPanel
              open={effectivePanel === 'chat'}
              onClose={closeChat}
              closeLabel="Chat schließen"
              placement="floating"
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
        </div>

        {effectivePanel && effectivePanel !== 'chat' && <SidebarCornerReservation />}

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
                  onClick={() => {
                    setActiveSidebar(null);
                    if (effectivePanel === 'blog') blogToggleRef.current?.focus();
                  }}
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

            {effectivePanel === 'blog' && blogRef && id && (
              <div className="flex-1 overflow-y-auto">
                <Suspense fallback={<p className="m-0 p-md text-sm">Lädt …</p>}>
                  <BlogPanel
                    key={id}
                    documentId={id}
                    postRef={blogRef}
                    ownsDocument={ownsDocument}
                    flushDocument={flushDocument}
                    onJump={jumpFromBlogPanel}
                    canJumpToTitle={!nativeBar}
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

      {!isGuest && <ImagePicker />}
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

      {connectFor === id && id && user && (
        <Suspense fallback={null}>
          <ConnectBlogDialog
            key={id}
            documentId={id}
            ownsDocument={ownsDocument}
            userId={String(user.id)}
            onDuplicate={() => void handleDuplicate().then((copy) => copy && setConnectFor(copy))}
            onConnected={() => {
              setConnectFor(null);
              openBlogPanel();
            }}
            onClose={() => setConnectFor(null)}
          />
        </Suspense>
      )}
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
