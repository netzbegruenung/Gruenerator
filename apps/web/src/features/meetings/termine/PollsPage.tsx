import { type SchedulePollListItem } from '@gruenerator/contracts';
import { formatPollDay, formatPollSlot } from '@gruenerator/shared/utils';
import { Button, WidgetNote } from '@gruenerator/ui';
import { PiPlus } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../../components/common/PageContainer';
import { servesPath } from '../../../config/product';
import { useAuthStore } from '../../../stores/authStore';
import { primaryButton } from '../components/buttons';
import { messageOf } from '../useMeetings';

import { MeetingsTabs } from './MeetingsTabs';
import { NEW_POLL_PATH, pollPath, POLLS_PATH } from './paths';
import { usePolls } from './usePolls';

const STATUS = { open: 'Offen', closed: 'Beendet', decided: 'Termin steht' } as const;

function PollRow({ poll }: { poll: SchedulePollListItem }) {
  const locale = useAuthStore((s) => s.locale);
  const day = (iso: string) => formatPollDay(iso, locale, 'short');
  const dates = poll.chosen
    ? formatPollSlot(poll.chosen, locale)
    : [...new Set([poll.firstDay, poll.lastDay])].map(day).join(' bis ');
  const answers = poll.answerCount === 1 ? '1\u00a0Antwort' : `${poll.answerCount}\u00a0Antworten`;
  return (
    <li>
      <Link
        to={pollPath(poll.shareToken)}
        className="block border-0 border-b border-solid border-grey-200 py-4 text-foreground no-underline hover:bg-hover-alt dark:border-grey-700"
      >
        <span className="flex items-baseline justify-between gap-4">
          <strong className="min-w-0 text-lg break-words max-md:text-[17px]">{poll.title}</strong>
          <span className="shrink-0 text-sm text-muted-foreground">{STATUS[poll.status]}</span>
        </span>
        <span className="mt-0.5 block text-muted-foreground">
          {[dates, answers, !poll.isOwner && `von ${poll.ownerName}`].filter(Boolean).join(' · ')}
        </span>
      </Link>
    </li>
  );
}

/** Without recordings there is no „Meetings“ to be a half of. */
const HAS_RECORDINGS = servesPath('/meetings');

function PollsPage() {
  const { data: polls, error, isPending, refetch } = usePolls();
  return (
    <PageContainer maxWidth="md" bgClassName="bg-background" className="max-md:pt-14">
      <header className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="m-0 mr-auto text-[32px] leading-tight font-bold max-md:text-[28px]">
          {HAS_RECORDINGS ? 'Meetings' : 'Terminumfragen'}
        </h1>
        <Link to={NEW_POLL_PATH} className={`${primaryButton} no-underline md:min-h-11`}>
          <PiPlus aria-hidden className="size-5" />
          Neue Terminumfrage
        </Link>
      </header>
      {HAS_RECORDINGS && <MeetingsTabs current={POLLS_PATH} />}

      {isPending ? (
        <WidgetNote>Terminumfragen werden geladen …</WidgetNote>
      ) : !polls ? (
        <div role="alert" className="flex flex-col items-start gap-sm">
          <WidgetNote>{messageOf(error)}</WidgetNote>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Nochmal versuchen
          </Button>
        </div>
      ) : polls.length === 0 ? (
        <WidgetNote>
          Noch keine Terminumfragen. Schlag ein paar Termine vor und schick den Link herum.
        </WidgetNote>
      ) : (
        <ul className="m-0 list-none p-0">
          {polls.map((poll) => (
            <PollRow key={poll.id} poll={poll} />
          ))}
        </ul>
      )}
    </PageContainer>
  );
}

export default withAuthRequired(PollsPage, { title: 'Terminumfragen' });
