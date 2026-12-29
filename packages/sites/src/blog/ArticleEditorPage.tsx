import {
  SITE_POST_EXCERPT_MAX,
  SITE_POST_TITLE_MAX,
  type Site,
  type SitePost,
  type SiteRole,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverAnchor,
  PopoverContent,
  Skeleton,
  useAnnouncement,
  useIsMobile,
} from '@gruenerator/ui';
import { type Editor, useEditorState } from '@tiptap/react';
import {
  type Dispatch,
  lazy,
  type ReactNode,
  type SetStateAction,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FiArrowLeft,
  FiCornerUpLeft,
  FiCornerUpRight,
  FiExternalLink,
  FiMessageCircle,
  FiMoreVertical,
  FiFileText,
  FiPlus,
  FiTrash2,
  FiWifiOff,
  FiX,
} from 'react-icons/fi';
import { MdDragIndicator } from 'react-icons/md';
import { useNavigate } from 'react-router-dom';

import { LoadErrorState } from '../components/common/LoadErrorState';
import { ImageUpload } from '../components/editor/common/ImageUpload';
import {
  CANVAS_DEVICE_WIDTH,
  type CanvasDevice,
  DeviceSwitch,
  EditorTopBar,
  HistoryButtons,
  SaveLabel,
  TopBarDivider,
  TopBarIconButton,
  TOUCH_TEXT,
} from '../editor/EditorTopBar';
import { ConfirmAlert } from '../editor/publish/DeleteSiteDialog';
import { useToast } from '../hooks/useToast';
import {
  type SitesAssistant,
  type SitesAssistantControls,
  type SitesAssistantTarget,
  type SitesNativeEditorBarOptions,
  useSitesAssistant,
  useSitesNativeEditorBar,
  useSitesPaths,
} from '../SitesContext';

import { BlogApiError, useSitePost, useSitePostActions, useSiteTerms } from './blogApi';
import { type AssistAction, assistPrompt, markedPassage } from './editor/assist';
import { blockAtPoint, currentBlock } from './editor/blockCommands';
import { KeyboardBar } from './editor/KeyboardBar';
import { ArticleOutline, BlockLibrary } from './editor/LeftPanels';
import {
  ArticleDetails,
  BlockTab,
  CheckView,
  type SideView,
  statusOf,
} from './editor/SettingsPanel';
import { SidePanel } from './editor/SidePanel';
import { type CheckTarget } from './publishCheck';
import { type ArticleDraft, type ArticleSaveState, useArticleDraft } from './useArticleDraft';

/** Clicking these opens their settings. Text blocks are written, not set up: a click there
 * only places the cursor. */
const BLOCKS_WITH_SETTINGS = new Set(['image']);

const ArticleBodyEditor = lazy(() => import('./ArticleBodyEditor'));

const SAVE_LABELS: Record<ArticleSaveState, string> = {
  saved: 'Gespeichert',
  saving: 'Wird gespeichert …',
  // The moment before autosave starts: saying „not saved“ here alarms on every keystroke.
  unsaved: 'Wird gespeichert …',
  conflict: 'Woanders geändert',
  error: 'Speichern fehlgeschlagen',
};

interface ArticleEditorPageProps {
  site: Site;
  role: SiteRole;
  locale: SupportedLocale;
  publicOrigin: string | null;
  postId: string;
  /** The site editor's rail, left of the article on a desktop (Chat, Bausteine, Blog …). */
  rail?: ReactNode;
}

const noNativeBar = (_options: SitesNativeEditorBarOptions): null => null;
const noRename = (_title: string): void => {};

