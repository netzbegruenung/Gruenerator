import { useQueryClient } from '@tanstack/react-query';
import { useScrollToTop } from 'expo-router';
import { useRef } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
} from 'react-native';

import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { CalendarSection } from '../../../components/meetings/CalendarChoices';
import { MeetingList } from '../../../components/meetings/MeetingList';
import { PollList, POLL_LIST_KEY } from '../../../components/meetings/PollList';
import { RecentList } from '../../../components/meetings/RecentList';
import { useTermineActions } from '../../../components/meetings/useTermineActions';
import { TabScreen } from '../../../components/navigation/TabScreen';
import { useAllowedFeatures } from '../../../hooks/useEarlyAccess';
import { usePullToRefresh } from '../../../hooks/usePullToRefresh';
import { MEETING_LIST_KEY } from '../../../stores/meetingUploadStore';
import { useTabQuery } from '../../../stores/tabSearchStore';
import { spacing } from '../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../theme/layout';

/**
 * The Termine tab, one page like the Workplace: „Zuletzt“ with everything mixed, then each
 * area the person may use with its first entries; the heading opens its page. A search goes
 * over all of it.
 */
export default function TermineScreen() {
  const pageColor = useNeutralPageColor('eucalyptus');
  const queryClient = useQueryClient();
  const { allowed } = useAllowedFeatures();
  const { newPoll, upload, sheet } = useTermineActions();
  const query = useTabQuery('termine');
  const isSearching = query.trim().length > 0;
  // A second tap on the tab scrolls to the top: natively on iOS, by this on Android.
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  const refresh = usePullToRefresh(() =>
    Promise.all(
      [['calendar'], ['own-calendars'], MEETING_LIST_KEY, POLL_LIST_KEY].map((queryKey) =>
        queryClient.refetchQueries({ queryKey, type: 'active' })
      )
    )
  );

  const hasMeetings = allowed.has('meetings');
  const hasPolls = allowed.has('terminumfragen');
  const actions = [
    ...(hasPolls
      ? [{ ...newPoll, icon: 'calendar.badge.plus', glyph: 'calendar-outline' } as const]
      : []),
    ...(hasMeetings
      ? [{ ...upload, icon: 'square.and.arrow.up', glyph: 'cloud-upload-outline' } as const]
      : []),
  ];

  return (
    <TabScreen
      title="Termine"
      pageColor={pageColor}
      search={hasMeetings || hasPolls ? 'termine' : null}
      actions={actions}
    >
      <ScrollView
        ref={Platform.OS === 'ios' ? undefined : scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl {...refresh} />}
      >
        <RecentList term={query} />
        {!isSearching && (
          <>
            {allowed.has('kalender') && <CalendarSection />}
            {hasMeetings && <MeetingList isSection term="" />}
            {hasPolls && <PollList isSection />}
          </>
        )}
      </ScrollView>
      {sheet}
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    gap: spacing.large,
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    // Clear of Android's floating button.
    paddingBottom: 96,
  },
});
