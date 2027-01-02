import { type SchedulePoll, type SchedulePollOption } from '@gruenerator/contracts';
import { bestPollOptions, formatPollSlot, pollDayParts } from '@gruenerator/shared/utils';
import { announce, cn, toast } from '@gruenerator/ui';
import { useRef, useState } from 'react';

import { useAuthStore } from '../../../stores/authStore';
import { plainButton } from '../components/buttons';
import { messageOf } from '../useMeetings';

import { groupByDay, timeLabel } from './pollDays';
import { countText, whoText } from './pollVotes';
import { ResultCard } from './ResultCard';
import { type PollChange, useChangePoll } from './usePolls';

/** Up to this many answers each has a segment of its own. */
const SEGMENTS_MAX = 10;

/** Who can, as a picture of the numbers next to it. */
function Bar({ option, answerCount }: { option: SchedulePollOption; answerCount: number }) {
  const rest = Math.max(0, answerCount - option.yes - option.maybe);
  const parts = [
    { key: 'yes', count: option.yes, color: 'bg-primary-500' },
    { key: 'maybe', count: option.maybe, color: 'bg-vote-maybe' },
    {
      key: 'rest',
      count: rest || Number(answerCount === 0),
      color: 'bg-grey-200 dark:bg-grey-600',
    },
  ];
  return (
    <span aria-hidden className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full">
      {parts.flatMap(({ key, count, color }) =>
        answerCount > SEGMENTS_MAX
          ? count > 0
            ? [<span key={key} className={color} style={{ flex: count }} />]
            : []
          : Array.from({ length: count }, (_, i) => (
              <span key={`${key}${i}`} className={cn('flex-1', color)} />
            ))
      )}
    </span>
  );
}

