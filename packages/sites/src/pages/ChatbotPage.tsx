import { extractSlugSuffix } from '@gruenerator/shared/utils';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Skeleton,
} from '@gruenerator/ui';
import { useEffect, useState } from 'react';
import { FiArrowLeft, FiExternalLink, FiMoreHorizontal, FiTrash2 } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { LoadErrorState } from '../components/common/LoadErrorState';
import {
  CHATBOT_VIEW_TITLE,
  ChatbotForm,
  chatbotFormKey,
  type ChatbotView,
} from '../components/editor/settings/ChatbotSettings';
import { useChatbot, useChatbots } from '../hooks/useChatbots';
import { useToast } from '../hooks/useToast';
import { useSitesPaths } from '../SitesContext';
import { handleApiError } from '../utils/errorHandler';

import { useBackToOverview } from './useBackToOverview';

function NotFound({ onBack }: { onBack: () => void }) {
  return (
    <div role="alert" className="grid justify-items-center gap-md p-lg text-center">
      <h2 className="m-0 text-lg text-foreground">Chatbot nicht gefunden</h2>
      <p className="m-0 text-grey-600 dark:text-grey-400">
        Unter dieser Adresse hast du keinen Chatbot.
      </p>
      <Button onClick={onBack}>Zu deinen Websites</Button>
    </div>
  );
}

/**
 * `/sites/chatbots/<slug>`: the Chatbot form of a standalone Chatbot or one of a Website.
 * `onExit` leaves where there is no overview to go to: in the app's WebView it closes the page.
 */
export function ChatbotPage({ slug, onExit }: { slug: string; onExit?: () => void }) {
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const toast = useToast();
  const list = useChatbots();
  // Matched by the suffix: renaming changes the name part of the slug, never the suffix.
  const suffix = extractSlugSuffix(slug);
  const entry = suffix
    ? (list.data?.chatbots.find((c) => extractSlugSuffix(c.slug) === suffix) ?? null)
    : null;
  const id = entry?.id ?? null;
  const { data, isLoading, error, refetch, save, remove, isBusy } = useChatbot(id);
  const [confirming, setConfirming] = useState(false);
  const [view, setView] = useState<ChatbotView>('main');
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which is no cleanup.
    window.scrollTo(0, 0);
  }, [view]);
  const backToOverview = useBackToOverview();
  const leave = onExit ?? backToOverview;

  const canonical = entry?.slug ?? null;
  useEffect(() => {
    if (canonical && canonical !== slug) void navigate(paths.chatbot(canonical), { replace: true });
  }, [canonical, slug, navigate, paths]);

  let body;
  if (list.isLoading || (id && isLoading)) {
    body = <Skeleton className="h-96 rounded-2xl bg-grey-200 dark:bg-grey-700" />;
  } else if (list.error || error) {
    body = (
      <LoadErrorState
        title="Der Chatbot konnte nicht geladen werden"
        onRetry={() => void (list.error ? list.refetch() : refetch())}
      />
    );
  } else if (!id || !data?.chatbot) {
    body = <NotFound onBack={leave} />;
  } else {
    const chatbot = data.chatbot;
    body = (
      <>
        <header className="mb-lg">
          <div className="-mx-2 flex min-h-14 items-center gap-xs border-b border-grey-200 dark:border-grey-700">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 shrink-0"
              aria-label={view === 'main' ? 'Zurück zu deinen Websites' : 'Zurück zum Chatbot'}
              onClick={view === 'main' ? leave : () => setView('main')}
            >
              <FiArrowLeft aria-hidden="true" className="size-5" />
            </Button>
            <h1 className="m-0 min-w-0 flex-1 truncate text-xl font-extrabold text-foreground-heading">
              {view === 'main' ? chatbot.name : CHATBOT_VIEW_TITLE[view]}
            </h1>
            {chatbot.url && (
              <Button variant="ghost" size="icon" className="size-11 shrink-0" asChild>
                <a
                  href={chatbot.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Öffnen (öffnet in neuem Tab)"
                >
                  <FiExternalLink aria-hidden="true" className="size-5" />
                </a>
              </Button>
            )}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0"
                  aria-label="Mehr Aktionen"
                >
                  <FiMoreHorizontal aria-hidden="true" className="size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  variant="destructive"
                  className="min-h-11"
                  onSelect={() => setConfirming(true)}
                >
                  <FiTrash2 aria-hidden="true" />
                  Chatbot löschen
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {view === 'main' && chatbot.site && (
            <p className="m-0 mt-sm text-sm text-grey-600 dark:text-grey-400">
              Chatbot der Website „{chatbot.site.title}“
            </p>
          )}
        </header>
        <ChatbotForm
          key={chatbotFormKey(chatbot)}
          view={view}
          onView={setView}
          data={data}
          siteTitle={chatbot.name}
          busy={isBusy}
          onSave={async (settings) => {
            try {
              await save(settings);
              toast.success('Chatbot gespeichert');
            } catch (err) {
              handleApiError(err, toast);
            }
          }}
        />
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Chatbot löschen?</AlertDialogTitle>
              <AlertDialogDescription>
                „{chatbot.name}“ antwortet dann nicht mehr, und eingebettete Seiten zeigen ihn nicht
                mehr.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  void remove().then(
                    () => {
                      toast.success('Chatbot gelöscht');
                      leave();
                    },
                    (err: unknown) => handleApiError(err, toast)
                  );
                }}
              >
                Löschen
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto w-full max-w-[720px] px-lg pb-xl pt-md max-md:px-md max-md:pt-1">
        {body}
      </div>
    </div>
  );
}
