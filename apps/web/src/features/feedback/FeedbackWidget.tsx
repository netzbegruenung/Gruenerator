import { type FeedbackPageContext, type SupportThreadSummary } from '@gruenerator/contracts';
import { ApiError } from '@gruenerator/shared/api';
import { useMediaQuery } from '@gruenerator/shared/hooks';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  registerFeedbackRequestHandler,
  toast,
} from '@gruenerator/ui';
import { ArrowLeft, Camera, CheckCircle2, Loader2, Plus, RotateCcw, X } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useState, type JSX, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { CURRENT_PRODUCT, IS_GRUENERATOR } from '../../config/product';
import {
  useCreateSupportThread,
  useOwnSupportThread,
  useOwnSupportThreads,
  useSendSupportMessage,
  useSetOwnThreadStatus,
  useSupportUnread,
} from '../support/supportQueries';

import DraggableFeedbackLauncher, {
  LAUNCHER_CORNER_LABELS,
  setLauncherCorner,
  storedLauncherCorner,
  type LauncherCorner,
} from './DraggableFeedbackLauncher';

import { cn } from '@/utils/cn';

const TEAM_ANSWERS = `Ein Mensch aus dem ${IS_GRUENERATOR ? 'Grünerator' : CURRENT_PRODUCT.name}-Team antwortet dir hier.`;

// Unterhalb von Tailwinds `lg:` — Handys und Tablets. Dort ist die Textpille
// (~110px) breit genug, um Bedienelemente am Rand zu überdecken, und der Platz
// zum Ausweichen fehlt; das Icon (48px) tut dasselbe auf einem Sechstel der
// Fläche. Die Einstellung bleibt unangetastet, nur ihre Darstellung schrumpft.
const COMPACT_LAUNCHER_QUERY = '(width < 64rem)';

/**
 * `?support=<threadId>` (link of a reply notification) opens that thread;
 * any other value (`?support=1`) opens the list.
 */
const OPEN_PARAM = 'support';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `auto`: the list, or straight to a new thread while there is none yet. */
type PanelView = { kind: 'auto' } | { kind: 'new' } | { kind: 'thread'; id: string };

interface FeedbackWidgetProps {
  position?: LauncherCorner;
  visible?: boolean;
  /** Launcher appearance — text pill (default) or compact icon button. */
  variant?: 'text' | 'icon';
  /** False hides only the floating launcher; the panel stays reachable through
   * `requestFeedback()` (menus, beta dialogs, settings) and notification links. */
  showLauncher?: boolean;
}

function collectPageContext(): FeedbackPageContext {
  return {
    url: window.location.href,
    pathname: window.location.pathname,
    routeName: document.title || null,
    userAgent: navigator.userAgent,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    locale: navigator.language || null,
    appVersion: null,
  };
}

function sendErrorMessage(err: unknown): string {
  return err instanceof ApiError && err.status === 400
    ? err.message
    : 'Deine Nachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.';
}

async function capturePageScreenshot(): Promise<string | null> {
  try {
    const w = document.documentElement.scrollWidth;
    const h = document.documentElement.scrollHeight;
    const scale = Math.min(1, 2000 / Math.max(w, h));
    // Loaded on capture: the widget is mounted on every page, the screenshot
    // library is only needed once someone attaches one.
    const { domToJpeg } = await import('modern-screenshot');
    return await domToJpeg(document.body, {
      quality: 0.8,
      scale,
      backgroundColor: '#ffffff',
      // The clone has no scroll offsets; without this every inner scroller
      // (e.g. the canvas editor's stacked pages) is captured at its top (#4962).
      features: { restoreScrollPosition: true },
      // Exclude the support panel and its launcher so the screenshot shows the
      // page the person is writing about. Other open dialogs stay in the shot.
      filter: (node) => {
        if (node instanceof Element) {
          if (node.hasAttribute('data-feedback-dialog')) return false;
          if (node.classList.contains('feedback-widget-fab')) return false;
        }
        return true;
      },
    });
  } catch (err) {
    console.warn('[SupportChat] Screenshot capture failed', err);
    return null;
  }
}

function ScreenshotToggle({
  screenshot,
  capturing,
  onToggle,
}: {
  screenshot: string | null;
  capturing: boolean;
  onToggle: () => void;
}) {
  const attached = screenshot !== null;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={attached}
      title={attached ? 'Screenshot wird mitgesendet – entfernen' : 'Screenshot der Seite anhängen'}
      aria-label="Screenshot der Seite anhängen"
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full transition-colors',
        attached
          ? 'bg-primary/15 text-primary-700 dark:text-primary-300'
          : 'text-foreground-muted hover:bg-primary/10 hover:text-foreground'
      )}
    >
      {capturing ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Camera className="size-4" aria-hidden />
      )}
    </button>
  );
}

