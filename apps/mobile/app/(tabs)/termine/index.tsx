import { useQueryClient } from '@tanstack/react-query';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Stack, useScrollToTop } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
} from 'react-native';

import { MenuActionSheet } from '../../../components/chat/MenuActionSheet';
import { Fab } from '../../../components/common/Fab';
import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { CalendarSection } from '../../../components/meetings/CalendarSection';
import { MeetingList } from '../../../components/meetings/MeetingList';
import { PollList, POLL_LIST_KEY } from '../../../components/meetings/PollList';
import { TERMINE_SEARCH, TermineSearchField } from '../../../components/meetings/TermineSearch';
import { useTermineActions } from '../../../components/meetings/useTermineActions';
import { ScreenScaffold } from '../../../components/navigation/ScreenScaffold';
import { SidebarMenuButton } from '../../../components/navigation/SidebarMenuButton';
import { useAllowedFeatures } from '../../../hooks/useEarlyAccess';
import { usePullToRefresh } from '../../../hooks/usePullToRefresh';
import { useTheme } from '../../../hooks/useTheme';
import { MEETING_LIST_KEY } from '../../../stores/meetingUploadStore';
import { useTermineSearchStore } from '../../../stores/termineSearchStore';
import { spacing } from '../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../theme/layout';

/**
 * The Termine tab: calendar, recordings and Grudels one below the other, each with its
 * first entries and the rest on demand, like Projekte. While searching, every hit of the
 * two lists is there, and the calendar steps back.
 */
export default function TermineScreen() {
  const theme = useTheme();
  const pageColor = useNeutralPageColor('green');
  const queryClient = useQueryClient();
  const { allowed } = useAllowedFeatures();
  const { newPoll, upload, sheet } = useTermineActions();
  const query = useTermineSearchStore((s) => s.query);
  const setQuery = (text: string) => useTermineSearchStore.setState({ query: text });
  const [isAdding, setAdding] = useState(false);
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
    ...(hasPolls ? [{ ...newPoll, icon: 'calendar.badge.plus' as const }] : []),
    ...(hasMeetings ? [{ ...upload, icon: 'square.and.arrow.up' as const }] : []),
  ];
  const canSearch = hasMeetings || hasPolls;

  const content = (
    <ScrollView
      ref={Platform.OS === 'ios' ? undefined : scrollRef}
      // iOS lays its bar over the page.
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl {...refresh} />}
    >
      {allowed.has('kalender') && !isSearching && <CalendarSection />}
      {hasMeetings && <MeetingList section="Aufnahmen" term={query} />}
      {hasPolls && <PollList section="Grudels" term={query} />}
    </ScrollView>
  );

  if (Platform.OS !== 'ios') {
    return (
      <ScreenScaffold
        title="Termine"
        pageColor={pageColor}
        {...(canSearch && {
          search: { value: query, placeholder: TERMINE_SEARCH, onChange: setQuery },
        })}
      >
        {content}
        {actions.length > 0 && (
          <Fab icon="add" onPress={() => setAdding(true)} accessibilityLabel="Neu" />
        )}
        <MenuActionSheet
          visible={isAdding}
          theme={theme}
          heading="Neu"
          actions={actions.map(({ label }) => ({ id: label, title: label }))}
          onSelect={(id) => actions.find(({ label }) => label === id)?.run()}
          onClose={() => setAdding(false)}
        />
        {sheet}
      </ScreenScaffold>
    );
  }

  return (
    <>
      {content}
      <Stack.Screen
        options={{
          // From iOS 26 on the search sits above the tab bar.
          headerSearchBarOptions:
            canSearch && !isLiquidGlassAvailable()
              ? {
                  placeholder: TERMINE_SEARCH,
                  placement: 'integratedButton',
                  allowToolbarIntegration: false,
                  hideWhenScrolling: false,
                  onChangeText: (e) => setQuery(e.nativeEvent.text),
                  onCancelButtonPress: () => setQuery(''),
                }
              : undefined,
        }}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View>
          <SidebarMenuButton color={theme.text} size={24} />
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon="plus" accessibilityLabel="Neu" hidden={actions.length === 0}>
          {actions.map(({ label, icon, run }) => (
            <Stack.Toolbar.MenuAction key={label} icon={icon} onPress={run}>
              {label}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <TermineSearchField />
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    gap: 32,
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    // Clear of Android's floating button.
    paddingBottom: 96,
  },
});
