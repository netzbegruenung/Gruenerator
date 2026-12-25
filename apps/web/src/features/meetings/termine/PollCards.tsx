import {
  type SchedulePollAnswer,
  type SchedulePollOption,
  type SchedulePollVote,
  type SchedulePollVotes,
} from '@gruenerator/contracts';
import { formatPollSlot, pollDayParts, pollTime } from '@gruenerator/shared/utils';
import { cn } from '@gruenerator/ui';

import { useAuthStore } from '../../../stores/authStore';

import { DecideButton } from './DecideButton';
import { voteLabel, VOTES } from './pollVotes';
import { VoteButtons } from './VoteButtons';

const countText = ({ yes, maybe }: SchedulePollOption): string =>
  [`${yes} ${yes === 1 ? 'kann' : 'können'}`, maybe > 0 && `${maybe} zur Not`]
    .filter(Boolean)
    .join(', ');

const namesFor = (answers: SchedulePollAnswer[], id: string, vote: SchedulePollVote) =>
  answers
    .filter((answer) => answer.votes[id] === vote)
    .map((answer) => (answer.isMine ? 'Du' : answer.name))
    .join(', ');

/** One date per card: for guests always, for everybody else on narrow screens. */
export function PollCards({
  options,
  answers,
  votes,
  highlight,
  view,
  isOpen,
  onVote,
  onDecide,
}: {
  options: SchedulePollOption[];
  /** Null for guests, who see no names. */
  answers: SchedulePollAnswer[] | null;
  votes: SchedulePollVotes;
  /** The best date, or the fixed one. */
  highlight: { id: string; label: string } | null;
  /** `result`: who can and the decision. `answer`: what I can. */
  view: 'answer' | 'result';
  isOpen: boolean;
  onVote: (optionId: string, vote: SchedulePollVote | null) => void;
  onDecide: ((option: SchedulePollOption) => void) | null;
}) {
  const locale = useAuthStore((s) => s.locale);
  // The answers stay in order of time, so nothing jumps while someone is choosing.
  const sorted =
    view === 'result'
      ? [
          ...options.filter((option) => option.id === highlight?.id),
          ...options.filter((option) => option.id !== highlight?.id),
        ]
      : options;

  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {sorted.map((option) => {
        const when = formatPollSlot(option, locale);
        const parts = pollDayParts(option.day, locale);
        const isMarked = highlight?.id === option.id;
        const yesNames = answers && namesFor(answers, option.id, 'yes');
        return (
          <li
            key={option.id}
            className={cn(
              'rounded-widget border border-solid p-3 min-[360px]:p-4',
              isMarked
                ? 'border-primary-600 bg-primary-50 dark:border-primary-300 dark:bg-primary-900'
                : 'border-grey-200 dark:border-grey-700'
            )}
          >
            <div className="flex items-center gap-3.5">
              <span
                aria-hidden
                className="flex h-[72px] w-[60px] shrink-0 flex-col items-center justify-center rounded-xl bg-primary-50 leading-tight dark:bg-primary-900"
              >
                <span className="text-sm">{parts.weekday}</span>
                <span className="text-2xl font-bold">{parts.date}</span>
                <span className="text-sm">{parts.month}</span>
              </span>
              <div className="min-w-0 flex-1">
                {isMarked && (
                  <strong className="block text-sm text-primary-700 dark:text-primary-200">
                    {highlight.label}
                  </strong>
                )}
                <span className="sr-only">{when}</span>
                <strong aria-hidden className="block text-[17px]">
                  {pollTime(option)}
                </strong>
                <span className="block">{countText(option)}</span>
                {view === 'answer' && yesNames && (
                  <span className="block text-sm break-words text-muted-foreground">
                    {yesNames}
                  </span>
                )}
              </div>
            </div>
            {view === 'result' && answers && (
              <dl className="mt-3 mb-0 flex flex-col gap-1 empty:hidden">
                {VOTES.map(({ vote, label }) => {
                  const names = namesFor(answers, option.id, vote);
                  return (
                    names && (
                      <div key={vote} className="flex gap-3.5">
                        <dt className="w-[60px] shrink-0 font-bold">{label}</dt>
                        <dd className="m-0 min-w-0 break-words">{names}</dd>
                      </div>
                    )
                  );
                })}
              </dl>
            )}
            {view === 'answer' && (
              <div className="mt-3">
                {isOpen ? (
                  <VoteButtons
                    when={when}
                    vote={votes[option.id] ?? null}
                    onVote={(vote) => onVote(option.id, vote)}
                  />
                ) : (
                  votes[option.id] && (
                    <p className="m-0">
                      Deine Antwort: <strong>{voteLabel(votes[option.id])}</strong>
                    </p>
                  )
                )}
              </div>
            )}
            {view === 'result' && onDecide && (
              <DecideButton
                when={when}
                isBest={isMarked}
                className="mt-4 w-full"
                onClick={() => onDecide(option)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
