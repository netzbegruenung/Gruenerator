import {
  SITE_POST_TITLE_MAX,
  type Site,
  type SitePost,
  type SiteRole,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  useAnnouncement,
} from '@gruenerator/ui';
import { type Editor, useEditorState } from '@tiptap/react';
import {
  type Dispatch,
  lazy,
  type SetStateAction,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  FiArrowDown,
  FiArrowLeft,
  FiArrowUp,
  FiBold,
  FiExternalLink,
  FiItalic,
  FiMessageCircle,
  FiMoreVertical,
  FiPlus,
  FiSettings,
  FiTrash2,
  FiX,
} from 'react-icons/fi';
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
} from '../editor/EditorTopBar';
import { ConfirmAlert } from '../editor/publish/DeleteSiteDialog';
import { useToast } from '../hooks/useToast';
import {
  type SitesAssistant,
  type SitesAssistantControls,
  useSitesAssistant,
  useSitesPaths,
} from '../SitesContext';

import { BlogApiError, useSitePost, useSitePostActions, useSiteTerms } from './blogApi';
import { addBlock, ARTICLE_BLOCKS } from './editor/articleBlocks';
import { type AssistAction, assistPrompt, markedPassage } from './editor/assist';
import { blockAtPoint, currentBlock, deleteBlock, moveBlock } from './editor/blockCommands';
import { BlockMenu } from './editor/BlockMenu';
import { ArticleOutline, BlockLibrary } from './editor/LeftPanels';
import { type CheckTarget } from './editor/publishCheck';
import { ArticleTab, BlockTab, CheckView, type SideView } from './editor/SettingsPanel';
import { type ArticleSaveState, useArticleDraft } from './useArticleDraft';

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

/** From this width on the settings stand beside the text instead of over it. */
const WIDE = '(min-width: 1100px)';

interface ArticleEditorPageProps {
  site: Site;
  role: SiteRole;
  locale: SupportedLocale;
  publicOrigin: string | null;
  postId: string;
}

export function ArticleEditorPage({ postId, ...rest }: ArticleEditorPageProps) {
  const { data: post, isLoading, error, refetch } = useSitePost(rest.site.id, postId);
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const assistant = useSitesAssistant();
  // Here, not in the editor: a reload after a chat answer keeps the chat open.
  const [side, setSide] = useState<SideView | null>(() =>
    typeof window !== 'undefined' && window.matchMedia?.(WIDE).matches ? 'article' : null
  );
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
  if (isLoading) return <Skeleton className="m-lg h-96" />;
  if (error) return <LoadErrorState onRetry={() => void refetch()} />;
  if (!post) {
    return (
      <div role="alert" className="flex flex-col items-center gap-md p-lg text-center">
        <h2 className="m-0 text-lg">Artikel nicht gefunden</h2>
        <Button onClick={() => void navigate(paths.blog(rest.site.subdomain))}>
          Zu allen Artikeln
        </Button>
      </div>
    );
  }
  const editorFor = (chat: SitesAssistant | null) => (
    <ArticleEditor
      key={`${post.id}:${generation}`}
      post={post}
      onReload={() => void reload()}
      chat={chat}
      settleRef={settleRef}
      onChatDone={(rev) => void syncAfterChat(rev)}
      side={side}
      setSide={setSide}
      {...rest}
    />
  );
  // Viewers get no chat, like in the site editor.
  if (!assistant || rest.role === 'viewer') return editorFor(null);
  const { Provider } = assistant;
  return (
    <Provider siteId={rest.site.id} role={rest.role} getSelection={getSelection}>
      {editorFor(assistant)}
    </Provider>
  );
}

const NO_CHAT = (): SitesAssistantControls | null => null;

const SIDE_LABELS: Record<SideView, string> = {
  article: 'Einstellungen',
  block: 'Einstellungen',
  ki: 'Chat',
  check: 'Prüfung vor dem Veröffentlichen',
};

