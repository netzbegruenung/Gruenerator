import {
  SCHEDULE_POLL_NAME_MAX,
  type SchedulePoll,
  type SchedulePollVotes,
} from '@gruenerator/contracts';
import { ApiError } from '@gruenerator/shared/api';
import { formatPollDay, formatPollSlot, pollSlotToIcs } from '@gruenerator/shared/utils';
import {
  Button,
  ConfirmDialogProvider,
  Input,
  StatusBanner,
  toast,
  useConfirm,
  WidgetNote,
} from '@gruenerator/ui';
import { type ReactNode, useState } from 'react';
import { PiDotsThree } from 'react-icons/pi';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { useDocumentTitle } from '../../../components/hooks/useDocumentTitle';
import { useAuthStore } from '../../../stores/authStore';
import { buildLoginUrl } from '../../../utils/authRedirect';
import { downloadBlob } from '../../../utils/downloadFile';
import { ActionMenu } from '../components/ActionMenu';
import { primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { messageOf } from '../useMeetings';

import { editPollPath, pollPath, POLLS_PATH } from './paths';
import { PollOption } from './PollOption';
import { SharePollDialog } from './SharePollDialog';
import { type PollChange, useAnswerPoll, useChangePoll, usePoll } from './usePolls';

type Manage = NonNullable<SchedulePoll['manage']>;

const showError = (error: Error) => toast.error(messageOf(error));

function OwnerActions({
  poll,
  manage,
  token,
}: {
  poll: SchedulePoll;
  manage: Manage;
  token: string;
}) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const change = useChangePoll(manage.id);
  // In the address: a new poll opens with it, because the link is what comes next.
  const [params, setParams] = useSearchParams();
  const setShareOpen = (isOpen: boolean) =>
    setParams(isOpen ? { teilen: '1' } : {}, { replace: true });

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Terminumfrage löschen?',
      description: `„${poll.title}“ kommt in den Papierkorb. Der Link funktioniert dann nicht mehr.`,
    });
    if (!confirmed) return;
    change.mutate(
      { kind: 'remove' },
      { onSuccess: () => void navigate(POLLS_PATH), onError: showError }
    );
  };

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button variant="brand-outline" className="h-11" onClick={() => setShareOpen(true)}>
        Teilen
      </Button>
      <ActionMenu
        actions={[
          { label: 'Bearbeiten', run: () => void navigate(editPollPath(token)) },
          { label: 'Löschen', run: () => void handleDelete(), opensDialog: true },
        ]}
      >
        <Button variant="ghost" size="icon" className="size-11 rounded-full" aria-label="Mehr">
          <PiDotsThree aria-hidden className="size-7" />
        </Button>
      </ActionMenu>
      {params.has('teilen') && (
        <SharePollDialog
          poll={poll}
          manage={manage}
          token={token}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}

function Decision({
  poll,
  token,
  onReopen,
}: {
  poll: SchedulePoll;
  token: string;
  onReopen: (() => void) | null;
}) {
  const locale = useAuthStore((s) => s.locale);
  const chosen = poll.options.find((option) => option.isChosen);
  if (!chosen) return null;
  const save = () => {
    const ics = pollSlotToIcs({
      ...chosen,
      uid: chosen.id,
      title: poll.title,
      location: poll.location,
      url: new URL(pollPath(token), window.location.origin).href,
    });
    downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'termin.ics').catch(
      showError
    );
  };
  return (
    <StatusBanner variant="success" className="mb-4 text-base">
      <strong className="block">Termin steht: {formatPollSlot(chosen, locale)}</strong>
      <span className="mt-2 flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" onClick={save}>
          In Kalender speichern
        </Button>
        {onReopen && (
          <Button variant="ghost" className="h-11" onClick={onReopen}>
            Wieder öffnen
          </Button>
        )}
      </span>
    </StatusBanner>
  );
}

