/** Status, ranking and what each viewer gets to see. No database in here. */
import {
  SCHEDULE_POLL_KEEP_DAYS,
  type SchedulePoll,
  type SchedulePollLinkAccess,
  type SchedulePollOption,
  type SchedulePollStatus,
  type SchedulePollVotes,
} from '@gruenerator/contracts';

import { shiftDay } from '../briefing/time.js';

export interface PollData {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  location: string | null;
  linkAccess: SchedulePollLinkAccess;
  closesOn: string | null;
  ownerName: string;
  /** In order of time. */
  options: {
    id: string;
    day: string;
    startTime: string | null;
    endTime: string | null;
    isChosen: boolean;
  }[];
  answers: {
    id: string;
    userId: string | null;
    guestSecretHash: string | null;
    name: string;
    votes: SchedulePollVotes;
  }[];
}

export function pollStatus(
  poll: { isDecided: boolean; closesOn: string | null },
  today: string
): SchedulePollStatus {
  if (poll.isDecided) return 'decided';
  return poll.closesOn !== null && poll.closesOn < today ? 'closed' : 'open';
}

/** First whoever can come at all (yes and maybe), then the plain yes. Ties are all best. */
export function rankOptions(poll: Pick<PollData, 'options' | 'answers'>): SchedulePollOption[] {
  const counted = poll.options.map((option) => {
    const votes = poll.answers.map((answer) => answer.votes[option.id]);
    const count = (vote: string) => votes.filter((v) => v === vote).length;
    return { ...option, yes: count('yes'), maybe: count('maybe'), no: count('no') };
  });
  const score = (o: { yes: number; maybe: number }) => (o.yes + o.maybe) * 10_000 + o.yes;
  const best = Math.max(0, ...counted.map(score));
  return counted.map((option) => ({ ...option, isBest: best > 0 && score(option) === best }));
}

export function toPollView(
  poll: PollData,
  viewer: { role: SchedulePoll['viewer']; userId: string | null; guestSecretHash: string | null },
  today: string
): SchedulePoll {
  const isMine = (answer: PollData['answers'][number]) =>
    viewer.userId !== null
      ? answer.userId === viewer.userId
      : viewer.guestSecretHash !== null && answer.guestSecretHash === viewer.guestSecretHash;
  const mine = poll.answers.find(isMine);
  const lastDay = poll.options[poll.options.length - 1]?.day ?? today;
  return {
    title: poll.title,
    description: poll.description,
    location: poll.location,
    status: pollStatus(
      { isDecided: poll.options.some((o) => o.isChosen), closesOn: poll.closesOn },
      today
    ),
    closesOn: poll.closesOn,
    deletedAfter: shiftDay(lastDay, SCHEDULE_POLL_KEEP_DAYS),
    ownerName: poll.ownerName,
    options: rankOptions(poll),
    answerCount: poll.answers.length,
    // Taking part says something about a person's politics: guests get numbers, no names.
    answers:
      viewer.role === 'guest'
        ? null
        : poll.answers.map((answer) => ({
            id: answer.id,
            name: answer.name,
            isGuest: answer.userId === null,
            isMine: isMine(answer),
            votes: answer.votes,
          })),
    myAnswer: mine ? { name: mine.name, votes: mine.votes } : null,
    viewer: viewer.role,
    manage: viewer.role === 'owner' ? { id: poll.id, linkAccess: poll.linkAccess } : null,
  };
}
