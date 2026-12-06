import { type FeedbackPageContext } from '@gruenerator/contracts';
import { useMediaQuery } from '@gruenerator/shared/hooks';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  registerFeedbackRequestHandler,
  toast,
} from '@gruenerator/ui';
import { Camera, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState, type JSX } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
  useOwnSupportChat,
  useSendSupportMessage,
  useSupportUnread,
} from '../support/supportQueries';
import { SupportThread } from '../support/SupportThread';

import DraggableFeedbackLauncher, { type LauncherCorner } from './DraggableFeedbackLauncher';

import { cn } from '@/utils/cn';

// Unterhalb von Tailwinds `lg:` — Handys und Tablets. Dort ist die Textpille
// (~110px) breit genug, um Bedienelemente am Rand zu überdecken, und der Platz
// zum Ausweichen fehlt; das Icon (48px) tut dasselbe auf einem Sechstel der
// Fläche. Die Einstellung bleibt unangetastet, nur ihre Darstellung schrumpft.
const COMPACT_LAUNCHER_QUERY = '(width < 64rem)';

/** `?support=1` (link of a reply notification) opens the panel. */
const OPEN_PARAM = 'support';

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

export default function FeedbackWidget({
  position = 'bottom-right',
  visible = true,
  variant = 'text',
  showLauncher = true,
}: FeedbackWidgetProps): JSX.Element | null {
  const compactLauncher = useMediaQuery(COMPACT_LAUNCHER_QUERY);
  const [open, setOpen] = useState(false);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const chat = useOwnSupportChat(open);
  const unread = useSupportUnread(visible && !open);
  const send = useSendSupportMessage();

  const openPanel = useCallback(() => setOpen(true), []);

  // Surfaces that hide the launcher (mobile canvas editor, settings) open the
  // panel from their own menu.
  useEffect(() => {
    if (!visible) return;
    return registerFeedbackRequestHandler(openPanel);
  }, [visible, openPanel]);

  // A notification link opens the panel; the parameter is then dropped so a
  // reload or back step does not reopen it.
  const openRequested = visible && searchParams.get(OPEN_PARAM) !== null;
  if (openRequested && !open) setOpen(true);
  useEffect(() => {
    if (!openRequested) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(OPEN_PARAM);
        return next;
      },
      { replace: true }
    );
  }, [openRequested, setSearchParams]);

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

  const handleSend = useCallback(
    async (text: string) => {
      try {
        await send.mutateAsync({
          message: text,
          pageContext: collectPageContext(),
          screenshot,
        });
        setScreenshot(null);
      } catch {
        toast.error('Deine Nachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.');
      }
    },
    [send, screenshot]
  );

  if (!visible) return null;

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
          <div className="border-b border-border px-4 py-3 pr-12">
            <DialogTitle className="text-base">Support</DialogTitle>
            <DialogDescription className="text-xs">
              Ein Mensch aus dem Grünerator-Team antwortet dir hier.
            </DialogDescription>
          </div>

          {chat.isPending ? (
            <div className="flex flex-1 items-center justify-center text-sm text-foreground-muted">
              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
              Wird geladen…
            </div>
          ) : chat.isError ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-foreground-muted">
              Der Support-Chat konnte nicht geladen werden.
              <button
                type="button"
                onClick={() => void chat.refetch()}
                className="font-medium text-primary-600 hover:underline dark:text-primary-400"
              >
                Erneut versuchen
              </button>
            </div>
          ) : (
            <SupportThread
              viewer="user"
              messages={chat.data}
              onSend={handleSend}
              sending={send.isPending}
              placeholder="Deine Frage oder was dir aufgefallen ist…"
              composerAddon={
                <ScreenshotToggle
                  screenshot={screenshot}
                  capturing={capturing}
                  onToggle={toggleScreenshot}
                />
              }
              emptyState={
                <div className="rounded-2xl bg-muted/60 p-4 text-sm text-foreground-muted">
                  <p className="mb-2 font-medium text-foreground">Wie können wir helfen?</p>
                  <p>
                    Frag uns zum Grünerator oder beschreib, was dir aufgefallen ist. Mit deiner
                    Nachricht schicken wir die aktuelle Seite und Browser-Infos mit, auf Wunsch auch
                    einen Screenshot. Fragen an die KI stellst du im Chat.
                  </p>
                </div>
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
