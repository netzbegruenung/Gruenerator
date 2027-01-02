import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type SchedulePoll } from '@gruenerator/contracts';
import { ApiError } from '@gruenerator/shared/api';
import { formatPollDay } from '@gruenerator/shared/utils';
import { announce, Button, ConfirmDialogProvider, Skeleton } from '@gruenerator/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type IconType } from 'react-icons';
import { PiClock, PiMapPin, PiUser } from 'react-icons/pi';
import { Link, useParams } from 'react-router-dom';

import { useDocumentTitle } from '../../../components/hooks/useDocumentTitle';
import { productText } from '../../../config/product';
import { useAuthStore } from '../../../stores/authStore';
import { buildLoginUrl } from '../../../utils/authRedirect';
import { isEmbedded } from '../../../utils/platform';
import { primaryButton, quietButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { messageOf } from '../useMeetings';

import { AnswerView } from './AnswerView';
import { pollPath } from './paths';
import { PollHeader } from './PollHeader';
import { ResultView } from './ResultView';
import { useAnswerPoll, usePoll } from './usePolls';

function Detail({ Icon, children }: { Icon: IconType; children: string }) {
  return (
    <li className="flex min-w-0 items-start gap-2">
      <Icon aria-hidden className="mt-0.5 size-[18px] shrink-0 text-primary-500" />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

function LoadedPoll({ poll, token }: { poll: SchedulePoll; token: string }) {
  useDocumentTitle(poll.title);
  const locale = useAuthStore((s) => s.locale);
  const answer = useAnswerPoll(token);
  const [view, setView] = useState<'answer' | 'result'>(
    poll.myAnswer || (poll.manage && poll.answerCount > 0) ? 'result' : 'answer'
  );
  const [isFromResult, setFromResult] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const isOpen = poll.status === 'open';
  const shownView = isOpen ? view : 'result';

  // The button that was pressed is gone: go on at the top of what is there now.
  const lastView = useRef(shownView);
  useEffect(() => {
    if (lastView.current === shownView) return;
    lastView.current = shownView;
    content.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [shownView]);

  const until = isOpen && poll.closesOn;
  const hasFacts = !poll.manage || Boolean(poll.location) || Boolean(until);
  const hasDetails = hasFacts || Boolean(poll.description);

  return (
    <>
      <PollHeader poll={poll} token={token} />
      <div className="mt-4 flex flex-col gap-6">
        {hasDetails && (
          <div className="flex flex-col gap-3">
            {hasFacts && (
              <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
                {!poll.manage && <Detail Icon={PiUser}>{`Von ${poll.ownerName}`}</Detail>}
                {poll.location && <Detail Icon={PiMapPin}>{poll.location}</Detail>}
                {until && (
                  <Detail Icon={PiClock}>{`Antworten bis ${formatPollDay(until, locale)}`}</Detail>
                )}
              </ul>
            )}
            {poll.description && (
              <p className="m-0 max-w-[720px] break-words whitespace-pre-wrap">
                {poll.description}
              </p>
            )}
          </div>
        )}
        {/* Closed while someone was answering: the bar with the error is gone. */}
        {!isOpen && answer.error && <ErrorText>{messageOf(answer.error)}</ErrorText>}

        <div ref={content} tabIndex={-1} className="outline-none">
          {shownView === 'answer' ? (
            <>
              <h2 className="sr-only">Deine Antwort</h2>
              <AnswerView
                poll={poll}
                token={token}
                hasDetails={hasDetails}
                answer={answer}
                onSaved={() => {
                  setView('result');
                  announce('Antwort gespeichert');
                }}
                onCancel={
                  isFromResult
                    ? () => {
                        answer.reset();
                        setView('result');
                      }
                    : null
                }
              />
            </>
          ) : (
            <ResultView
              poll={poll}
              token={token}
              onAnswer={
                isOpen
                  ? () => {
                      setFromResult(true);
                      setView('answer');
                    }
                  : null
              }
            />
          )}
        </div>

        <footer className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <span>Die Umfrage wird am {formatPollDay(poll.deletedAfter, locale)} gelöscht.</span>
          {/* The app's viewer has its own title and close button. */}
          {!isEmbedded() && (
            <Link to="/" className="text-primary-700 dark:text-primary-200">
              {productText(`${SCHEDULE_POLL_COPY.name} im Grünerator`)}
            </Link>
          )}
        </footer>
      </div>
    </>
  );
}

function Notice({ title, text, action }: { title: string; text: string; action: ReactNode }) {
  return (
    <div className="mx-auto mt-2xl flex max-w-[480px] flex-col items-center gap-3 text-center">
      <h1 className="m-0 text-xl font-bold">{title}</h1>
      <p className="m-0 mb-2">{text}</p>
      {action}
    </div>
  );
}

function PollBody({ token }: { token: string }) {
  const { data: poll, error, isPending, refetch } = usePoll(token);
  if (isPending) {
    return (
      <div role="status" className="pt-8">
        <span className="sr-only">Umfrage wird geladen …</span>
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="mt-3 h-5 w-1/2" />
        <Skeleton className="mt-8 h-72 w-full rounded-widget" />
      </div>
    );
  }
  // After a failed refetch the poll we have is still worth showing, unless it is gone.
  const status = error instanceof ApiError ? error.status : null;
  if (status === 401) {
    return (
      <Notice
        title="Anmeldung nötig"
        text="Auf diese Umfrage können nur Menschen mit einem Konto antworten."
        action={
          <button
            type="button"
            className={primaryButton}
            onClick={() => (window.location.href = buildLoginUrl(pollPath(token)))}
          >
            Anmelden
          </button>
        }
      />
    );
  }
  if (status === 404) {
    return (
      <Notice title="Nicht verfügbar" text="Diese Umfrage gibt es nicht (mehr)." action={null} />
    );
  }
  if (!poll) {
    return (
      <Notice
        title="Das hat nicht geklappt"
        text={messageOf(error)}
        action={
          <Button variant="brand-outline" className={quietButton} onClick={() => void refetch()}>
            Nochmal versuchen
          </Button>
        }
      />
    );
  }
  return <LoadedPoll poll={poll} token={token} />;
}

/** Target of the link `/termine/<token>`; works without a session if the poll allows it. */
export default function PollPage() {
  const { token = '' } = useParams<{ token: string }>();
  return (
    <ConfirmDialogProvider>
      {/* `clip`, not `hidden`: the bar and the header must keep sticking to the window. */}
      <div className="page-surface min-h-dvh overflow-x-clip bg-background px-[clamp(16px,3vw,32px)] pb-8 text-widget">
        <div className="mx-auto w-full max-w-[1184px]">
          <PollBody key={token} token={token} />
        </div>
      </div>
    </ConfirmDialogProvider>
  );
}
