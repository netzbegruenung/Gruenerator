import { type SchedulePollListItem } from '@gruenerator/contracts';
import { formatPollDay, formatPollSlot } from '@gruenerator/shared/utils';
import { Button, cn, widgetFrame, WidgetNote } from '@gruenerator/ui';
import { PiPlus } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../../components/common/PageContainer';
import { useAuthStore } from '../../../stores/authStore';
import { primaryButton } from '../components/buttons';
import { listRow } from '../components/MeetingRow';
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
    <li className="group/row">
      <Link
        to={pollPath(poll.shareToken)}
        className={cn(listRow, 'text-foreground no-underline hover:bg-background-alt')}
      >
        <span className="flex items-baseline justify-between gap-4">
          <span className="min-w-0 text-widget-title leading-snug break-words">{poll.title}</span>
          <span className="shrink-0 text-sm text-muted-foreground">{STATUS[poll.status]}</span>
        </span>
        <span className="mt-1 block text-muted-foreground">
          {[dates, answers, !poll.isOwner && `von ${poll.ownerName}`].filter(Boolean).join(' · ')}
        </span>
      </Link>
    </li>
  );
}

function PollsPage() {
  const { data: polls, error, isPending, refetch } = usePolls();
  return (
    <PageContainer maxWidth="md" bgClassName="bg-background" className="max-md:pt-14">
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <h1 className="m-0 mr-auto text-[28px] leading-tight font-medium">Meetings</h1>
        <Link to={NEW_POLL_PATH} className={`${primaryButton} no-underline`}>
          <PiPlus aria-hidden className="size-5" />
          Neue Terminumfrage
        </Link>
      </header>
      <MeetingsTabs current={POLLS_PATH} />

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
        <ul className={cn('m-0 list-none overflow-hidden p-0', widgetFrame)}>
          {polls.map((poll) => (
            <PollRow key={poll.id} poll={poll} />
          ))}
        </ul>
      )}
    </PageContainer>
  );
}

export default withAuthRequired(PollsPage, { title: 'Terminumfragen' });
