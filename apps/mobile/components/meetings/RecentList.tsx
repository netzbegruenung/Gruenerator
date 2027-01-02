import { type MeetingListItem, type SchedulePollListItem } from '@gruenerator/contracts';
import { type ReactElement, useCallback } from 'react';
import { View } from 'react-native';

import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { useMeetingUploads } from '../../stores/meetingUploadStore';
import { Cards, Note, Section } from '../common/CardSection';
import { SkeletonRows } from '../common/Skeleton';

import { type ShownEntry } from './calendarChoice';
import { CalendarEntryRow } from './CalendarEntryRow';
import { MeetingRow, MeetingUploads, useMeetings } from './MeetingList';
import { OverviewCard, overviewStyles, useReload } from './OverviewList';
import { PollRow, usePolls } from './PollList';
import { useRecentEntries } from './useCalendar';

const SHOWN = 5;

interface RecentItem {
  key: string;
  at: number;
  row: ReactElement;
}

const meetingItem = (meeting: MeetingListItem, search: string): RecentItem => ({
  key: `meeting-${meeting.id}`,
  at: Date.parse(meeting.startedAt),
  row: <MeetingRow meeting={meeting} search={search} isMixed />,
});
const pollItem = (poll: SchedulePollListItem): RecentItem => ({
  key: `poll-${poll.id}`,
  at: Date.parse(poll.createdAt),
  row: <PollRow poll={poll} isMixed />,
});
const entryItem = (entry: ShownEntry): RecentItem => ({
  key: entry.id,
  at: Date.parse(entry.start),
  row: <CalendarEntryRow entry={entry} kind={entry.source === 'card' ? 'card' : 'event'} />,
});

/**
 * „Zuletzt“: recordings, Grudels and what was in the calendar, the newest first. Symbol
 * and name say which is which, no more. Nothing there yet: no section, the areas below say
 * so themselves. With a term, every recording and Grudel it finds, without a heading.
 */
export function RecentList({ term }: { term: string }) {
  const { allowed } = useAllowedFeatures();
  const isSearching = term.trim() !== '';
  const hasUploads = useMeetingUploads((state) => state.uploads.length > 0);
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

  if (!isSearching && !isLoading && !isMissing && items.length === 0 && !hasUploads) return null;
  const content = (
    <>
      {!isSearching && hasUploads && (
        <View style={overviewStyles.pending}>
          <MeetingUploads />
        </View>
      )}
      {isMissing && <Note>Ein Teil konnte nicht geladen werden.</Note>}
      {isLoading && items.length === 0 ? (
        <SkeletonRows count={4} leading={40} />
      ) : items.length > 0 ? (
        <Cards>
          {(isSearching ? items : items.slice(0, SHOWN)).map(({ key, row }) => (
            <OverviewCard key={key}>{row}</OverviewCard>
          ))}
        </Cards>
      ) : isMissing || !isSearching ? null : (
        <Note>Nichts gefunden. Versuch es mit einem anderen Begriff.</Note>
      )}
    </>
  );
  return isSearching ? content : <Section title="Zuletzt">{content}</Section>;
}
