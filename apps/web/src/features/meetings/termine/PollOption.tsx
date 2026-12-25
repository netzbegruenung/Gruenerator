import {
  type SchedulePollAnswer,
  type SchedulePollOption,
  type SchedulePollVote,
} from '@gruenerator/contracts';
import { formatPollSlot } from '@gruenerator/shared/utils';
import { Button, ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';

import { useAuthStore } from '../../../stores/authStore';

const VOTES = [
  { vote: 'yes', label: 'Ja', heading: 'Können' },
  { vote: 'maybe', label: 'Zur Not', heading: 'Zur Not' },
  { vote: 'no', label: 'Nein', heading: 'Können nicht' },
] as const satisfies readonly { vote: SchedulePollVote; label: string; heading: string }[];

const summary = ({ yes, maybe, no }: SchedulePollOption): string =>
  [
    yes > 0 && `${yes} ${yes === 1 ? 'kann' : 'können'}`,
    maybe > 0 && `${maybe} zur Not`,
    no > 0 && `${no} nicht`,
  ]
    .filter(Boolean)
    .join(', ') || 'Noch keine Antworten';

/** One proposed date: how it stands, my answer, and for the owner the decision. */
export function PollOption({
  option,
  answers,
  vote,
  isOpen,
  onVote,
  onDecide,
}: {
  option: SchedulePollOption;
  /** Null for guests, who see no names. */
  answers: SchedulePollAnswer[] | null;
  vote: SchedulePollVote | null;
  isOpen: boolean;
  onVote: (vote: SchedulePollVote | null) => void;
  /** Only for the owner. */
  onDecide: (() => void) | null;
}) {
  const locale = useAuthStore((s) => s.locale);
  const when = formatPollSlot(option, locale);
  const named = VOTES.map(({ vote: kind, heading }) => ({
    heading,
    names: (answers ?? []).filter((a) => a.votes[option.id] === kind).map((a) => a.name),
  })).filter(({ names }) => names.length > 0);
  const badge = option.isChosen ? 'Termin steht' : option.isBest ? 'Passt am besten' : null;

  return (
    <li className="border-0 border-b border-solid border-grey-200 py-4 dark:border-grey-700">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <strong className="text-lg max-md:text-[17px]">{when}</strong>
        {badge && (
          <strong className="text-sm text-primary-700 dark:text-primary-200">{badge}</strong>
        )}
      </div>
      <p className="m-0 text-muted-foreground">{summary(option)}</p>
      {(isOpen || onDecide) && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          {isOpen && (
            <ToggleGroup
              type="single"
              variant="outline"
              aria-label={`Deine Antwort für ${when}`}
              value={vote ?? ''}
              onValueChange={(value) =>
                onVote(VOTES.find((entry) => entry.vote === value)?.vote ?? null)
              }
            >
              {VOTES.map(({ vote: kind, label }) => (
                <ToggleGroupItem key={kind} value={kind} className="h-11 px-4 text-base">
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          {onDecide && (
            <Button
              type="button"
              variant="outline"
              className="ml-auto h-11"
              aria-label={`${when} festlegen`}
              onClick={onDecide}
            >
              Festlegen
            </Button>
          )}
        </div>
      )}
      {named.length > 0 && (
        <details className="mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-primary-700 dark:text-primary-200">
            Wer kann?
          </summary>
          {named.map(({ heading, names }) => (
            <p key={heading} className="m-0 text-sm">
              <strong>{heading}:</strong> {names.join(', ')}
            </p>
          ))}
        </details>
      )}
    </li>
  );
}