export function ArticleEditorPage({ postId, ...rest }: ArticleEditorPageProps) {
  const { data: post, isLoading, error, refetch } = useSitePost(rest.site.id, postId);
  const assistant = useSitesAssistant();
  // Here, not in the editor: a reload after a chat answer keeps the chat open.
  const [side, setSide] = useState<SideView | null>(null);
  // Bumped by „Neu laden“ after a conflict: a fresh editor on the newest state.
  const [generation, setGeneration] = useState(0);
  const reload = async () => {
    await refetch();
    setGeneration((n) => n + 1);
  };
  // The chat reads the saved article, so every send saves the draft first.
  const settleRef = useRef<(() => Promise<unknown>) | null>(null);
  const getSelection = useCallback(async () => {
    await settleRef.current?.();
    return { pageId: null, blockId: null, itemId: null, postId };
  }, [postId]);
  /** After an answer: a fresh editor if the chat changed the article. */
  const syncAfterChat = useCallback(
    async (rev: number) => {
      const { data } = await refetch();
      if (data && data.rev !== rev) setGeneration((n) => n + 1);
    },
    [refetch]
  );
  // In the app the site editor's native bar would keep the site's title, menu and publish button,
  // whose page listener is gone here. The article draws its own bar: the native one only names it.
  const nativeBar = useSitesNativeEditorBar();
  (nativeBar?.useBar ?? noNativeBar)({
    title: nativeBar?.enabled ? post?.title.trim() || 'Artikel' : null,
    canEdit: false,
    onRename: noRename,
  });
  if (isLoading) return <Skeleton className="m-lg h-96" />;
  if (error) return <LoadErrorState onRetry={() => void refetch()} />;
  if (!post) return <ArticleNotFound handle={rest.site.subdomain} />;
  // A fresh session (draft and editor) per „Neu laden“; the side panel stays.
  return (
    <ArticleSession
      key={`${post.id}:${generation}`}
      post={post}
      assistant={assistant}
      getSelection={getSelection}
      onReload={() => void reload()}
      settleRef={settleRef}
      onChatDone={(rev) => void syncAfterChat(rev)}
      side={side}
      setSide={setSide}
      {...rest}
    />
  );
}

type ArticleEditorProps = Omit<ArticleEditorPageProps, 'postId'> & {
  post: SitePost;
  onReload: () => void;
  settleRef: { current: (() => Promise<unknown>) | null };
  onChatDone: (rev: number) => void;
  /** The right panel; kept by the page across reloads of the editor. */
  side: SideView | null;
  setSide: Dispatch<SetStateAction<SideView | null>>;
};

/**
 * The draft sits here, above the chat's provider: that provider mounts its children anew once
 * the chat thread is known, and an editor that held the draft itself came back with the
 * article as first loaded — the text typed meanwhile was gone from the page.
 */
function ArticleSession({
  assistant,
  getSelection,
  ...props
}: ArticleEditorProps & {
  assistant: SitesAssistant | null;
  getSelection: SitesAssistantTarget['getSelection'];
}) {
  const draft = useArticleDraft(props.site.id, props.post);
  const { role } = props;
  // Viewers get no chat, like in the site editor.
  if (!assistant || role === 'viewer')
    return <ArticleEditor {...props} draft={draft} chat={null} />;
  const { Provider } = assistant;
  return (
    <Provider siteId={props.site.id} role={role} getSelection={getSelection}>
      <ArticleEditor {...props} draft={draft} chat={assistant} />
    </Provider>
  );
}

const NO_CHAT = (): SitesAssistantControls | null => null;

const SIDE_LABELS: Record<SideView, string> = {
  block: 'Block',
  ki: 'Chat',
  check: 'Prüfung vor dem Veröffentlichen',
};

/** Focuses a field of „Artikel-Details“. */
function focusSetting(target: CheckTarget) {
  const marked = document.querySelector<HTMLElement>(`[data-check="${target}"]`);
  const field = marked?.matches('input, textarea')
    ? marked
    : marked?.querySelector<HTMLElement>('input, textarea');
  field?.focus();
}

/** Position of the first picture without alt text, if any. */
function pictureWithoutAlt(editor: Editor): number | null {
  let found: number | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found !== null) return false;
    const alt: unknown = node.attrs['alt'];
    if (node.type.name === 'image' && !(typeof alt === 'string' && alt.trim())) found = pos;
    return true;
  });
  return found;
}

