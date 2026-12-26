import {
  SCHEDULE_POLL_NAME_MAX,
  type SchedulePoll,
  type SchedulePollOption,
  type SchedulePollVote,
  type SchedulePollVotes,
} from '@gruenerator/contracts';
import { ApiError } from '@gruenerator/shared/api';
import { useMediaQuery } from '@gruenerator/shared/hooks';
import { postToNativeHost } from '@gruenerator/shared/platform';
import { bestPollOption, formatPollDay, formatPollSlot } from '@gruenerator/shared/utils';
import {
  Button,
  cn,
  ConfirmDialogProvider,
  Input,
  Skeleton,
  StatusBanner,
  toast,
  ToggleGroup,
  ToggleGroupItem,
  useConfirm,
  WidgetNote,
} from '@gruenerator/ui';
import { memo, type ReactNode, useId, useRef, useState } from 'react';
import { PiDotsThree } from 'react-icons/pi';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { ActionMenu, type MenuAction, toBarActions } from '../../../components/common/ActionMenu';
import { useDocumentTitle } from '../../../components/hooks/useDocumentTitle';
import { productText } from '../../../config/product';
import { hasNativeEditorBar, useNativeEditorBar } from '../../../hooks/useNativeEditorBar';
import { useAuthStore } from '../../../stores/authStore';
import { buildLoginUrl } from '../../../utils/authRedirect';
import { isEmbedded } from '../../../utils/platform';
import { primaryButton, quietButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { messageOf } from '../useMeetings';

import { DecisionBanner } from './DecisionBanner';
import { ManageAnswersDialog } from './ManageAnswersDialog';
import { editPollPath, pollPath, POLLS_PATH } from './paths';
import { PollCards } from './PollCards';
import { PollTable } from './PollTable';
import { isSameVotes, withMyVotes } from './pollVotes';
import { SaveBar } from './SaveBar';
import { SharePollDialog } from './SharePollDialog';
import { clearOfBar, field, segment, segments, textButton } from './styles';
import { type PollChange, useAnswerPoll, useChangePoll, usePoll } from './usePolls';
import { VoteLegend } from './VoteButtons';

type Manage = NonNullable<SchedulePoll['manage']>;

const showError = (error: Error) => toast.error(messageOf(error));

/** Changing the title is part of „Bearbeiten“, not of the app's bar. */
const onRename = () => {};

/** For who only answers: the app's bar shows the title, and nothing to do. */
function TitleInAppBar({ title }: { title: string }) {
  useNativeEditorBar({ title, canEdit: false, onRename });
  return null;
}

/** Memoized: nothing here depends on the answer someone is choosing below. */
const OwnerActions = memo(function OwnerActions({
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
  const [isManaging, setManaging] = useState(false);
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
      {
        // In the app the page is a screen of its own: close it instead of showing the web's list.
        onSuccess: () =>
          isEmbedded() ? postToNativeHost({ type: 'CLOSE' }) : void navigate(POLLS_PATH),
        onError: showError,
      }
    );
  };
  const removeAnswer = async (who: { id: string; name: string }) => {
    const confirmed = await confirm({
      title: 'Antwort entfernen?',
      description: `Die Antwort von ${who.name} wird endgültig gelöscht.`,
      confirmLabel: 'Entfernen',
    });
    if (confirmed)
      change.mutate({ kind: 'removeAnswer', answerId: who.id }, { onError: showError });
  };

  const actions: MenuAction[] = [
    { label: 'Bearbeiten', run: () => void navigate(editPollPath(token)) },
    ...(poll.answerCount > 0
      ? [{ label: 'Antworten verwalten', run: () => setManaging(true), opensDialog: true } as const]
      : []),
    { label: 'Löschen', run: () => void handleDelete(), opensDialog: true },
  ];
  const isInAppBar = useNativeEditorBar({
    title: poll.title,
    canEdit: false,
    onRename,
    onShare: () => setShareOpen(true),
    actions: toBarActions(actions),
  });

  return (
    <>
      {!isInAppBar && (
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="brand-outline"
            className={quietButton}
            onClick={() => setShareOpen(true)}
          >
            Teilen
          </Button>
          <ActionMenu actions={actions}>
            <Button variant="ghost" size="icon" className="size-11 rounded-full" aria-label="Mehr">
              <PiDotsThree aria-hidden className="size-7" />
            </Button>
          </ActionMenu>
        </div>
      )}
      {params.has('teilen') && (
        <SharePollDialog
          poll={poll}
          manage={manage}
          token={token}
          onClose={() => setShareOpen(false)}
        />
      )}
      {isManaging && poll.answers && (
        <ManageAnswersDialog
          answers={poll.answers}
          onRemove={(who) => void removeAnswer(who)}
          onClose={() => setManaging(false)}
        />
      )}
    </>
  );
});