/** Focuses a setting of the „Artikel“ tab, opening its section first. */
function focusSetting(target: CheckTarget) {
  const marked = document.querySelector<HTMLElement>(`[data-check="${target}"]`);
  const details = marked?.closest('details');
  if (details) details.open = true;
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
  settleRef,
  onChatDone,
  side,
  setSide,
}: Omit<ArticleEditorPageProps, 'postId'> & {
  post: SitePost;
  onReload: () => void;
  /** The chat around the editor, when there is one. */
  chat: SitesAssistant | null;
  settleRef: { current: (() => Promise<unknown>) | null };
  onChatDone: (rev: number) => void;
  /** The right panel; kept by the page across reloads of the editor. */
  side: SideView | null;
  setSide: Dispatch<SetStateAction<SideView | null>>;
}) {
  const draft = useArticleDraft(site.id, post);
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
  const coverRef = useRef<HTMLDivElement>(null);
  useAnnouncement(SAVE_LABELS[draft.state], 'polite');
  const ids = { title: useId(), body: useId(), cover: useId() };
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
      setSide((view) => (view === 'ki' || view === 'check' ? view : 'block'));
    };
    dom.addEventListener('click', onClick);
    return () => dom.removeEventListener('click', onClick);
  }, [editor, setSide]);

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
      setSide((view) => (view === 'check' ? 'article' : view));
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
    } else if (target === 'body') {
      editor?.commands.focus('end');
    } else if (target === 'cover') {
      coverRef.current?.querySelector<HTMLElement>('button, input')?.focus();
    } else if (target === 'alt') {
      const pos = editor ? pictureWithoutAlt(editor) : null;
      if (editor && pos !== null)
        editor.chain().focus().setNodeSelection(pos).scrollIntoView().run();
      setSide('block');
    } else {
      setSide('article');
      requestAnimationFrame(() => focusSetting(target));
    }
  };

  const showLeft = !focusMode && left !== null && editor !== null;
  const showSide = !focusMode && side !== null;
  const settingsOpen = side === 'article' || side === 'block';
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
                <TopBarDivider className="max-[760px]:hidden" />
                <TopBarIconButton
                  label="Blöcke"
                  pressed={left === 'library'}
                  onClick={() => setLeft(left === 'library' ? null : 'library')}
                  className="max-[760px]:hidden"
                >
                  <FiPlus />
                </TopBarIconButton>
              </>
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
                <HistoryButtons
                  canUndo={history?.undo ?? false}
                  canRedo={history?.redo ?? false}
                  onUndo={() => editor?.chain().focus().undo().run()}
                  onRedo={() => editor?.chain().focus().redo().run()}
                />
                <TopBarDivider className="max-md:hidden" />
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
            {!focusMode && (
              <TopBarIconButton
                label="Einstellungen"
                pressed={settingsOpen}
                onClick={() => setSide(settingsOpen ? null : 'article')}
              >
                <FiSettings />
              </TopBarIconButton>
            )}
            {/* What is used now and then waits here, so the bar keeps to what writing needs. */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <TopBarIconButton label="Weitere Optionen">
                  <FiMoreVertical />
                </TopBarIconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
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
                    className="max-[760px]:hidden"
                  >
                    Gliederung
                  </DropdownMenuCheckboxItem>
                )}
                <DropdownMenuCheckboxItem checked={focusMode} onCheckedChange={setFocusMode}>
                  Fokus
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {isAdmin && (
              <Button
                size="sm"
                variant={nothingToPublish ? 'ghost' : 'default'}
                aria-pressed={side === 'check'}
                disabled={publish.isPending || readOnly || nothingToPublish}
                className={
                  nothingToPublish ? 'font-normal text-grey-600 dark:text-grey-400' : undefined
                }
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
                  'Veröffentlichen'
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
            'min-w-0 flex-1 overflow-y-auto max-[760px]:pb-16',
            framed && 'bg-grey-100 py-lg dark:bg-grey-900'
          )}
        >
          <div
            className={cn(
              'mx-auto flex flex-col gap-md bg-background-pure',
              framed
                ? 'rounded-2xl px-5 py-6 shadow-lg'
                : 'max-w-[800px] px-[60px] py-7 max-[760px]:px-5'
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
          </div>
        </main>

        {showSide && (
          <aside
            aria-label={SIDE_LABELS[side]}
            className={cn(
              'flex shrink-0 flex-col border-l border-grey-200 bg-background-pure max-[1100px]:absolute max-[1100px]:inset-y-0 max-[1100px]:right-0 max-[1100px]:z-30 max-[1100px]:shadow-xl max-[760px]:w-full dark:border-grey-700',
              // pb-20 keeps the settings clear of the app's floating Support button; the chat
              // runs to the bottom edge, as in the site editor.
              side === 'ki' ? 'w-[400px]' : 'w-[328px] overflow-y-auto pb-20'
            )}
          >
            {side === 'ki' && chat ? (
              <ChatPanel chat={chat} />
            ) : side === 'check' ? (
              <CheckView
                fields={fields}
                onFix={fix}
                onClose={() => setSide(null)}
                onPublish={() => void runPublish('publish')}
                publishing={publish.isPending}
                published={published}
              />
            ) : (
              <>
                <div className="flex items-center border-b border-grey-200 pr-2 dark:border-grey-700">
                  <div role="group" aria-label="Einstellungen für" className="flex flex-1">
                    {(['article', 'block'] as const).map((view) => (
                      <button
                        key={view}
                        type="button"
                        aria-pressed={side === view}
                        className="article-tab"
                        onClick={() => setSide(view)}
                      >
                        {view === 'article' ? 'Artikel' : 'Block'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="article-icon-button"
                    aria-label="Einstellungen schließen"
                    onClick={() => setSide(null)}
                  >
                    <FiX aria-hidden />
                  </button>
                </div>
                {side === 'article' ? (
                  <ArticleTab
                    fields={fields}
                    change={change}
                    saved={saved}
                    terms={terms}
                    locale={locale}
                    readOnly={readOnly}
                    isAdmin={isAdmin}
                    issues={issues}
                    publicSlugPrefix={
                      publicOrigin ? `${publicOrigin}/${site.subdomain}` : site.subdomain
                    }
                    onUnpublish={() => void runPublish('unpublish')}
                    onTrash={() => setConfirmTrash(true)}
                    publishing={publish.isPending}
                  />
                ) : editor ? (
                  <BlockTab editor={editor} readOnly={readOnly} />
                ) : null}
              </>
            )}
          </aside>
        )}
      </div>

      {editor && !readOnly && !focusMode && (
        <MobileBar editor={editor} onShorten={runAssist && (() => runAssist('kuerzer'))} />
      )}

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

/** On a phone the helpers sit in a bar at the bottom. */
function MobileBar({ editor, onShorten }: { editor: Editor; onShorten: (() => void) | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      role="toolbar"
      aria-label="Bearbeiten"
      className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-grey-200 bg-background-pure px-2 py-1.5 min-[761px]:hidden dark:border-grey-700"
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="article-icon-button" aria-label="Block einfügen">
            <FiPlus aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="w-72 p-1.5">
          <BlockMenu
            blocks={ARTICLE_BLOCKS}
            onPick={(block) => {
              setOpen(false);
              addBlock(editor, block);
            }}
          />
        </PopoverContent>
      </Popover>
      <button
        type="button"
        className="article-icon-button"
        aria-label="Fett"
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <FiBold aria-hidden />
      </button>
      <button
        type="button"
        className="article-icon-button"
        aria-label="Kursiv"
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <FiItalic aria-hidden />
      </button>
      {onShorten && (
        <button type="button" className="article-text-button is-brand" onClick={onShorten}>
          Kürzer
        </button>
      )}
      <button
        type="button"
        className="article-icon-button"
        aria-label="Nach oben"
        onClick={() => moveBlock(editor, -1)}
      >
        <FiArrowUp aria-hidden />
      </button>
      <button
        type="button"
        className="article-icon-button"
        aria-label="Nach unten"
        onClick={() => moveBlock(editor, 1)}
      >
        <FiArrowDown aria-hidden />
      </button>
      <button
        type="button"
        className="article-icon-button"
        aria-label="Block löschen"
        onClick={() => deleteBlock(editor)}
      >
        <FiTrash2 aria-hidden />
      </button>
    </div>
  );
}
