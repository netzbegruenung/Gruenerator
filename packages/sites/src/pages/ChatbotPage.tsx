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
  Skeleton,
} from '@gruenerator/ui';
import { useEffect, useState } from 'react';
import { FiArrowLeft, FiExternalLink, FiTrash2 } from 'react-icons/fi';
import { Link, useNavigate } from 'react-router-dom';

import { LoadErrorState } from '../components/common/LoadErrorState';
import { ChatbotForm, chatbotFormKey } from '../components/editor/settings/ChatbotSettings';
import { useChatbot, useChatbots } from '../hooks/useChatbots';
import { useToast } from '../hooks/useToast';
import { useSitesPaths } from '../SitesContext';
import { handleApiError } from '../utils/errorHandler';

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

const BACK_CLASS =
  'inline-flex min-h-11 items-center gap-xs text-sm text-grey-600 dark:text-grey-400';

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
  const leave = onExit ?? (() => void navigate(paths.overview, { replace: true }));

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
    const backLabel = (
      <>
        <FiArrowLeft aria-hidden="true" className="size-4" />
        Zurück zu deinen Websites
      </>
    );
    body = (
      <>
        <header className="mb-lg grid gap-xs">
          {onExit ? (
            <button
              type="button"
              onClick={onExit}
              className={`${BACK_CLASS} cursor-pointer justify-self-start border-none bg-transparent p-0`}
            >
              {backLabel}
            </button>
          ) : (
            <Link to={paths.overview} className={BACK_CLASS}>
              {backLabel}
            </Link>
          )}
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <h1 className="m-0 text-2xl font-extrabold text-foreground-heading [overflow-wrap:anywhere]">
              {chatbot.name}
            </h1>
            <div className="flex items-center gap-xs">
              {chatbot.url && (
                <Button variant="outline" asChild>
                  <a href={chatbot.url} target="_blank" rel="noopener noreferrer">
                    <FiExternalLink aria-hidden="true" className="size-4" />
                    Öffnen
                    <span className="sr-only"> (öffnet in neuem Tab)</span>
                  </a>
                </Button>
              )}
              <Button variant="ghost" onClick={() => setConfirming(true)}>
                <FiTrash2 aria-hidden="true" className="size-4" />
                Löschen
              </Button>
            </div>
          </div>
          {chatbot.site && (
            <p className="m-0 text-sm text-grey-600 dark:text-grey-400">
              Chatbot der Website „{chatbot.site.title}“
            </p>
          )}
        </header>
        <ChatbotForm
          key={chatbotFormKey(chatbot)}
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
      <div className="mx-auto w-full max-w-[720px] px-lg pb-xl pt-8 max-md:px-md max-md:pt-sm">
        {body}
      </div>
    </div>
  );
}
