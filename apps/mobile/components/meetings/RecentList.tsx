import { type MeetingListItem, type SchedulePollListItem } from '@gruenerator/contracts';
import { type ReactElement, useCallback } from 'react';

import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { Cards, Note } from '../common/CardSection';
import { SkeletonRows } from '../common/Skeleton';

import { type ShownEntry } from './calendarChoice';
import { CalendarEntryRow } from './CalendarEntryRow';
import { MeetingRow, MeetingUploads, useMeetings } from './MeetingList';
import { OverviewCard, useReload } from './OverviewList';
import { PollRow, usePolls } from './PollList';
import { useRecentEntries } from './useCalendar';

const SHOWN = 10;

interface RecentItem {
  key: string;
  at: number;
  row: ReactElement;
}

const meetingItem = (meeting: MeetingListItem, search: string): RecentItem => ({
  key: `meeting-${meeting.id}`,
  at: Date.parse(meeting.startedAt),
  row: <MeetingRow meeting={meeting} search={search} kind="recording" />,
});
const pollItem = (poll: SchedulePollListItem): RecentItem => ({
  key: `poll-${poll.id}`,
  at: Date.parse(poll.createdAt),
  row: <PollRow poll={poll} kind="poll" />,
});
const entryItem = (entry: ShownEntry): RecentItem => ({
  key: entry.id,
  at: Date.parse(entry.start),
  row: <CalendarEntryRow entry={entry} kind={entry.source === 'card' ? 'card' : 'event'} />,
});

/**
 * „Zuletzt“: recordings, Grudels and what was in the calendar, the newest first. Symbol
 * and name say which is which, no more. With a term, every recording and Grudel it finds.
 */
export function RecentList({ term }: { term: string }) {
  const { allowed } = useAllowedFeatures();
  const isSearching = term.trim() !== '';
  const meetings = useMeetings(term, allowed.has('meetings'));
  const polls = usePolls(term, allowed.has('terminumfragen'));
  const calendar = useRecentEntries(allowed.has('kalender') && !isSearching);
  const reloads = [meetings.refetch, polls.refetch, calendar.refetch] as const;
  const [reloadMeetings, reloadPolls, reloadCalendar] = reloads;
  useReload(
    useCallback(
      () => Promise.all([reloadMeetings(), reloadPolls(), reloadCalendar()]),
      [reloadMeetings, reloadPolls, reloadCalendar]
    )
  );

  const items = [
    ...(meetings.items ?? []).map((meeting) => meetingItem(meeting, meetings.search)),
    ...(polls.items ?? []).map(pollItem),
    ...calendar.entries.map(entryItem),
  ].sort((a, b) => b.at - a.at);
  const isLoading = meetings.isLoading || polls.isLoading || calendar.isLoading;
  const isMissing = meetings.isError || polls.isError || calendar.isError;

  return (
    <>
      {!isSearching && <MeetingUploads />}
      {isMissing && <Note>Ein Teil konnte nicht geladen werden.</Note>}
      {isLoading && items.length === 0 ? (
        <SkeletonRows count={4} leading={40} />
      ) : items.length > 0 ? (
        <Cards limit={isSearching ? Infinity : SHOWN}>
          {items.map(({ key, row }) => (
            <OverviewCard key={key}>{row}</OverviewCard>
          ))}
        </Cards>
      ) : isMissing ? null : (
        <Note>
          {isSearching
            ? 'Nichts gefunden. Versuch es mit einem anderen Begriff.'
            : 'Noch nichts da. Tippe auf +, um loszulegen.'}
        </Note>
      )}
    </>
  );
}
