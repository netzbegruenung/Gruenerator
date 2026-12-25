import {
  type SchedulePoll,
  type SchedulePollOption,
  type SchedulePollVote,
  type SchedulePollVotes,
} from '@gruenerator/contracts';

export const VOTES = [
  { vote: 'yes', label: 'Ja' },
  { vote: 'maybe', label: 'Zur Not' },
  { vote: 'no', label: 'Nein' },
] as const satisfies readonly { vote: SchedulePollVote; label: string }[];

export const voteLabel = (vote: SchedulePollVote | null): string =>
  VOTES.find((entry) => entry.vote === vote)?.label ?? 'Keine Antwort';

/** The numbers as they will be once `votes` is saved. */
export function withMyVotes(
  { options, myAnswer }: Pick<SchedulePoll, 'options' | 'myAnswer'>,
  votes: SchedulePollVotes
): SchedulePollOption[] {
  return options.map((option) => {
    const saved = myAnswer?.votes[option.id];
    const count = (vote: SchedulePollVote) =>
      option[vote] - Number(saved === vote) + Number(votes[option.id] === vote);
    return { ...option, yes: count('yes'), maybe: count('maybe'), no: count('no') };
  });
}

export const isSameVotes = (a: SchedulePollVotes, b: SchedulePollVotes): boolean =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([id, vote]) => b[id] === vote);