function ArticleEditor({
  site,
  role,
  locale,
  publicOrigin,
  post,
  onReload,
  chat,
  draft,
  settleRef,
  onChatDone,
  side,
  setSide,
  rail,
}: ArticleEditorProps & {
  /** The chat around the editor, when there is one. */
  chat: SitesAssistant | null;
  draft: ArticleDraft;
}) {
  const { fields, change, saved } = draft;
  const { publish, trash } = useSitePostActions(site.id);
  const { data: terms = [] } = useSiteTerms(site.id);
  // Fixed for the editor's lifetime (the page decides once), so the hook order stays the same.
  const controls = (chat?.useControls ?? NO_CHAT)();
  const chatWriting = controls?.running ?? false;
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const toast = useToast();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [left, setLeft] = useState<'library' | 'outline' | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [device, setDevice] = useState<CanvasDevice>('desktop');
  const sheetWidth = CANVAS_DEVICE_WIDTH[device];
  const framed = sheetWidth !== null;
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const excerptRef = useRef<HTMLTextAreaElement>(null);
  /** „Artikel-Details“: open, and which field to focus first. */
  const [details, setDetails] = useState<{ focus: CheckTarget | null } | null>(null);
  /** The block settings at the block (on a phone they are a sheet, `side === 'block'`). */
  const [blockOpen, setBlockOpen] = useState(false);
  const isMobile = useIsMobile();
  const coverRef = useRef<HTMLDivElement>(null);
  useAnnouncement(SAVE_LABELS[draft.state], 'polite');
  const ids = { title: useId(), excerpt: useId(), body: useId(), cover: useId() };
  // While the chat answers it may rewrite the article; typing meanwhile would be overwritten.
  const readOnly = role === 'viewer' || draft.state === 'conflict' || chatWriting;
  const isAdmin = role === 'admin';
  const published = saved.status === 'published';
  const publicUrl =
    publicOrigin && published ? `${publicOrigin}/${site.subdomain}/blog/${saved.slug}` : null;
  const history = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      undo: e?.can().undo() ?? false,
      redo: e?.can().redo() ?? false,
    }),
  });

  useEffect(() => {
    settleRef.current = draft.settle;
    return () => {
      settleRef.current = null;
    };
  }, [settleRef, draft.settle]);

  // When an answer ends, look whether it changed the article.
  const wasWriting = useRef(false);
  useEffect(() => {
    if (wasWriting.current && !chatWriting) onChatDone(saved.rev);
    wasWriting.current = chatWriting;
  }, [chatWriting, onChatDone, saved.rev]);

  /** The block settings: at the block, on a phone as a sheet (an open chat or check stays). */
  const openBlockSettings = useCallback(() => {
    if (isMobile) setSide((view) => (view === 'ki' || view === 'check' ? view : 'block'));
    else setBlockOpen(true);
  }, [isMobile, setSide]);

  // Clicking a picture opens its settings, as a block editor does.
  // Only a click: walking through the text with the keyboard leaves the sidebar alone, and an
  // open chat or check stays open.
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onClick = (event: MouseEvent) => {
      const block = blockAtPoint(editor, event.clientX, event.clientY);
      if (!block || !BLOCKS_WITH_SETTINGS.has(block.node.type.name)) return;
      // The caption field of a picture keeps the editor's selection where it was; the settings
      // show the selected block, so select the picture.
      if (block.node.isAtom && currentBlock(editor)?.pos !== block.pos) {
        editor.commands.setNodeSelection(block.pos);
      }
      openBlockSettings();
    };
    dom.addEventListener('click', onClick);
    return () => dom.removeEventListener('click', onClick);
  }, [editor, openBlockSettings]);

  useEffect(() => {
    if (!focusMode) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFocusMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusMode]);

  /** Grünerieren: the marked passage and the task go into the chat's composer. */
  const runAssist = controls
    ? (action: AssistAction) => {
        const passage = editor ? markedPassage(editor) : null;
        if (!passage) {
          toast.error('Kein Text markiert', 'Markiere den Text, der überarbeitet werden soll.');
          return;
        }
        setFocusMode(false);
        setSide('ki');
        controls.prefill(assistPrompt(action, passage));
      }
    : null;

  const runPublish = async (action: 'publish' | 'unpublish') => {
    const rev = await draft.settle();
    try {
      const next = await publish.mutateAsync({ postId: post.id, body: { action, rev } });
      draft.accept(next);
      setIssues({});
      setSide((view) => (view === 'check' ? null : view));
      toast.success(action === 'publish' ? 'Artikel ist online' : 'Artikel ist offline');
    } catch (error) {
      if (error instanceof BlogApiError) {
        setIssues(Object.fromEntries(error.issues.map((issue) => [issue.field, issue.message])));
        toast.error('Nicht veröffentlicht', error.message);
      } else throw error;
    }
  };

  const runTrash = async () => {
    await trash.mutateAsync(post.id);
    toast.success(
      'Artikel im Papierkorb',
      'Unter „Papierkorb“ lässt er sich 30 Tage wiederherstellen.'
    );
    void navigate(paths.blog(site.subdomain));
  };

  /** „Ergänzen“ in the check: go to what is missing. */
  const fix = (target: CheckTarget) => {
    if (target === 'title') {
      titleRef.current?.focus();
    } else if (target === 'excerpt') {
      excerptRef.current?.focus();
    } else if (target === 'body') {
      editor?.commands.focus('end');
    } else if (target === 'cover') {
      coverRef.current?.querySelector<HTMLElement>('button, input')?.focus();
    } else if (target === 'alt') {
      const pos = editor ? pictureWithoutAlt(editor) : null;
      if (editor && pos !== null)
        editor.chain().focus().setNodeSelection(pos).scrollIntoView().run();
      openBlockSettings();
    } else {
      setDetails({ focus: target });
    }
  };

  const showLeft = !focusMode && left !== null && editor !== null;
  const showSide = !focusMode && side !== null;
  const nothingToPublish = published && !saved.hasUnpublishedChanges && draft.state === 'saved';

  return (
    <div className="flex h-dvh flex-col bg-background">
      <EditorTopBar
        title="Artikel bearbeiten"
        start={
          <>
            <TopBarIconButton
              label="Alle Artikel"
              onClick={() => void navigate(paths.blog(site.subdomain))}
            >
              <FiArrowLeft />
            </TopBarIconButton>
            {!focusMode && !readOnly && (
              <>
                <TopBarDivider className="hidden min-[761px]:block" />
                <TopBarIconButton
                  label="Blöcke"
                  pressed={left === 'library'}
                  onClick={() => setLeft(left === 'library' ? null : 'library')}
                  className="hidden min-[761px]:inline-flex"
                >
                  <FiPlus />
                </TopBarIconButton>
              </>
            )}
            <span className="ms-xs max-w-[clamp(8rem,18vw,18rem)] truncate text-sm font-semibold max-[1000px]:hidden">
              {fields.title.trim() || 'Ohne Titel'}
            </span>
            {!published && (
              <span className="ms-xs shrink-0 rounded-full bg-grey-100 px-2 py-0.5 text-xs font-semibold text-grey-700 max-canvas-mobile:hidden dark:bg-grey-800 dark:text-grey-200">
                Entwurf
              </span>
            )}
            {/* Saved is the normal case and says nothing; only work in progress and trouble show. */}
            {(chatWriting || draft.state !== 'saved') && (
              <SaveLabel quiet={false}>
                {chatWriting ? 'Der Chat arbeitet …' : SAVE_LABELS[draft.state]}
              </SaveLabel>
            )}
          </>
        }
        center={<DeviceSwitch value={device} onChange={setDevice} />}
        end={
          <>
            {!readOnly && (
              <>
                {/* On a phone the bar needs the room; undo and redo wait in the menu there. */}
                <div className="hidden items-center min-[761px]:flex">
                  <HistoryButtons
                    canUndo={history?.undo ?? false}
                    canRedo={history?.redo ?? false}
                    onUndo={() => editor?.chain().focus().undo().run()}
                    onRedo={() => editor?.chain().focus().redo().run()}
                  />
                  <TopBarDivider className="max-md:hidden" />
                </div>
              </>
            )}
            {!focusMode && chat && (
              <TopBarIconButton
                label="Chat"
                pressed={side === 'ki'}
                onClick={() => setSide(side === 'ki' ? null : 'ki')}
              >
                <FiMessageCircle />
              </TopBarIconButton>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 max-[1000px]:hidden"
              onClick={() => setDetails({ focus: null })}
            >
              Details
            </Button>
            {/* What is used now and then waits here, so the bar keeps to what writing needs. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <TopBarIconButton label="Weitere Optionen">
                  <FiMoreVertical />
                </TopBarIconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuItem
                  className="min-[1001px]:hidden"
                  onSelect={() => setDetails({ focus: null })}
                >
                  <FiFileText aria-hidden />
                  Artikel-Details …
                </DropdownMenuItem>
                {!readOnly && (
                  <>
                    <DropdownMenuItem
                      className="min-[761px]:hidden"
                      disabled={!history?.undo}
                      onSelect={() => editor?.chain().focus().undo().run()}
                    >
                      <FiCornerUpLeft aria-hidden />
                      Rückgängig
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="min-[761px]:hidden"
                      disabled={!history?.redo}
                      onSelect={() => editor?.chain().focus().redo().run()}
                    >
                      <FiCornerUpRight aria-hidden />
                      Wiederholen
                    </DropdownMenuItem>
                  </>
                )}
                {publicUrl && (
                  <DropdownMenuItem asChild>
                    <a href={publicUrl} target="_blank" rel="noreferrer">
                      <FiExternalLink aria-hidden />
                      Ansehen
                    </a>
                  </DropdownMenuItem>
                )}
                {!focusMode && (
                  <DropdownMenuCheckboxItem
                    checked={left === 'outline'}
                    onCheckedChange={(on) => setLeft(on ? 'outline' : null)}
                    className="hidden min-[761px]:flex"
                  >
                    Gliederung
                  </DropdownMenuCheckboxItem>
                )}
                <DropdownMenuCheckboxItem checked={focusMode} onCheckedChange={setFocusMode}>
                  Fokus
                </DropdownMenuCheckboxItem>
                {isAdmin && !readOnly && (
                  <>
                    <DropdownMenuSeparator />
                    {published && (
                      <DropdownMenuItem
                        disabled={publish.isPending}
                        onSelect={() => void runPublish('unpublish')}
                      >
                        <FiWifiOff aria-hidden />
                        Offline nehmen
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirmTrash(true)}>
                      <FiTrash2 aria-hidden />
                      In den Papierkorb
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            {isAdmin && (
              <Button
                size="sm"
                variant={nothingToPublish ? 'ghost' : 'default'}
                aria-pressed={side === 'check'}
                disabled={publish.isPending || readOnly || nothingToPublish}
                className={cn(
                  TOUCH_TEXT,
                  nothingToPublish && 'font-normal text-grey-600 dark:text-grey-400'
                )}
                onClick={() => {
                  setFocusMode(false);
                  setSide(side === 'check' ? null : 'check');
                }}
              >
                {nothingToPublish ? (
                  'Veröffentlicht'
                ) : published ? (
                  <>
                    <span className="max-sm:hidden">Änderungen veröffentlichen</span>
                    <span className="sm:hidden">Veröffentlichen</span>
                  </>
                ) : (
                  <>
                    <span className="max-sm:hidden">Artikel veröffentlichen</span>
                    <span className="sm:hidden">Veröffentlichen</span>
                  </>
                )}
              </Button>
            )}
          </>
        }
      />

      {draft.state === 'conflict' && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-sm border-b border-yellow-300 bg-yellow-50 px-md py-sm text-sm dark:bg-yellow-950"
        >
          Jemand hat diesen Artikel inzwischen gespeichert. Deine letzten Änderungen sind nicht
          gespeichert.
          <Button size="sm" variant="outline" onClick={onReload}>
            Neu laden
          </Button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        {/* On a phone the article keeps the whole screen; its keyboard bar sits at the bottom. */}
        {rail && <div className="flex shrink-0 max-canvas-mobile:hidden">{rail}</div>}
        {showLeft && editor && (
          <aside
            aria-label={left === 'library' ? 'Blöcke' : 'Gliederung'}
            className="flex w-72 shrink-0 flex-col overflow-y-auto border-r border-grey-200 bg-background-pure max-[1100px]:absolute max-[1100px]:inset-y-0 max-[1100px]:left-0 max-[1100px]:z-30 max-[1100px]:shadow-xl dark:border-grey-700"
          >
            <div className="flex items-center justify-between px-4 pt-3">
              <h2 className="m-0 text-base font-bold">
                {left === 'library' ? 'Blöcke' : 'Gliederung'}
              </h2>
              <button
                type="button"
                className="article-icon-button"
                aria-label="Schließen"
                onClick={() => setLeft(null)}
              >
                <FiX aria-hidden />
              </button>
            </div>
            {left === 'library' ? (
              <BlockLibrary editor={editor} />
            ) : (
              <ArticleOutline editor={editor} />
            )}
          </aside>
        )}

        <main
          className={cn(
            // On touch the keyboard and its bar lie over the text; the room below keeps the last
            // lines reachable.
            'min-w-0 flex-1 overflow-y-auto overscroll-contain pointer-coarse:pb-[calc(var(--mobile-keyboard-offset,0px)+4rem)]',
            framed && 'bg-grey-100 py-lg dark:bg-grey-900'
          )}
        >
          <div
            ref={canvasRef}
            className={cn(
              'relative mx-auto flex flex-col gap-md bg-background-pure',
              framed
                ? 'rounded-2xl px-5 py-6 shadow-lg'
                : 'max-w-[800px] px-5 py-7 min-[761px]:px-[60px]'
            )}
            // The device's width, like the site editor's canvas.
            style={framed ? { maxWidth: sheetWidth } : undefined}
          >
            <div ref={coverRef}>
              <span id={ids.cover} className="sr-only">
                Titelbild
              </span>
              <ImageUpload
                value={fields.coverImage}
                onChange={(coverImage) => change({ coverImage })}
                aspectRatio="16 / 7"
                placeholder="Titelbild hinzufügen"
                disabled={readOnly}
                labelledBy={ids.cover}
              />
            </div>
            <div>
              <label htmlFor={ids.title} className="sr-only">
                Titel
              </label>
              <textarea
                ref={titleRef}
                id={ids.title}
                value={fields.title}
                maxLength={SITE_POST_TITLE_MAX}
                rows={2}
                readOnly={readOnly}
                placeholder="Titel des Artikels"
                aria-invalid={Boolean(issues['title'])}
                onChange={(event) => change({ title: event.target.value.replace(/\n/g, ' ') })}
                className={cn('article-title', device === 'phone' && 'is-phone')}
              />
              {issues['title'] && <p className="m-0 text-sm text-red-700">{issues['title']}</p>}
              {/* The summary stands under the title on the site, so it is written there. */}
              <label htmlFor={ids.excerpt} className="sr-only">
                Kurzfassung
              </label>
              <textarea
                ref={excerptRef}
                id={ids.excerpt}
                data-check="excerpt"
                value={fields.excerpt}
                maxLength={SITE_POST_EXCERPT_MAX}
                rows={1}
                readOnly={readOnly}
                placeholder="Kurzfassung: worum geht es in ein bis zwei Sätzen?"
                onChange={(event) => change({ excerpt: event.target.value.replace(/\n/g, ' ') })}
                className={cn('article-subtitle', device === 'phone' && 'is-phone')}
              />
            </div>
            <Suspense fallback={<Skeleton className="h-96" />}>
              <ArticleBodyEditor
                initial={fields.body}
                onChange={(body) => change({ body })}
                onReady={setEditor}
                onAssist={runAssist}
                id={ids.body}
                readOnly={readOnly}
              />
            </Suspense>
            {issues['body'] && <p className="m-0 text-sm text-red-700">{issues['body']}</p>}
            {editor && !readOnly && !isMobile && !focusMode && (
              <BlockGrip
                editor={editor}
                canvasRef={canvasRef}
                framed={framed}
                open={blockOpen}
                onToggle={() => setBlockOpen((open) => !open)}
              />
            )}
          </div>
        </main>

        {showSide && (
          <SidePanel
            key={side === 'ki' ? 'ki' : side === 'check' ? 'check' : 'settings'}
            label={SIDE_LABELS[side]}
            full={side === 'ki'}
            wide={side === 'ki'}
            onClose={() => setSide(null)}
          >
            {side === 'ki' && chat ? (
              <ChatPanel chat={chat} />
            ) : side === 'check' ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <CheckView
                  fields={fields}
                  onFix={fix}
                  onClose={() => setSide(null)}
                  onPublish={() => void runPublish('publish')}
                  publishing={publish.isPending}
                  published={published}
                />
              </div>
            ) : editor ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
                <BlockTab editor={editor} readOnly={readOnly} />
              </div>
            ) : null}
          </SidePanel>
        )}
      </div>

      {editor && !readOnly && <KeyboardBar editor={editor} onAssist={runAssist} />}

      {editor && !isMobile && (
        <BlockPopover
          editor={editor}
          readOnly={readOnly}
          open={blockOpen && !focusMode}
          onOpenChange={setBlockOpen}
        />
      )}

      <Dialog open={details !== null} onOpenChange={(open) => !open && setDetails(null)}>
        <DialogContent
          className="sm:max-w-[30rem]"
          onOpenAutoFocus={(event) => {
            // „Ergänzen“ in the check goes straight to the missing field.
            if (!details?.focus) return;
            event.preventDefault();
            focusSetting(details.focus);
          }}
        >
          <DialogHeader>
            <DialogTitle>Artikel-Details</DialogTitle>
            <DialogDescription>{statusLine(statusOf(saved, locale))}</DialogDescription>
          </DialogHeader>
          <ArticleDetails
            fields={fields}
            change={change}
            terms={terms}
            readOnly={readOnly}
            issues={issues}
            publicSlugPrefix={publicOrigin ? `${publicOrigin}/${site.subdomain}` : site.subdomain}
          />
        </DialogContent>
      </Dialog>

      <ConfirmAlert
        open={confirmTrash}
        onOpenChange={setConfirmTrash}
        title="Artikel in den Papierkorb?"
        description="Er ist dann nicht mehr online. Im Papierkorb lässt er sich 30 Tage lang als Entwurf wiederherstellen."
        confirmLabel="In den Papierkorb"
        onConfirm={() => void runTrash()}
      />
    </div>
  );
}

