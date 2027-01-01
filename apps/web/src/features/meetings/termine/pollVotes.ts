import {
  type SchedulePollAnswer,
  type SchedulePollOption,
  type SchedulePollVote,
  type SchedulePollVotes,
} from '@gruenerator/contracts';

/** What a tile shows and says, and what the next tap makes of it. */
export const VOTES = {
  no: { label: 'Nein', next: 'yes' },
  yes: { label: 'Ja', next: 'maybe' },
  maybe: { label: 'Zur Not', next: 'no' },
} as const satisfies Record<SchedulePollVote, { label: string; next: SchedulePollVote }>;

export const GROUP_LABELS = {
  yes: 'Können',
  maybe: 'Zur Not',
  no: 'Können nicht',
} as const satisfies Record<SchedulePollVote, string>;

/**
 * An answer to every date there is: one that was not chosen is a no. Leaves out dates
 * that were removed meanwhile, which the server would refuse.
 */
export const completeVotes = (
  options: readonly SchedulePollOption[],
  votes: SchedulePollVotes
): SchedulePollVotes =>
  Object.fromEntries(options.map(({ id }) => [id, votes[id] ?? 'no'] as const));

/** Whether `votes` answers everything the way `saved` does; a date added since is a difference. */
export const isSameVotes = (votes: SchedulePollVotes, saved: SchedulePollVotes): boolean =>
  Object.entries(votes).every(([id, vote]) => saved[id] === vote);

export const countVotes = (votes: SchedulePollVotes, vote: SchedulePollVote): number =>
  Object.values(votes).filter((value) => value === vote).length;

/** „3 können, 1 zur Not“; on a narrow screen it breaks after the comma. */
export const countText = ({ yes, maybe }: SchedulePollOption): string =>
  `${yes} ${yes === 1 ? 'kann' : 'können'}${maybe > 0 ? `, ${maybe}\u00a0zur\u00a0Not` : ''}`;

export const namesFor = (
  answers: readonly SchedulePollAnswer[],
  optionId: string,
  vote: SchedulePollVote
): string =>
  answers
    .filter((answer) => answer.votes[optionId] === vote)
    .map((answer) => (answer.isMine ? 'Du' : answer.name))
    .join(', ');

/** Who can and who cannot, for the ear: „Können: Mira, Du. Zur Not: Tarik.“ */
export const whoText = (answers: readonly SchedulePollAnswer[], optionId: string): string =>
  (['yes', 'maybe', 'no'] as const)
    .map((vote) => [GROUP_LABELS[vote], namesFor(answers, optionId, vote)] as const)
    .filter(([, names]) => names)
    .map(([label, names]) => `${label}: ${names}.`)
    .join(' ');
