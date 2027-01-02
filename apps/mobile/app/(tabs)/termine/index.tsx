import SegmentedControl from '@expo/ui/community/segmented-control';
import { useQueryClient } from '@tanstack/react-query';
import { useScrollToTop } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
} from 'react-native';

import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { CalendarChoices } from '../../../components/meetings/CalendarChoices';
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

const RECENT = 'Zuletzt';
const AREAS = [
  ['Kalender', 'kalender'],
  ['Aufnahmen', 'meetings'],
  ['Grudels', 'terminumfragen'],
] as const;

/**
 * The Termine tab: „Zuletzt“ with everything mixed, and a tab for each area the person may
 * use. The native control scrolls with the page: iOS's edge effect ends at the bar, so what
 * is pinned below it would let the list show through. A search goes over all of it.
 */
export default function TermineScreen() {
  const pageColor = useNeutralPageColor('green');
  const queryClient = useQueryClient();
  const { allowed } = useAllowedFeatures();
  const { newPoll, upload, sheet } = useTermineActions();
  const query = useTabQuery('termine');
  const isSearching = query.trim().length > 0;
  const tabs = [RECENT, ...AREAS.filter(([, f]) => allowed.has(f)).map(([name]) => name)];
  const [chosen, setChosen] = useState(RECENT);
  const tab = isSearching || !tabs.includes(chosen) ? RECENT : chosen;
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
    ...(hasPolls ? [{ ...newPoll, icon: 'calendar.badge.plus' as const }] : []),
    ...(hasMeetings ? [{ ...upload, icon: 'square.and.arrow.up' as const }] : []),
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
        {!isSearching && tabs.length > 2 && (
          <SegmentedControl
            values={tabs}
            selectedIndex={tabs.indexOf(tab)}
            onValueChange={setChosen}
            accessibilityLabel="Bereich"
          />
        )}
        {tab === RECENT && <RecentList term={query} />}
        {tab === 'Kalender' && <CalendarChoices />}
        {tab === 'Aufnahmen' && <MeetingList isInPage term="" />}
        {tab === 'Grudels' && <PollList isInPage />}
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
    gap: spacing.medium,
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    // Clear of Android's floating button.
    paddingBottom: 96,
  },
});