/** Who can when: one date in full, and below it all of them. */
export function ResultView({
  poll,
  token,
  onAnswer,
}: {
  poll: SchedulePoll;
  token: string;
  /** Null once nobody can answer any more. */
  onAnswer: (() => void) | null;
}) {
  const locale = useAuthStore((s) => s.locale);
  // Only the owner's page shows what calls it.
  const change = useChangePoll(poll.manage?.id ?? '');
  const [pickedId, setPickedId] = useState<string | null>(null);
  const card = useRef<HTMLElement>(null);

  const isGuest = poll.viewer === 'guest';
  const chosen = poll.options.find((option) => option.isChosen);
  const best = isGuest ? [] : bestPollOptions(poll.options);
  const shown = chosen ?? poll.options.find((option) => option.id === pickedId) ?? best[0];
  const isBest = best.some((option) => option.id === shown?.id);
  const label = chosen
    ? 'Der Termin steht fest'
    : !isBest
      ? 'Ausgewählt'
      : best.length > 1
        ? `Einer von ${best.length} gleich guten Terminen`
        : 'Passt am besten';
  const canPick = !isGuest && !chosen;

  const run = (what: PollChange) =>
    change.mutate(what, {
      // The button that was pressed is gone.
      onSuccess: () => card.current?.focus({ preventScroll: true }),
      onError: (error) => toast.error(messageOf(error)),
    });
  const pick = (optionId: string) => {
    setPickedId(optionId);
    announce(whoText(poll.answers ?? [], optionId));
    // In a long list the card may be out of sight; where it is visible nothing moves.
    requestAnimationFrame(() => card.current?.scrollIntoView({ block: 'nearest' }));
  };
  // The same for the whole list, so the bars stand below each other.
  const isWide = poll.options.some((option) => option.endTime || !option.startTime);

  return (
    <div className="flex flex-col gap-6">
      {poll.status === 'closed' && (
        <p className="m-0 rounded-xl bg-grey-100 p-4 dark:bg-grey-800">
          <strong>Die Frist ist vorbei.</strong>{' '}
          {poll.manage
            ? 'Unter „Bearbeiten“ kannst du sie verlängern.'
            : 'Antworten sind nicht mehr möglich.'}
        </p>
      )}
      {shown && (
        <ResultCard
          ref={card}
          poll={poll}
          option={shown}
          label={label}
          token={token}
          isSaving={change.isPending}
          onDecide={
            poll.manage && !chosen ? () => run({ kind: 'decide', optionId: shown.id }) : null
          }
          onReopen={poll.manage && (() => run({ kind: 'decide', optionId: null }))}
        />
      )}
      {chosen && poll.manage && (
        <p className="m-0 text-muted-foreground">
          Die Umfrage ist beendet. Alle mit Konto wurden benachrichtigt.
        </p>
      )}
      {isGuest && !chosen && poll.myAnswer && (
        <section
          aria-label="Antwort gespeichert"
          className="rounded-2xl bg-primary-50 p-4 sm:p-6 dark:bg-primary-900"
        >
          <p className="m-0 text-xl font-bold">Antwort gespeichert</p>
          <p className="m-0 mt-1">Ändern kannst du sie nur in diesem Browser.</p>
        </section>
      )}

      <section aria-labelledby="poll-dates">
        <div className="mb-3 flex min-h-11 flex-wrap items-center justify-between gap-x-4">
          <h2 id="poll-dates" className="m-0 text-xl leading-snug font-bold">
            Alle Termine
          </h2>
          {onAnswer && (
            <button
              type="button"
              className={`${plainButton} -mr-3 ml-auto px-3!`}
              onClick={onAnswer}
            >
              {poll.myAnswer ? 'Meine Antwort ändern' : 'Selbst antworten'}
            </button>
          )}
        </div>
        <div className="gap-x-8 [columns:3_300px]">
          {groupByDay(poll.options).map((day) => {
            const parts = pollDayParts(day.day, locale);
            const heading = (
              <>
                {day.week && <p className="m-0 mb-1 text-muted-foreground">{day.week}</p>}
                <h3 className="m-0 mb-1 font-body text-lg leading-snug font-normal tracking-normal text-foreground">
                  {parts.weekday}{' '}
                  <strong>
                    {parts.date}. {parts.month}
                  </strong>
                </h3>
              </>
            );
            return day.parts.map((part, index) => (
              <div key={`${day.day}${part.label}`} className="break-inside-avoid pb-5">
                {index === 0 && heading}
                {part.label && (
                  <h4 className="m-0 mb-1 font-body text-widget font-normal tracking-normal text-muted-foreground">
                    {part.label}
                  </h4>
                )}
                <ul className="m-0 list-none p-0">
                  {part.options.map((option) => {
                    const isShown = option.id === shown?.id;
                    const row = cn(
                      '-mx-2 grid min-h-11 w-[calc(100%+16px)] items-center gap-3 rounded-lg border-none px-2 py-1 text-left leading-snug font-[inherit] text-widget text-foreground',
                      isWide
                        ? 'grid-cols-[92px_92px_minmax(0,1fr)]'
                        : 'grid-cols-[48px_92px_minmax(0,1fr)]',
                      isShown ? 'bg-primary-50 font-bold dark:bg-primary-900' : 'bg-transparent'
                    );
                    const content = (
                      <>
                        <span className="sr-only">{formatPollSlot(option, locale)}: </span>
                        <span aria-hidden>{timeLabel(option)}</span>
                        <Bar option={option} answerCount={poll.answerCount} />
                        <span>{countText(option)}</span>
                      </>
                    );
                    return (
                      <li key={option.id}>
                        {canPick ? (
                          <button
                            type="button"
                            aria-pressed={isShown}
                            className={cn(row, 'cursor-pointer hover:bg-hover-alt')}
                            onClick={() => pick(option.id)}
                          >
                            {content}
                          </button>
                        ) : (
                          <div className={row}>{content}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ));
          })}
        </div>
      </section>
    </div>
  );
}