const listTime = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });

function PanelHeader({
  title,
  onBack,
  actions,
  description,
}: {
  title: string;
  onBack?: () => void;
  actions?: ReactNode;
  description?: string;
}) {
  return (
    <div className="flex min-h-14 items-center gap-1 border-b border-border py-2 pr-12 pl-2">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label="Zurück zu deinen Anliegen"
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-foreground-muted hover:bg-primary/10 hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
        </button>
      ) : (
        <span className="w-2 shrink-0" aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        <DialogTitle className="truncate text-base">{title}</DialogTitle>
        {description ? (
          <DialogDescription className="text-xs">{description}</DialogDescription>
        ) : (
          <DialogDescription className="sr-only">Support-Anliegen</DialogDescription>
        )}
      </div>
      {actions}
    </div>
  );
}

function PanelMessage({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-foreground-muted">
      {children}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="font-medium text-primary-600 hover:underline dark:text-primary-400"
        >
          Erneut versuchen
        </button>
      )}
    </div>
  );
}

// The thread brings assistant-ui and the markdown renderer (~180 KB); the widget
// itself mounts on every page, so they load when the panel opens (#5891).
const SupportThread = lazy(() =>
  import('../support/SupportThread').then((m) => ({ default: m.SupportThread }))
);

const Loading = () => (
  <PanelMessage>
    <span className="flex items-center">
      <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
      Wird geladen…
    </span>
  </PanelMessage>
);

function ThreadRow({ thread, onOpen }: { thread: SupportThreadSummary; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-hover-alt"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-sm text-foreground',
                thread.unread && 'font-semibold'
              )}
            >
              {thread.title}
            </span>
            {thread.lastMessageAt && (
              <span className="shrink-0 text-xs text-foreground-muted">
                {listTime.format(new Date(thread.lastMessageAt))}
              </span>
            )}
          </span>
          {thread.preview && (
            <span className="mt-0.5 block truncate text-xs text-foreground-muted">
              {thread.preview}
            </span>
          )}
        </span>
        {thread.unread && (
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary-600">
            <span className="sr-only">Neue Antwort</span>
          </span>
        )}
      </button>
    </li>
  );
}

