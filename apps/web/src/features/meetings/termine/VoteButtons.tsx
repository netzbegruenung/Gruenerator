import { type SchedulePollVote } from '@gruenerator/contracts';
import { cn, ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';
import { memo } from 'react';
import { PiCheckBold, PiTildeBold, PiXBold } from 'react-icons/pi';

import { voteLabel, VOTES } from './pollVotes';

const LOOK = {
  yes: {
    Icon: PiCheckBold,
    chosen:
      'data-[state=on]:bg-primary-600 data-[state=on]:text-white dark:data-[state=on]:bg-primary-600 dark:data-[state=on]:text-white',
    mark: 'bg-primary-200 text-primary-900',
  },
  maybe: {
    Icon: PiTildeBold,
    chosen: 'data-[state=on]:bg-vote-maybe data-[state=on]:text-black',
    mark: 'bg-vote-maybe-soft text-foreground',
  },
  no: {
    Icon: PiXBold,
    chosen:
      'data-[state=on]:bg-grey-700 data-[state=on]:text-white dark:data-[state=on]:bg-grey-300 dark:data-[state=on]:text-black',
    mark: 'text-muted-foreground',
  },
} as const;

/** Ja, Zur Not, Nein for one date. Choosing the same again takes it back. */
export function VoteButtons({
  when,
  vote,
  isCompact = false,
  onVote,
}: {
  when: string;
  vote: SchedulePollVote | null;
  /** Only the signs, for the table. */
  isCompact?: boolean;
  onVote: (vote: SchedulePollVote | null) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      spacing={1}
      aria-label={`Deine Antwort für ${when}`}
      value={vote ?? ''}
      onValueChange={(value) => onVote(VOTES.find((entry) => entry.vote === value)?.vote ?? null)}
      className={cn(
        'rounded-full border border-solid border-grey-300 bg-background p-0.5 dark:border-grey-600',
        !isCompact && 'w-full'
      )}
    >
      {VOTES.map(({ vote: kind, label }) => {
        const { Icon, chosen } = LOOK[kind];
        return (
          <ToggleGroupItem
            key={kind}
            value={kind}
            aria-label={label}
            title={isCompact ? label : undefined}
            className={cn(
              'rounded-full text-foreground hover:text-foreground data-[state=on]:font-bold data-[state=on]:inset-ring-0',
              isCompact
                ? 'size-11 min-w-0 p-0'
                : 'h-12 min-w-0 flex-1 px-2 text-base max-[359px]:text-sm',
              chosen
            )}
          >
            <Icon aria-hidden />
            {!isCompact && label}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}

/** An answer that cannot be changed here. */
export const VoteMark = memo(function VoteMark({ vote }: { vote: SchedulePollVote | null }) {
  if (!vote) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden>–</span>
        <span className="sr-only">{voteLabel(null)}</span>
      </span>
    );
  }
  const { Icon, mark } = LOOK[vote];
  return (
    <span className={cn('inline-grid size-8 place-items-center rounded-full', mark)}>
      <Icon aria-hidden className="size-4" />
      <span className="sr-only">{voteLabel(vote)}</span>
    </span>
  );
});

export function VoteLegend() {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-sm">
      {VOTES.map(({ vote, label }) => {
        const { Icon, mark } = LOOK[vote];
        return (
          <li key={vote} className="flex items-center gap-2">
            <span aria-hidden className={cn('grid size-6 place-items-center rounded-full', mark)}>
              <Icon className="size-3" />
            </span>
            {label}
          </li>
        );
      })}
    </ul>
  );
}