function statusLine(status: { title: string; sub: string }) {
  return `${status.title} · ${status.sub}`;
}

/** The block with the cursor in the editor's DOM. */
function currentBlockDom(editor: Editor): HTMLElement | null {
  const block = currentBlock(editor);
  const dom = block ? editor.view.nodeDOM(block.pos) : null;
  return dom instanceof HTMLElement ? dom : null;
}

/**
 * The grip left of the block with the cursor, as in Notion: it opens the block's settings
 * (convert, move, duplicate, delete, and a picture's alt text, width and credit).
 */
function BlockGrip({
  editor,
  canvasRef,
  framed,
  open,
  onToggle,
}: {
  editor: Editor;
  canvasRef: { current: HTMLDivElement | null };
  framed: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const dom = currentBlockDom(editor);
      const canvas = canvasRef.current;
      if (!dom || !canvas) return setTop(null);
      setTop(dom.getBoundingClientRect().top - canvas.getBoundingClientRect().top);
    };
    measure();
    editor.on('transaction', measure);
    window.addEventListener('resize', measure);
    return () => {
      editor.off('transaction', measure);
      window.removeEventListener('resize', measure);
    };
  }, [editor, canvasRef]);
  if (top === null) return null;
  return (
    <button
      type="button"
      aria-label="Block-Einstellungen"
      aria-expanded={open}
      // Keeps the editor's selection: the settings are for the block it points at.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onToggle}
      className={cn('article-grip', framed && 'is-framed', open && 'is-open')}
      style={{ top }}
    >
      <MdDragIndicator aria-hidden />
    </button>
  );
}