function ThreadList({
  threads,
  onOpen,
  onNew,
}: {
  threads: readonly SupportThreadSummary[];
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const open = threads.filter((t) => t.status === 'open');
  const resolved = threads.filter((t) => t.status === 'resolved');
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 py-2">
      <button
        type="button"
        onClick={onNew}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-primary-700 hover:bg-hover-alt dark:text-primary-300"
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-primary/15">
          <Plus className="size-3.5" aria-hidden />
        </span>
        Neues Anliegen
      </button>
      {open.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Offene Anliegen">
          {open.map((t) => (
            <ThreadRow key={t.id} thread={t} onOpen={() => onOpen(t.id)} />
          ))}
        </ul>
      )}
      {resolved.length > 0 && (
        <section aria-labelledby="support-resolved-heading">
          <h3
            id="support-resolved-heading"
            className="m-0 px-3 pb-1 text-xs font-medium text-foreground-muted"
          >
            Erledigt
          </h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {resolved.map((t) => (
              <ThreadRow key={t.id} thread={t} onOpen={() => onOpen(t.id)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function StatusButton({
  resolved,
  pending,
  onToggle,
}: {
  resolved: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  const Icon = resolved ? RotateCcw : CheckCircle2;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={pending}
      aria-label={resolved ? 'Anliegen wieder öffnen' : 'Anliegen als erledigt markieren'}
      className="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-foreground-muted hover:bg-primary/10 hover:text-foreground disabled:opacity-50"
    >
      <Icon className="size-3.5" aria-hidden />
      {resolved ? 'Wieder öffnen' : 'Erledigt'}
    </button>
  );
}

interface ComposerExtras {
  screenshot: string | null;
  capturing: boolean;
  onToggleScreenshot: () => void;
  onClearScreenshot: () => void;
}

function composerProps({
  screenshot,
  capturing,
  onToggleScreenshot,
  onClearScreenshot,
}: ComposerExtras) {
  return {
    composerPreview: screenshot && (
      <div className="relative w-fit">
        <img
          src={screenshot}
          alt="Angehängter Screenshot"
          className="h-16 w-12 rounded-lg object-cover object-top ring-1 ring-border"
        />
        <button
          type="button"
          onClick={onClearScreenshot}
          aria-label="Screenshot entfernen"
          className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background"
        >
          <X className="size-3" aria-hidden />
        </button>
      </div>
    ),
    composerAddon: (
      <ScreenshotToggle
        screenshot={screenshot}
        capturing={capturing}
        onToggle={onToggleScreenshot}
      />
    ),
  };
}

function OpenThread({
  id,
  onBack,
  extras,
  onSent,
}: {
  id: string;
  onBack: () => void;
  extras: ComposerExtras;
  onSent: () => void;
}) {
  const thread = useOwnSupportThread(id);
  const send = useSendSupportMessage(id);
  const setStatus = useSetOwnThreadStatus(id);
  const resolved = thread.data?.thread.status === 'resolved';

  const handleSend = useCallback(
    async (text: string) => {
      try {
        await send.mutateAsync({
          message: text,
          pageContext: collectPageContext(),
          screenshot: extras.screenshot,
        });
        onSent();
      } catch (err) {
        toast.error(sendErrorMessage(err));
      }
    },
    [send, extras.screenshot, onSent]
  );

  return (
    <>
      <PanelHeader
        title={thread.data?.thread.title ?? 'Anliegen'}
        onBack={onBack}
        actions={
          thread.data && (
            <StatusButton
              resolved={resolved}
              pending={setStatus.isPending}
              onToggle={() =>
                setStatus.mutate(resolved ? 'open' : 'resolved', {
                  onError: () => toast.error('Der Status konnte nicht geändert werden.'),
                })
              }
            />
          )
        }
      />
      {thread.isPending ? (
        <Loading />
      ) : thread.isError ? (
        <PanelMessage onRetry={() => void thread.refetch()}>
          Das Anliegen konnte nicht geladen werden.
        </PanelMessage>
      ) : (
        <Suspense fallback={<Loading />}>
          <SupportThread
            viewer="user"
            compact
            messages={thread.data.messages}
            onSend={handleSend}
            sending={send.isPending}
            placeholder={resolved ? 'Schreib, um es wieder zu öffnen…' : 'Nachricht schreiben…'}
            {...composerProps(extras)}
          />
        </Suspense>
      )}
    </>
  );
}

function NewThread({
  onBack,
  extras,
  onCreated,
}: {
  onBack: (() => void) | undefined;
  extras: ComposerExtras;
  onCreated: (id: string) => void;
}) {
  const create = useCreateSupportThread();
  const handleSend = useCallback(
    async (text: string) => {
      try {
        const { thread } = await create.mutateAsync({
          message: text,
          pageContext: collectPageContext(),
          screenshot: extras.screenshot,
        });
        onCreated(thread.id);
      } catch (err) {
        toast.error(sendErrorMessage(err));
      }
    },
    [create, extras.screenshot, onCreated]
  );

  return (
    <>
      <PanelHeader
        title={onBack ? 'Neues Anliegen' : 'Support'}
        description={onBack ? undefined : TEAM_ANSWERS}
        onBack={onBack}
      />
      <Suspense fallback={<Loading />}>
        <SupportThread
          viewer="user"
          compact
          messages={[]}
          onSend={handleSend}
          sending={create.isPending}
          placeholder="Deine Frage oder was dir aufgefallen ist…"
          {...composerProps(extras)}
          emptyState={
            <div className="rounded-2xl bg-muted/60 p-4 text-sm text-foreground-muted">
              <p className="mb-2 font-medium text-foreground">Wie können wir helfen?</p>
              <p>
                Frag uns {IS_GRUENERATOR ? 'zum Grünerator' : `zu ${CURRENT_PRODUCT.name}`} oder
                beschreib, was dir aufgefallen ist. Mit deiner Nachricht schicken wir die aktuelle
                Seite und Browser-Infos mit, auf Wunsch auch einen Screenshot. Fragen an die KI
                stellst du im Chat.
              </p>
            </div>
          }
        />
      </Suspense>
    </>
  );
}

export default function FeedbackWidget({
  position = 'bottom-right',
  visible = true,
  variant = 'text',
  showLauncher = true,
}: FeedbackWidgetProps): JSX.Element | null {
  const compactLauncher = useMediaQuery(COMPACT_LAUNCHER_QUERY);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<PanelView>({ kind: 'auto' });
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const threads = useOwnSupportThreads(open);
  const unread = useSupportUnread(visible && !open);

  const openPanel = useCallback(() => setOpen(true), []);

  // Surfaces that hide the launcher (mobile canvas editor, settings) open the
  // panel from their own menu.
  useEffect(() => {
    if (!visible) return;
    return registerFeedbackRequestHandler(openPanel);
  }, [visible, openPanel]);

  // A notification link opens the panel (on its thread); the parameter is then
  // dropped so a reload or back step does not reopen it.
  const requested = visible ? searchParams.get(OPEN_PARAM) : null;
  const [handledRequest, setHandledRequest] = useState<string | null>(null);
  if (requested !== null && requested !== handledRequest) {
    setHandledRequest(requested);
    setOpen(true);
    setView(UUID_RE.test(requested) ? { kind: 'thread', id: requested } : { kind: 'auto' });
  }
  useEffect(() => {
    if (requested === null) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(OPEN_PARAM);
        return next;
      },
      { replace: true }
    );
  }, [requested, setSearchParams]);

  const toggleScreenshot = useCallback(() => {
    if (screenshot !== null) {
      setScreenshot(null);
      return;
    }
    setCapturing(true);
    void capturePageScreenshot().then((shot) => {
      setCapturing(false);
      if (shot) setScreenshot(shot);
      else toast.error('Der Screenshot konnte nicht erstellt werden.');
    });
  }, [screenshot]);

  const extras: ComposerExtras = {
    screenshot,
    capturing,
    onToggleScreenshot: toggleScreenshot,
    onClearScreenshot: () => setScreenshot(null),
  };
  const refetchThreads = threads.refetch;
  // The other side may have answered or resolved meanwhile; the list has no push for that.
  const toList = useCallback(() => {
    setView({ kind: 'auto' });
    void refetchThreads();
  }, [refetchThreads]);
  const clearScreenshot = useCallback(() => setScreenshot(null), []);
  const openThread = useCallback((id: string) => {
    setScreenshot(null);
    setView({ kind: 'thread', id });
  }, []);

  if (!visible) return null;

  const hasThreads = (threads.data?.length ?? 0) > 0;
  let content: ReactNode;
  if (view.kind === 'thread') {
    content = (
      <OpenThread
        key={view.id}
        id={view.id}
        onBack={toList}
        extras={extras}
        onSent={clearScreenshot}
      />
    );
  } else if (view.kind === 'new' || (threads.isSuccess && !hasThreads)) {
    content = (
      <NewThread onBack={hasThreads ? toList : undefined} extras={extras} onCreated={openThread} />
    );
  } else {
    content = (
      <>
        <PanelHeader title="Support" description={TEAM_ANSWERS} />
        {threads.isPending ? (
          <Loading />
        ) : threads.isError ? (
          <PanelMessage onRetry={() => void threads.refetch()}>
            Deine Anliegen konnten nicht geladen werden.
          </PanelMessage>
        ) : (
          <ThreadList
            threads={threads.data}
            onOpen={openThread}
            onNew={() => setView({ kind: 'new' })}
          />
        )}
      </>
    );
  }

  return (
    <>
      {showLauncher && !open && (
        <DraggableFeedbackLauncher
          onOpen={openPanel}
          defaultCorner={position}
          variant={compactLauncher ? 'icon' : variant}
          unread={unread.data ?? 0}
        />
      )}

      {/* Non-modal: the page stays usable next to the panel, so a person can
          look at what they are describing. */}
      <Dialog open={open} onOpenChange={setOpen} modal={false}>
        <DialogContent
          data-feedback-dialog=""
          onInteractOutside={(e) => e.preventDefault()}
          className={cn(
            'top-auto left-auto right-4 bottom-4 flex h-[min(36rem,calc(100dvh-2rem))] w-[calc(100%-2rem)] translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden p-0',
            'sm:max-w-[26rem] data-[state=open]:zoom-in-100 data-[state=open]:slide-in-from-bottom-4'
          )}
        >
          {content}
          {showLauncher && view.kind !== 'thread' && (
            <div className="border-t border-border px-4 py-3">
              <LauncherCornerSelect fallback={position} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Der Support-Button lässt sich ziehen oder mit den Pfeiltasten verschieben.
 * Wer weder ziehen noch die Tastatur nutzen kann, wählt die Ecke hier
 * (WCAG 2.5.7).
 */
function LauncherCornerSelect({ fallback }: { fallback: LauncherCorner }): JSX.Element {
  const [corner, setCorner] = useState<LauncherCorner>(() => storedLauncherCorner(fallback));
  return (
    <label className="flex items-center gap-2 text-sm">
      Support-Button anzeigen
      <select
        value={corner}
        onChange={(e) => {
          const next = e.target.value as LauncherCorner;
          setCorner(next);
          setLauncherCorner(next);
        }}
        className="h-9 rounded-md border border-border bg-background px-2 text-sm"
      >
        {(Object.keys(LAUNCHER_CORNER_LABELS) as LauncherCorner[]).map((c) => (
          <option key={c} value={c}>
            {LAUNCHER_CORNER_LABELS[c]}
          </option>
        ))}
      </select>
    </label>
  );
}
