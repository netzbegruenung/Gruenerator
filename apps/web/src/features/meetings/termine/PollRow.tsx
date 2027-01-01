import { type SchedulePollListItem } from '@gruenerator/contracts';
import { formatPollSlot } from '@gruenerator/shared/utils';
import { EntryContent, entryRowLink, PollThumb } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { useAuthStore } from '../../../stores/authStore';

import { pollPath } from './paths';

/** An open poll is the normal case and says nothing. */
const STATUS = { open: null, closed: 'Beendet', decided: 'Termin steht' } as const;

/** „10.–17. Apr.“, with the year once it is another one: short enough for one line on a phone. */
function formatDays(firstDay: string, lastDay: string, locale: string) {
  const thisYear = `${new Date().getFullYear()}-`;
  const isThisYear = firstDay.startsWith(thisYear) && lastDay.startsWith(thisYear);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(!isThisYear && { year: 'numeric' }),
    timeZone: 'UTC',
  }).formatRange(new Date(firstDay), new Date(lastDay));
}

/** One poll in the list; `kind` names it where recordings stand next to it. */
export function PollRow({ poll, kind }: { poll: SchedulePollListItem; kind: string | null }) {
  const locale = useAuthStore((s) => s.locale);
  const dates = poll.chosen
    ? formatPollSlot(poll.chosen, locale)
    : formatDays(poll.firstDay, poll.lastDay, locale);
  const answers = poll.answerCount === 1 ? '1\u00a0Antwort' : `${poll.answerCount}\u00a0Antworten`;
  return (
    <li>
      <Link to={pollPath(poll.shareToken)} className={entryRowLink}>
        <EntryContent thumb={<PollThumb />} title={poll.title}>
          {[kind, dates, answers, !poll.isOwner && `von ${poll.ownerName}`, STATUS[poll.status]]
            .filter(Boolean)
            .join(' · ')}
        </EntryContent>
      </Link>
    </li>
  );
}