/** The block settings as a popover at the grip of the block with the cursor. */
function BlockPopover({
  editor,
  readOnly,
  open,
  onOpenChange,
}: {
  editor: Editor;
  readOnly: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // Read anew on every position update, so the popover follows the block as it moves.
  const anchor = useMemo(
    () => ({
      current: {
        getBoundingClientRect: () =>
          (
            document.querySelector('.article-grip') ?? currentBlockDom(editor)
          )?.getBoundingClientRect() ?? new DOMRect(),
      },
    }),
    [editor]
  );
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        // Below the grip, not beside the block: next to the text column there is no room for it.
        side="bottom"
        align="start"
        sideOffset={4}
        collisionPadding={8}
        className="max-h-[min(36rem,calc(100dvh-6rem))] w-80 overflow-y-auto p-0"
        // A click on a picture leaves the focus in the text; the grip moves it in here.
        onOpenAutoFocus={(event) => {
          if (editor.view.hasFocus()) event.preventDefault();
        }}
        // The grip toggles the settings itself; closing here too would reopen them at once.
        onInteractOutside={(event) => {
          if ((event.target as Element | null)?.closest?.('.article-grip')) event.preventDefault();
        }}
      >
        <BlockTab editor={editor} readOnly={readOnly} />
      </PopoverContent>
    </Popover>
  );
}

/** The empty chat's start suggestions in the article editor. */
const ARTICLE_QUESTIONS = [
  'Schlag mir drei bessere Titel vor.',
  'Schreib einen Einstieg, der neugierig macht.',
  'Kürze den Artikel um ein Drittel.',
] as const;

/**
 * The chat beside the article: the same thread and composer as in the site editor, with all the
 * height; the chat button in the top bar closes it.
 */
function ChatPanel({ chat }: { chat: SitesAssistant }) {
  const { Panel } = chat;
  return (
    <div className="min-h-0 flex-1">
      <Panel openingQuestions={ARTICLE_QUESTIONS} />
    </div>
  );
}

export function ArticleNotFound({ handle }: { handle: string }) {
  const navigate = useNavigate();
  const paths = useSitesPaths();
  return (
    <div role="alert" className="flex flex-col items-center gap-md p-lg text-center">
      <h2 className="m-0 text-lg">Artikel nicht gefunden</h2>
      <Button onClick={() => void navigate(paths.blog(handle))}>Zu allen Artikeln</Button>
    </div>
  );
}
