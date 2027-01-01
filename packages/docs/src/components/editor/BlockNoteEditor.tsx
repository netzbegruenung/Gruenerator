import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  memo,
} from 'react';
import { createPortal } from 'react-dom';
import { type BlockNoteEditor as BlockNoteEditorCore } from '@blocknote/core';
import { CommentsExtension } from '@blocknote/core/comments';
import { de } from '@blocknote/core/locales';
import {
  useCreateBlockNote,
  FormattingToolbar,
  FormattingToolbarController,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  BlockTypeSelect,
  TableCellMergeButton,
  FileCaptionButton,
  FileReplaceButton,
  FilePanelController,
  type FilePanelProps,
  FileDeleteButton,
  FileDownloadButton,
  BasicTextStyleButton,
  TextAlignButton,
  ColorStyleButton,
  NestBlockButton,
  UnnestBlockButton,
  CreateLinkButton,
} from '@blocknote/react';
import { AddCommentButton, ThreadsSidebar } from '@blocknote/react/comments';
import { filterSuggestionItems } from '@blocknote/core/extensions';
import { ForkYDocExtension, withCollaboration, YjsVersioningExtension } from '@blocknote/core/yjs';
import { VersioningSidebar } from '@blocknote/react/versioning';
import { BlockNoteView } from '@blocknote/shadcn';
import {
  AIExtension,
  AIMenuController,
  AIToolbarButton,
  aiDocumentFormats,
  getAISlashMenuItems,
} from '@blocknote/xl-ai';
import { de as aiDe } from '@blocknote/xl-ai/locales';
import { DefaultChatTransport } from 'ai';
import '@blocknote/core/fonts/inter.css';
import '@blocknote/shadcn/style.css';
import '@blocknote/xl-ai/style.css';
import type * as Y from 'yjs';
import { type HocuspocusProvider } from '@hocuspocus/provider';
import type { EditorView } from 'prosemirror-view';

import { useEditorStore } from '../../stores/editorStore';
import { useBlockNoteComments } from '../../hooks/useBlockNoteComments';
import { useResolveUsers } from '../../hooks/useResolveUsers';
import { useMentionUsers } from '../../hooks/useMentionUsers';
import { useDocsAdapter } from '../../context/DocsContext';
import { useIsTouchDevice } from '@gruenerator/shared/hooks';
import { type ImageSource } from '@gruenerator/shared/media-library/ui/imagePickerStore';
import { useEditorPreferencesStore } from '../../stores/editorPreferencesStore';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { docsEditorSchema } from './schema';
import { EditorDictationButton } from './EditorDictationButton';
import { SuggestionPopover } from './SuggestionPopover';
import { isDocAIForked } from '../../lib/aiExtension';
import { createSnapshotVersionStorage } from '../../lib/snapshotVersionStorage';
import { disableGcOnAIFork } from '../../lib/forkedDocGc';
import { guardDocUndoAcrossAIFork } from '../../lib/undoAcrossAIFork';
import { carryUndoAcrossEditorRecreate } from '../../lib/undoAcrossRecreate';
import { type UndoableEditor } from '../../hooks/useDocUndoState';
import { SuggestChangesExtension } from '../../lib/suggestChangesExtension';
import { withStructuralUpdateFallback } from '../../lib/structuralUpdateFallback';
import { HoldTableFixesExtension } from '../../lib/holdTableFixes';
import { keepQuoteSourcesInMarkdown } from '../../lib/quoteSourceMarkdown';
import { isDocAIInvocationInFlight, noteDocAIResponse } from '../../lib/invokeDocumentAI';
import { useSuggestionMode } from '../../hooks/useSuggestionMode';
import { isSuggestionModeEnabled } from '../../lib/suggestionMode';
import { ArticleDetailButtons, NonImageRenameButton, withInfoBoxItem } from './articleDetails';
import {
  createUploadFile,
  cursorTarget,
  dropTarget,
  filesOnly,
  ImageFilePanel,
  type ImageTarget,
  showPrivacyHint,
  uploadAndInsert,
  type UploadImage,
} from './imageUpload';
import './BlockNoteEditor.css';