function AnswerList({
  answers,
  onRemove,
}: {
  answers: NonNullable<SchedulePoll['answers']>;
  onRemove: (answer: { id: string; name: string }) => void;
}) {
  if (answers.length === 0) return null;
  return (
    <details className="mt-4">
      <summary className="flex min-h-11 cursor-pointer items-center">
        Antworten verwalten ({answers.length})
      </summary>
      <ul className="m-0 list-none p-0">
        {answers.map((answer) => (
          <li key={answer.id} className="flex min-h-11 items-center gap-sm">
            <span className="min-w-0 flex-1 truncate">
              {answer.name}
              {answer.isGuest && ' (Gast)'}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11"
              aria-label={`Antwort von ${answer.name} entfernen`}
              onClick={() => onRemove(answer)}
            >
              Entfernen
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function LoadedPoll({ poll, token }: { poll: SchedulePoll; token: string }) {
  useDocumentTitle(poll.title);
  const locale = useAuthStore((s) => s.locale);
  const confirm = useConfirm();
  const answer = useAnswerPoll(token);
  // Only the owner's page shows what calls it.
  const change = useChangePoll(poll.manage?.id ?? '');
  // Null until the person changes something, so a fresh answer from the server shows.
  const [draft, setDraft] = useState<SchedulePollVotes | null>(null);
  const [name, setName] = useState<string | null>(null);
  // Without dates that were removed meanwhile, which the server would refuse.
  const votes = Object.fromEntries(
    Object.entries(draft ?? poll.myAnswer?.votes ?? {}).filter(([optionId]) =>
      poll.options.some((option) => option.id === optionId)
    )
  );
  const isGuest = poll.viewer === 'guest';
  const guestName = name ?? (isGuest ? poll.myAnswer?.name : null) ?? '';
  const isOpen = poll.status === 'open';
  const run = (what: PollChange) => change.mutate(what, { onError: showError });

  const decide = async (optionId: string, when: string) => {
    const confirmed = await confirm({
      title: 'Termin festlegen?',
      description: `${when}. Alle mit Konto, die geantwortet haben, bekommen eine Nachricht. Danach sind keine Antworten mehr möglich.`,
      confirmLabel: 'Festlegen',
      variant: 'default',
    });
    if (confirmed) run({ kind: 'decide', optionId });
  };
  const removeAnswer = async ({ id, name: who }: { id: string; name: string }) => {
    const confirmed = await confirm({
      title: 'Antwort entfernen?',
      description: `Die Antwort von ${who} wird endgültig gelöscht.`,
      confirmLabel: 'Entfernen',
    });
    if (confirmed) run({ kind: 'removeAnswer', answerId: id });
  };

  return (
    <>
      <header className="mb-4 flex items-start gap-3 max-md:flex-col">
        <div className="min-w-0 flex-1">
          <h1 className="m-0 text-[32px] leading-tight font-bold break-words max-md:text-[28px]">
            {poll.title}
          </h1>
          <p className="m-0 mt-1 text-muted-foreground">
            {[
              `Von ${poll.ownerName}`,
              poll.location,
              isOpen && poll.closesOn && `Antworten bis ${formatPollDay(poll.closesOn, locale)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {poll.description && (
            <p className="m-0 mt-3 break-words whitespace-pre-wrap">{poll.description}</p>
          )}
        </div>
        {poll.manage && <OwnerActions poll={poll} manage={poll.manage} token={token} />}
      </header>

      <Decision
        poll={poll}
        token={token}
        onReopen={poll.manage && (() => run({ kind: 'decide', optionId: null }))}
      />
      {poll.status === 'closed' && (
        <StatusBanner variant="info" className="mb-4">
          Die Frist ist vorbei. Antworten sind nicht mehr möglich.
          {poll.manage && ' Unter „Bearbeiten“ kannst du sie verlängern.'}
        </StatusBanner>
      )}

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          answer.mutate(
            { votes, ...(isGuest && { name: guestName.trim() }) },
            {
              onSuccess: () => {
                setDraft(null);
                toast.success('Antwort gespeichert');
              },
            }
          );
        }}
      >
        <ul className="m-0 list-none p-0">
          {poll.options.map((option) => (
            <PollOption
              key={option.id}
              option={option}
              answers={poll.answers}
              vote={votes[option.id] ?? null}
              isOpen={isOpen}
              onVote={(vote) => {
                const { [option.id]: _before, ...rest } = votes;
                setDraft(vote ? { ...rest, [option.id]: vote } : rest);
              }}
              onDecide={
                poll.manage && poll.status !== 'decided'
                  ? () => void decide(option.id, formatPollSlot(option, locale))
                  : null
              }
            />
          ))}
        </ul>

        {isOpen && (
          <div className="mt-5 flex flex-col gap-4">
            {isGuest && (
              <label className="flex flex-col gap-1">
                Dein Name
                <Input
                  value={guestName}
                  maxLength={SCHEDULE_POLL_NAME_MAX}
                  autoComplete="name"
                  onChange={(event) => setName(event.target.value)}
                  className="h-11 max-w-sm text-base"
                />
                <span className="text-sm text-muted-foreground">
                  Deinen Namen sehen {poll.ownerName} und alle, die mit einem Konto antworten.
                  Ändern kannst du deine Antwort nur in diesem Browser.
                </span>
              </label>
            )}
            {answer.error && <ErrorText>{messageOf(answer.error)}</ErrorText>}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {poll.myAnswer && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-12"
                  disabled={answer.isPending}
                  onClick={() => answer.mutate(null, { onSuccess: () => setDraft(null) })}
                >
                  Antwort zurückziehen
                </Button>
              )}
              <button
                type="submit"
                className={primaryButton}
                disabled={
                  answer.isPending ||
                  Object.keys(votes).length === 0 ||
                  (isGuest && !guestName.trim())
                }
              >
                {poll.myAnswer ? 'Antwort ändern' : 'Antwort speichern'}
              </button>
            </div>
          </div>
        )}
      </form>

      {poll.manage && poll.answers && (
        <AnswerList answers={poll.answers} onRemove={(who) => void removeAnswer(who)} />
      )}
      <WidgetNote className="mt-8">
        Diese Umfrage bleibt bis {formatPollDay(poll.deletedAfter, locale)} und wird dann gelöscht.
      </WidgetNote>
    </>
  );
}

function Notice({ title, text, action }: { title: string; text: string; action: ReactNode }) {
  return (
    <div className="mx-auto mt-3xl flex max-w-[480px] flex-col items-center gap-3 text-center">
      <h1 className="m-0 text-xl font-bold">{title}</h1>
      <p className="m-0 mb-2">{text}</p>
      {action}
    </div>
  );
}

function PollBody({ token }: { token: string }) {
  const { data: poll, error, isPending, refetch } = usePoll(token);
  if (isPending) return <WidgetNote>Terminumfrage wird geladen …</WidgetNote>;
  // After a failed refetch the poll we have is still worth showing, unless it is gone.
  const status = error instanceof ApiError ? error.status : null;
  if (status === 401) {
    return (
      <Notice
        title="Anmeldung nötig"
        text="Auf diese Terminumfrage können nur Menschen mit einem Konto antworten."
        action={
          <Button
            variant="brand"
            size="brand"
            onClick={() => (window.location.href = buildLoginUrl(pollPath(token)))}
          >
            Anmelden
          </Button>
        }
      />
    );
  }
  if (status === 404) {
    return (
      <Notice
        title="Nicht verfügbar"
        text="Diese Terminumfrage gibt es nicht (mehr)."
        action={null}
      />
    );
  }
  if (!poll) {
    return (
      <Notice
        title="Das hat nicht geklappt"
        text={messageOf(error)}
        action={
          <Button variant="outline" onClick={() => void refetch()}>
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
      <div className="page-surface min-h-dvh bg-background px-md pt-lg pb-2xl md:px-lg">
        <main className="mx-auto w-full max-w-[720px]">
          <Link to="/" className="mb-6 inline-block text-sm text-primary-700 dark:text-primary-200">
            Terminumfrage im Grünerator
          </Link>
          <PollBody key={token} token={token} />
        </main>
      </div>
    </ConfirmDialogProvider>
  );
}