function LoadedPoll({ poll, token }: { poll: SchedulePoll; token: string }) {
  useDocumentTitle(poll.title);
  const id = useId();
  const locale = useAuthStore((s) => s.locale);
  const isWide = useMediaQuery('(min-width: 760px)');
  const confirm = useConfirm();
  const answer = useAnswerPoll(token);
  // Only the owner's page shows what calls it.
  const change = useChangePoll(poll.manage?.id ?? '');
  const nameField = useRef<HTMLInputElement>(null);
  // Null until the person changes something, so a fresh answer from the server shows.
  const [draft, setDraft] = useState<SchedulePollVotes | null>(null);
  // The field keeps the name itself, so typing it does not render every date again.
  const [isNameChanged, setNameChanged] = useState(false);
  const [isNameMissing, setNameMissing] = useState(false);
  const [view, setView] = useState<'result' | 'answer'>(poll.answerCount > 0 ? 'result' : 'answer');

  const isOpen = poll.status === 'open';
  const isGuest = poll.viewer === 'guest';
  const isTable = poll.answers !== null && isWide;
  const savedVotes = poll.myAnswer?.votes ?? {};
  // Without dates that were removed meanwhile, which the server would refuse.
  const votes = Object.fromEntries(
    Object.entries((isOpen && draft) || savedVotes).filter(([optionId]) =>
      poll.options.some((option) => option.id === optionId)
    )
  );
  const savedName = (isGuest && poll.myAnswer?.name) || '';
  const answered = Object.keys(votes).length;
  const hasChanged = !isSameVotes(votes, savedVotes) || isNameChanged;

  const options = withMyVotes(poll, votes);
  const chosen = options.find((option) => option.isChosen);
  const best = isGuest ? null : bestPollOption(options);
  const highlight = chosen
    ? { id: chosen.id, label: 'Termin steht' }
    : best && { id: best.id, label: 'Passt am besten' };

  const run = (what: PollChange) => change.mutate(what, { onError: showError });
  const decide = async (option: SchedulePollOption) => {
    const confirmed = await confirm({
      title: 'Termin festlegen?',
      description: `${formatPollSlot(option, locale)}. Alle mit Konto, die geantwortet haben, bekommen eine Nachricht. Danach sind keine Antworten mehr möglich.`,
      confirmLabel: 'Festlegen',
      variant: 'default',
    });
    if (confirmed) run({ kind: 'decide', optionId: option.id });
  };

  const onVote = (optionId: string, vote: SchedulePollVote | null) => {
    const { [optionId]: _before, ...rest } = votes;
    setDraft(vote ? { ...rest, [optionId]: vote } : rest);
  };
  const onDecide =
    poll.manage && !chosen ? (option: SchedulePollOption) => void decide(option) : null;
  const canSwitch = poll.manage !== null && isOpen && !isTable;
  const cardView = canSwitch ? view : poll.manage ? 'result' : 'answer';
  const isAnswering = isOpen && (isTable || cardView === 'answer');

  return (
    <>
      <header className="mb-6 flex items-start gap-3 max-md:flex-col max-md:gap-4">
        <div className="min-w-0 flex-1">
          <h1
            className={
              hasNativeEditorBar()
                ? 'sr-only'
                : 'm-0 text-[28px] leading-tight font-bold text-foreground-heading break-words'
            }
          >
            {poll.title}
          </h1>
          <p className="m-0 mt-1 break-words text-muted-foreground">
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
        {poll.manage ? (
          <OwnerActions poll={poll} manage={poll.manage} token={token} />
        ) : (
          <TitleInAppBar title={poll.title} />
        )}
      </header>

      {chosen && (
        <DecisionBanner
          poll={poll}
          chosen={chosen}
          token={token}
          onReopen={poll.manage && (() => run({ kind: 'decide', optionId: null }))}
        />
      )}
      {poll.status === 'closed' && (
        <StatusBanner variant="info" className="mb-4">
          Die Frist ist vorbei. Antworten sind nicht mehr möglich.
          {poll.manage && ' Unter „Bearbeiten“ kannst du sie verlängern.'}
        </StatusBanner>
      )}
      {/* Closed while someone was answering: the bar with the error is gone. */}
      {!isOpen && answer.error && <ErrorText className="mb-4">{messageOf(answer.error)}</ErrorText>}

      <form
        noValidate
        className={clearOfBar}
        onSubmit={(event) => {
          event.preventDefault();
          const guestName = nameField.current?.value.trim();
          if (isGuest && !guestName) {
            setNameMissing(true);
            nameField.current?.focus();
            return;
          }
          answer.mutate(
            { votes, ...(isGuest && { name: guestName }) },
            {
              onSuccess: () => {
                setDraft(null);
                setNameChanged(false);
              },
            }
          );
        }}
      >
        {canSwitch && (
          <ToggleGroup
            type="single"
            spacing={1}
            aria-label="Ansicht"
            value={view}
            onValueChange={(value) => {
              if (value === 'result' || value === 'answer') setView(value);
            }}
            className={`${segments} mb-4 w-full`}
          >
            <ToggleGroupItem value="result" className={segment}>
              Ergebnis
            </ToggleGroupItem>
            <ToggleGroupItem value="answer" className={segment}>
              Meine Antwort
            </ToggleGroupItem>
          </ToggleGroup>
        )}

        {isTable && poll.answers ? (
          <>
            <VoteLegend />
            <div className="mt-4">
              <PollTable
                options={options}
                answers={poll.answers}
                votes={votes}
                highlight={highlight}
                isOpen={isOpen}
                onVote={onVote}
                onDecide={onDecide}
              />
            </div>
          </>
        ) : (
          <PollCards
            options={options}
            answers={poll.answers}
            votes={votes}
            highlight={highlight}
            view={cardView}
            isOpen={isOpen}
            onVote={onVote}
            onDecide={onDecide}
          />
        )}
        {onDecide && (isTable || cardView === 'result') && (
          <WidgetNote className="mt-4">
            Beim Festlegen werden alle mit Konto benachrichtigt, die geantwortet haben. Danach kann
            niemand mehr antworten.
          </WidgetNote>
        )}

        {isAnswering && isGuest && (
          <div className="mt-6 flex flex-col gap-1.5">
            <label htmlFor={`${id}name`}>Dein Name</label>
            <Input
              id={`${id}name`}
              ref={nameField}
              defaultValue={savedName}
              maxLength={SCHEDULE_POLL_NAME_MAX}
              autoComplete="name"
              aria-invalid={isNameMissing}
              aria-describedby={`${id}hint`}
              onChange={(event) => {
                setNameChanged(event.target.value.trim() !== savedName);
                setNameMissing(false);
              }}
              className={field}
            />
            <div id={`${id}hint`}>
              {isNameMissing && <ErrorText>Trag noch deinen Namen ein.</ErrorText>}
              <span className="text-sm text-muted-foreground">
                Deinen Namen sehen {poll.ownerName} und alle, die mit einem Konto antworten. Ändern
                kannst du deine Antwort nur in diesem Browser.
              </span>
            </div>
          </div>
        )}
        {isAnswering && poll.myAnswer && (
          <button
            type="button"
            className={`${textButton} mt-3 -ml-3`}
            disabled={answer.isPending}
            onClick={() =>
              answer.mutate(null, {
                onSuccess: () => {
                  setDraft(null);
                  setNameChanged(false);
                  if (nameField.current) nameField.current.value = '';
                },
              })
            }
          >
            Antwort zurückziehen
          </button>
        )}
        {isOpen && (!poll.manage || hasChanged || answer.isSuccess || answer.isError) && (
          <SaveBar
            submitLabel="Antwort speichern"
            isSaving={answer.isPending}
            isDisabled={answered === 0 || !hasChanged}
            error={answer.error && messageOf(answer.error)}
          >
            {answered === 0
              ? 'Wann kannst du?'
              : !hasChanged
                ? 'Gespeichert'
                : answered === options.length
                  ? 'Alle beantwortet'
                  : `${answered} von ${options.length} beantwortet`}
          </SaveBar>
        )}
      </form>

      <WidgetNote className="mt-8">
        Diese Umfrage bleibt bis {formatPollDay(poll.deletedAfter, locale)} und wird dann gelöscht.
      </WidgetNote>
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
      <div role="status">
        <span className="sr-only">Terminumfrage wird geladen …</span>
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
        text="Auf diese Terminumfrage können nur Menschen mit einem Konto antworten."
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
  // Guests get cards, people with an account a table that wants the width.
  const isGuest = usePoll(token).data?.viewer === 'guest';
  return (
    <ConfirmDialogProvider>
      {/* 15px like the project page, on purpose for the table and the cards as well. */}
      <div className="page-surface min-h-dvh bg-background text-widget px-md pt-lg pb-2xl md:px-lg">
        <div className={cn('mx-auto w-full', isGuest ? 'max-w-[720px]' : 'max-w-[1000px]')}>
          {/* The app's viewer has its own title and close button. */}
          {!isEmbedded() && (
            <Link
              to="/"
              className="mb-6 inline-block text-sm text-primary-700 dark:text-primary-200"
            >
              {productText('Terminumfrage im Grünerator')}
            </Link>
          )}
          <PollBody key={token} token={token} />
        </div>
      </div>
    </ConfirmDialogProvider>
  );
}