export interface BlockNoteEditorProps {
  documentId: string;
  initialContent?: string;
  documentSubtype?: string;
  editable?: boolean;
  showComments?: boolean;
  commentsPortalTarget?: HTMLElement | null;
  /** Where the version history sidebar renders; collaborative editors only. */
  versionsPortalTarget?: HTMLElement | null;
  onCloseVersions?: () => void;
  ydoc?: Y.Doc;
  provider?: HocuspocusProvider | null;
  isSynced?: boolean;
  onEditorReady?: (editor: BlockNoteEditorCore) => void;
  useStaticFormattingToolbar?: boolean;
  hideFormattingToolbar?: boolean;
  /**
   * The in-editor dictation button uses getUserMedia/AudioWorklet, which don't
   * work inside the mobile DOM-component WebView. Native hosts set this false
   * and drive dictation via the OS recognizer + an insert-text bridge instead.
   */
  showDictationButton?: boolean;
  /**
   * The local user's reliable identity (from auth / guest), used to attribute
   * track-changes suggestions. Preferred over Yjs awareness, which can be
   * unpopulated at the moment an edit is dispatched — the same reason the docs
   * assistant chat takes the display name from the auth user, not awareness.
   */
  localUser?: SuggestionAuthor | null;
  /** Stores a picture and returns its address. Without it (guests) nothing can be uploaded. */
  uploadImage?: UploadImage;
  /** Where „Bild auswählen“ looks; the host renders the `ImagePicker` dialog. */
  imageSources?: ImageSource[];
}

interface SuggestionAuthor {
  id: string;
  name: string;
  color?: string;
}

interface CollaborationUser {
  id: string;
  name: string;
  color: string;
}

/**
 * Same DOM as BlockNote's default cursor (its CSS and activity logic hang on
 * these classes), but hidden from assistive technology: the caret sits inside
 * the text, so a screen reader read "Hallo Welt Anna Beispiel" in the middle of
 * a paragraph (WCAG 4.1.2). Who is editing is in the avatars of the top bar.
 */
export function renderCollaborationCursor(user: { name: string; color: string }): HTMLElement {
  const hex = user.color.replace('#', '').slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const textColor = 0.2126 * r + 0.7152 * g + 0.0722 * b <= 0.179 ? 'white' : 'black';
  const style = `background-color: ${user.color}; color: ${textColor}`;

  const base = document.createElement('span');
  base.classList.add('bn-collaboration-cursor__base');
  base.setAttribute('aria-hidden', 'true');
  const caret = document.createElement('span');
  caret.classList.add('bn-collaboration-cursor__caret');
  caret.setAttribute('style', style);
  const label = document.createElement('span');
  label.classList.add('bn-collaboration-cursor__label');
  label.setAttribute('style', style);
  label.textContent = user.name;
  caret.append(label);
  base.append('\u2060', caret, '\u2060');
  return base;
}

function isCollaborationUser(value: unknown): value is CollaborationUser {
  if (typeof value !== 'object' || value === null) return false;
  const u = value as Record<string, unknown>;
  return typeof u.id === 'string' && typeof u.name === 'string' && typeof u.color === 'string';
}

function subscribeToTheme(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function getThemeSnapshot(): 'light' | 'dark' {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function useDocumentTheme(): 'light' | 'dark' {
  return useSyncExternalStore(subscribeToTheme, getThemeSnapshot);
}

const EDITOR_DOM_ATTRIBUTES = {
  // The contenteditable is a `role="textbox"` and needs a name (axe
  // `aria-input-field-name`); BlockNote spreads these onto that element.
  editor: { class: 'blocknote-editor-content', 'aria-label': 'Dokumentinhalt' },
} as const;

// BlockNote sets ProseMirror's `scrollMargin` (where to scroll the caret) to
// 72px top and bottom, but leaves `scrollThreshold` (when to scroll) at 0, so a
// caret under the mobile toolbar still counts as visible. Match the bottom.
const EDITOR_TIPTAP_OPTIONS = {
  editorProps: { scrollThreshold: { top: 0, left: 0, right: 0, bottom: 72 } },
};

const NO_SOURCES: ImageSource[] = [];

const BlockNoteEditorInner = ({
  documentId,
  initialContent = '',
  documentSubtype = 'blank',
  editable = true,
  showComments = true,
  commentsPortalTarget,
  versionsPortalTarget,
  onCloseVersions,
  ydoc,
  provider,
  isSynced = false,
  onEditorReady,
  useStaticFormattingToolbar = false,
  hideFormattingToolbar = false,
  showDictationButton = true,
  localUser,
  uploadImage,
  imageSources = NO_SOURCES,
}: BlockNoteEditorProps) => {
  const { setEditor: setEditorInStore, setDocContext, removeEditor } = useEditorStore();
  const adapter = useDocsAdapter();
  const isTouchDevice = useIsTouchDevice();
  const toolbarMode = useEditorPreferencesStore((s) => s.toolbarMode);
  const theme = useDocumentTheme();
  // Touch devices get BlockNote's own mobile toolbar, which only the controller renders.
  const staticToolbar = useStaticFormattingToolbar || (!isTouchDevice && toolbarMode === 'fixed');
  const getMentionMenuItems = useMentionUsers(provider ?? null);
  const hasInitialized = useRef(false);
  const [isReady, setIsReady] = useState(false);
  // Read live in the attribution closure so identity resolving after mount still
  // applies, without churning the editor.
  const localUserRef = useRef(localUser);
  localUserRef.current = localUser;
  // Same for edit rights: the version history hides its write actions without
  // recreating the editor when `editable` flips.
  const editableRef = useRef(editable);
  editableRef.current = editable;

  const collaborationUser = useMemo(() => {
    if (!provider?.awareness) return null;

    const user = provider.awareness.getLocalState()?.user;
    return isCollaborationUser(user) ? user : null;
  }, [provider?.awareness]);

  const fragment = useMemo(() => {
    if (!ydoc) return undefined;
    return ydoc.getXmlFragment('document-store');
  }, [ydoc]);

  const collaborationOptions = useMemo(() => {
    if (!provider || !fragment || !collaborationUser) return undefined;

    const awareness = provider.awareness;
    if (!awareness) return undefined;

    return {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      provider: provider as any,
      fragment,
      user: {
        name: collaborationUser.name,
        color: collaborationUser.color,
      },
      showCursorLabels: 'activity' as const,
      renderCursor: renderCollaborationCursor,
    };
  }, [provider, fragment, collaborationUser]);

  const resolveUsers = useResolveUsers();

  const { threadStore } = useBlockNoteComments({
    ydoc: ydoc || null,
    user: collaborationUser,
    canEdit: editable,
  });

  // When track changes is on, the AI editing surface is suppressed: AI writes the
  // same suggestion marks on a forked doc and its accept applies ALL of them, so
  // the two must not run at once (mutual exclusion, see suggestChangesExtension).
  const { enabled: suggestionModeEnabled } = useSuggestionMode(ydoc, documentId);

  // Read live by the upload and picker callbacks, which outlive a render and an editor.
  const editorRef = useRef<typeof docsEditorSchema.BlockNoteEditor | null>(null);
  const uploadImageRef = useRef(uploadImage);
  uploadImageRef.current = uploadImage;
  const privacyHintShown = useRef(false);
  const getEditor = useCallback(() => editorRef.current, []);
  const onImageAdded = useCallback(() => showPrivacyHint(ydoc ?? null, privacyHintShown), [ydoc]);
  const canUpload = Boolean(uploadImage);
  // An upload can finish after the doc it was meant for is closed.
  const documentIdRef = useRef(documentId);
  documentIdRef.current = documentId;
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const insertFiles = (files: File[], target: ImageTarget) => {
    const startedIn = documentIdRef.current;
    void uploadAndInsert(files, target, {
      getEditor: () =>
        isMounted.current && documentIdRef.current === startedIn ? editorRef.current : null,
      upload: (file) => uploadImageRef.current!(file),
      isSuggesting: () => Boolean(ydoc && isSuggestionModeEnabled(ydoc)),
      onAdded: onImageAdded,
    });
  };

  const aiApiUrl = `${adapter.getApiBaseUrl()}/docs/ai`;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const extensions = useMemo((): any[] => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const exts: any[] = [
      AIExtension({
        // @blocknote/xl-ai pins ai@6 (its dep range is ^6); this package is on
        // ai@7. The transport wire protocol is identical across both — only the
        // TS ChatTransport identity differs. Cross-version boundary cast (`as any`
        // below) because the two ai versions' ChatTransport types are unrelated.
        transport: new DefaultChatTransport({
          api: aiApiUrl,
          credentials: 'include',
          // The backend verifies edit permission against this id before
          // generating operations (aiController.ts).
          body: { documentId },
          // Route through the DocsAdapter's fetch so the mobile DOM WebView reaches
          // the API via the native proxy (CORS/auth). On web this is platformFetch
          // — identical to the default — so web behavior is unchanged.
          // The outcome is noted for invokeDocumentAI, which cannot read it
          // from xl-ai while the AI menu is closed.
          fetch: async (input, init) => {
            try {
              const res = await adapter.fetch(String(input), init);
              noteDocAIResponse(documentId, res.status);
              return res;
            } catch (err) {
              noteDocAIResponse(documentId, 'network');
              throw err;
            }
          },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        }) as any,
        // Markdown format avoids xl-ai's HTML rebase-tool throw on docs that
        // contain inline color/background spans — those don't round-trip
        // through blocksToHTMLLossy/tryParseHTMLToBlocks but they DO round-trip
        // through markdown (lossy by design, the offending spans drop out).
        // See `_experimental_markdown` in @blocknote/xl-ai for the format
        // definition; backend `aiController.ts` uses the matching system prompt.
        // The wrapper rescues structural block updates (tables) the stock
        // update tool cannot apply — see structuralUpdateFallback.ts.
        streamToolsProvider: withStructuralUpdateFallback(),
        documentStateBuilder: aiDocumentFormats._experimental_markdown.defaultDocumentStateBuilder,
      }),
      // Chat-triggered edits keep the AI menu closed, which turns off xl-ai's
      // own fixTables hold — without this, inserting a table fails mid-stream.
      HoldTableFixesExtension({ isAIWriting: () => isDocAIInvocationInFlight(documentId) }),
    ];

    if (collaborationOptions) {
      exts.push(
        YjsVersioningExtension({
          storage: createSnapshotVersionStorage(documentId, () => editableRef.current),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          resolveUsers: resolveUsers as any,
        })
      );
    }

    if (showComments && threadStore) {
      exts.push(
        CommentsExtension({
          threadStore,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          resolveUsers: resolveUsers as any,
        })
      );
    }

    // Word-like track changes. Only meaningful with a synced Y.Doc — the mode
    // flag and suggestion attribution both live in it. Reads the awareness user
    // live so attribution stays correct if identity resolves after mount, and
    // hands off while AI suggestions occupy the same marks on a forked doc.
    if (ydoc) {
      exts.push(
        SuggestChangesExtension({
          ydoc,
          getUser: () => {
            const awarenessUser = provider?.awareness?.getLocalState()?.user;
            const awarenessColor = isCollaborationUser(awarenessUser)
              ? awarenessUser.color
              : undefined;
            // Reliable id + name from auth; awareness only supplies the color
            // (to match the user's cursor color), with a neutral fallback.
            const local = localUserRef.current;
            if (local) {
              return {
                id: local.id,
                name: local.name,
                color: local.color ?? awarenessColor ?? '#9ca3af',
              };
            }
            return isCollaborationUser(awarenessUser)
              ? { id: awarenessUser.id, name: awarenessUser.name, color: awarenessUser.color }
              : null;
          },
          subscribeUser: (cb) => {
            const awareness = provider?.awareness;
            if (!awareness) return () => {};
            awareness.on('change', cb);
            return () => awareness.off('change', cb);
          },
          isAiForked: () => isDocAIForked(documentId),
        })
      );
    }

    return exts;
  }, [
    showComments,
    threadStore,
    resolveUsers,
    aiApiUrl,
    documentId,
    collaborationOptions,
    ydoc,
    provider,
  ]);

  const baseEditorOptions = {
    schema: docsEditorSchema,
    tables: {
      splitCells: true,
      cellBackgroundColor: true,
      cellTextColor: true,
      headers: true,
    },
    dictionary: {
      ...de,
      ai: aiDe,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    extensions,
    domAttributes: EDITOR_DOM_ATTRIBUTES,
    _tiptapOptions: EDITOR_TIPTAP_OPTIONS,
    ...(canUpload
      ? {
          uploadFile: createUploadFile({
            upload: (file) => uploadImageRef.current!(file),
            onAdded: onImageAdded,
          }),
          pasteHandler: ({
            event,
            editor: target,
            defaultPasteHandler,
          }: {
            event: ClipboardEvent;
            editor: unknown;
            defaultPasteHandler: () => boolean | undefined;
          }) => {
            const files = filesOnly(event.clipboardData);
            if (!files) return defaultPasteHandler();
            insertFiles(files, cursorTarget(target as typeof docsEditorSchema.BlockNoteEditor));
            return true;
          },
          // BlockNote has no drop option; the view's own props run before its file plugin.
          _tiptapOptions: {
            editorProps: {
              ...EDITOR_TIPTAP_OPTIONS.editorProps,
              handleDOMEvents: {
                drop: (view: EditorView, event: DragEvent) => {
                  const files = view.editable ? filesOnly(event.dataTransfer) : null;
                  const current = editorRef.current;
                  if (!files || !current) return false;
                  event.preventDefault();
                  insertFiles(files, dropTarget(view, event) ?? cursorTarget(current));
                  return true;
                },
              },
            },
          },
        }
      : {}),
  };

  const editor = useCreateBlockNote(
    // BlockNote 0.52 decoupled Yjs from the core editor options: collaboration is
    // no longer a plain option but has to be folded in via `withCollaboration`,
    // which registers the Yjs extensions. Surfaces without a provider (read-only
    // renders) create the editor without it.
    collaborationOptions
      ? withCollaboration({ ...baseEditorOptions, collaboration: collaborationOptions })
      : baseEditorOptions,
    // `extensions` is frozen into the editor at creation — anything inside it
    // that can change identity at runtime must appear here, or the live editor
    // keeps the stale instance. threadStore carries the comments auth role
    // (DefaultThreadStoreAuth), which changes when `editable` flips
    // mid-session; recreating the editor then is safe (content lives in Yjs).
    // Gated on showComments so surfaces without comments (mobile) never churn.
    // aiApiUrl/documentId/resolveUsers are creation-stable by construction.
    [collaborationOptions, showComments ? threadStore : null, canUpload]
  );
  editorRef.current = editor;
  // In render, not in an effect: exports, chat and xl-ai must never see the unpatched method.
  keepQuoteSourcesInMarkdown(editor);

  useEffect(() => {
    if (!editor) return;

    setEditorInStore(documentId, editor);
    // Record the live collaboration handles so non-React call sites (notably
    // acceptDocumentAI) can verify an accepted AI change lands on the doc the
    // websocket is actually syncing — and recover if BlockNote's AI fork
    // merged into a stale Y.Doc instead.
    setDocContext(documentId, { ydoc: ydoc ?? null, provider: provider ?? null });
    setIsReady(true);

    // xl-ai's acceptChanges calls editor.getExtension(ForkYDocExtension)?.merge();
    // if ForkYDoc isn't registered while collab is active, AI accept silently
    // no-ops. Warn (dev only) rather than log unconditionally.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const forkExt = (editor as any).getExtension?.(ForkYDocExtension);
    if (collaborationOptions && !forkExt) {
      // eslint-disable-next-line no-console
      console.warn(
        '[BlockNoteEditor] ForkYDocExtension missing while collaboration is active — AI accept will not sync.',
        { documentId }
      );
    }

    // The AI fork is a fresh Y.Doc with Yjs' default GC on, which breaks the
    // positions xl-ai tracks across streamed chunks. See disableGcOnAIFork.
    const stopForkGcGuard = disableGcOnAIFork(editor, {
      syncedYdoc: ydoc ?? null,
      isCollaborative: Boolean(collaborationOptions),
    });

    // BlockNote does not record the accepted AI merge on the undo stack; the
    // guard makes it one undo step (#3261). See guardDocUndoAcrossAIFork.
    const stopUndoGuard = guardDocUndoAcrossAIFork(editor as unknown as UndoableEditor, {
      isCollaborative: Boolean(collaborationOptions),
      fragment: fragment ?? null,
    });

    // useCreateBlockNote recreates the editor when its deps change identity
    // (threadStore flip, provider remount) — carry the undo history onto the
    // next incarnation instead of silently resetting it (#3262).
    const stopUndoCarry = carryUndoAcrossEditorRecreate(
      editor as unknown as UndoableEditor,
      fragment ?? null
    );

    // Fix checkbox multi-click: intercept click on checkbox inputs and
    // toggle the block directly via editor API, bypassing ProseMirror's
    // slow event pipeline that drops native change events.
    const editorDom = editor.prosemirrorView?.dom;
    const handleCheckboxClick = (e: Event) => {
      const target = e.target as HTMLElement;
      if (!(target instanceof HTMLInputElement && target.type === 'checkbox')) return;
      const blockEl = target.closest('[data-id]');
      if (!blockEl) return;
      const blockId = blockEl.getAttribute('data-id');
      if (!blockId) return;
      const block = editor.getBlock(blockId);
      if (block && block.type === 'checkListItem') {
        e.preventDefault();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        editor.updateBlock(blockId, { props: { checked: !(block.props as any).checked } });
      }
    };
    editorDom?.addEventListener('click', handleCheckboxClick);

    const timeoutId = setTimeout(() => {
      if (onEditorReady) {
        onEditorReady(editor as unknown as BlockNoteEditorCore);
      }
    }, 0);

    return () => {
      editorDom?.removeEventListener('click', handleCheckboxClick);
      clearTimeout(timeoutId);
      // Park the history first, while the undo plugin state is still intact.
      stopUndoCarry();
      stopForkGcGuard();
      stopUndoGuard();
      removeEditor(documentId);
    };
  }, [
    editor,
    documentId,
    ydoc,
    fragment,
    provider,
    collaborationOptions,
    setEditorInStore,
    setDocContext,
    removeEditor,
    onEditorReady,
  ]);

  useEffect(() => {
    if (!editor || hasInitialized.current) return;

    // Collaborative mode: Yjs is the sole source of truth.
    // Templates are injected server-side in Hocuspocus onLoadDocument.
    if (ydoc) {
      hasInitialized.current = true;
      return;
    }

    // Non-collaborative (standalone) editor: use initialContent if provided
    if (!initialContent?.trim()) {
      hasInitialized.current = true;
      return;
    }

    let aborted = false;
    (async () => {
      try {
        const blocks = await editor.tryParseHTMLToBlocks(initialContent);
        if (!aborted && blocks && blocks.length > 0) {
          editor.replaceBlocks(editor.document, blocks);
        }
      } catch (error) {
        console.error('[BlockNoteEditor] Failed to parse initial content:', error);
      }
      hasInitialized.current = true;
    })();

    return () => {
      aborted = true;
    };
  }, [editor, initialContent, ydoc]);

  // BlockNote's default items, grouped with dividers: block type, file/table
  // context buttons, inline styles, alignment, colour and indent, link and
  // comment. The AI button follows in the same group as link and comment.
  const toolbarItems = useMemo(
    () => [
      <BlockTypeSelect key="blockTypeSelect" />,
      <TableCellMergeButton key="tableCellMergeButton" />,
      <FileCaptionButton key="fileCaptionButton" />,
      <FileReplaceButton key="replaceFileButton" />,
      <NonImageRenameButton key="fileRenameButton" />,
      <FileDeleteButton key="fileDeleteButton" />,
      <FileDownloadButton key="fileDownloadButton" />,
      <ArticleDetailButtons key="articleDetailButtons" />,
      <span key="div-1" aria-hidden="true" className="docs-toolbar-divider" />,
      <BasicTextStyleButton basicTextStyle="bold" key="boldStyleButton" />,
      <BasicTextStyleButton basicTextStyle="italic" key="italicStyleButton" />,
      <BasicTextStyleButton basicTextStyle="underline" key="underlineStyleButton" />,
      <BasicTextStyleButton basicTextStyle="strike" key="strikeStyleButton" />,
      <BasicTextStyleButton basicTextStyle="code" key="codeStyleButton" />,
      <span key="div-2" aria-hidden="true" className="docs-toolbar-divider" />,
      <TextAlignButton textAlignment="left" key="textAlignLeftButton" />,
      <TextAlignButton textAlignment="center" key="textAlignCenterButton" />,
      <TextAlignButton textAlignment="right" key="textAlignRightButton" />,
      <span key="div-3" aria-hidden="true" className="docs-toolbar-divider" />,
      <ColorStyleButton key="colorStyleButton" />,
      <NestBlockButton key="nestBlockButton" />,
      <UnnestBlockButton key="unnestBlockButton" />,
      <span key="div-4" aria-hidden="true" className="docs-toolbar-divider" />,
      <CreateLinkButton key="createLinkButton" />,
      <AddCommentButton key="addCommentButton" />,
    ],
    []
  );

  const formattingToolbar = useCallback(
    () => (
      <FormattingToolbar>
        {toolbarItems}
        {!isTouchDevice && !suggestionModeEnabled && <AIToolbarButton />}
      </FormattingToolbar>
    ),
    [toolbarItems, isTouchDevice, suggestionModeEnabled]
  );

  const filePanel = useCallback(
    (props: FilePanelProps) => (
      <ImageFilePanel
        {...props}
        sources={imageSources}
        getEditor={getEditor}
        onAdded={onImageAdded}
      />
    ),
    [imageSources, getEditor, onImageAdded]
  );

  if (!editor) {
    return <div className="blocknote-loading">Lädt Editor...</div>;
  }

  return (
    <div
      className={`blocknote-wrapper relative${staticToolbar ? ' blocknote-static-toolbar' : ''}`}
    >
      <ErrorBoundary>
        {editable && showDictationButton && <EditorDictationButton editor={editor} />}
        <BlockNoteView
          editor={editor}
          theme={theme}
          editable={editable}
          formattingToolbar={false}
          slashMenu={false}
          sideMenu={false}
          tableHandles={false}
          filePanel={false}
        >
          <FilePanelController filePanel={filePanel} />
          {hideFormattingToolbar ? null : <AIMenuController />}
          {hideFormattingToolbar ? null : staticToolbar ? (
            <FormattingToolbar>
              {toolbarItems}
              {!isTouchDevice && !suggestionModeEnabled && <AIToolbarButton />}
            </FormattingToolbar>
          ) : (
            <FormattingToolbarController formattingToolbar={formattingToolbar} />
          )}
          {/* On mobile (hideFormattingToolbar) the web slash menu renders
              unstyled inside the WebView, so it is suppressed in favor of a
              native RN slash menu driven over the bridge. */}
          {hideFormattingToolbar ? null : (
            <SuggestionMenuController
              triggerCharacter="/"
              getItems={async (query) =>
                filterSuggestionItems(
                  [
                    ...withInfoBoxItem(
                      editor as unknown as typeof docsEditorSchema.BlockNoteEditor,
                      getDefaultReactSlashMenuItems(editor)
                    ),
                    ...(suggestionModeEnabled ? [] : getAISlashMenuItems(editor)),
                  ],
                  query
                )
              }
            />
          )}
          <SuggestionMenuController
            triggerCharacter="@"
            getItems={async (query) => getMentionMenuItems(editor, query)}
          />
          {ydoc && !hideFormattingToolbar && (
            <SuggestionPopover editor={editor} ydoc={ydoc} canEdit={editable} />
          )}
          {commentsPortalTarget &&
            showComments &&
            threadStore &&
            createPortal(
              <ErrorBoundary
                fallback={null}
                onError={(err) => console.warn('[Comments] sidebar render failed:', err)}
              >
                <ThreadsSidebar filter="all" />
              </ErrorBoundary>,
              commentsPortalTarget
            )}
          {versionsPortalTarget &&
            collaborationOptions &&
            createPortal(
              <ErrorBoundary
                fallback={null}
                onError={(err) => console.warn('[Versions] sidebar render failed:', err)}
              >
                <VersioningSidebar onClose={onCloseVersions} />
              </ErrorBoundary>,
              versionsPortalTarget
            )}
        </BlockNoteView>
      </ErrorBoundary>
    </div>
  );
};

export const BlockNoteEditor = memo(BlockNoteEditorInner);
