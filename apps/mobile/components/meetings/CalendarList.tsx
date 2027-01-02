import { agendaDays, formatPollDay } from '@gruenerator/shared/utils';
import { useState } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { spacing, typography } from '../../theme';
import { UnderHeader } from '../navigation/SubpageScreen';

import { CalendarEntryRow } from './CalendarEntryRow';
import { CalendarMonth } from './CalendarMonth';
import { CalendarPickerSheet } from './CalendarPickerSheet';
import { lastsUntil } from './monthDays';
import { overviewStyles, Separator } from './OverviewList';
import { useCalendar } from './useCalendar';

/**
 * A calendar as a month grid over a list by day, from the chosen day on: the own one, or with
 * `groupId` a project's.
 */
export function CalendarList({ groupId = null }: { groupId?: string | null }) {
  const theme = useTheme();
  const calendar = useCalendar(groupId);
  const { entries, selected, notices, isPending, dateLocale, groups } = calendar;
  const [isChoosing, setChoosing] = useState(false);
  const agenda = agendaDays(
    entries.filter((entry) => lastsUntil(entry, selected)),
    selected
  ).map(({ day, entries: data }) => ({ day, data }));
  // The chosen day is there also with nothing on it, to say so.
  const sections = agenda[0]?.day === selected ? agenda : [{ day: selected, data: [] }, ...agenda];
  // While loading, or with a source missing, nobody can say that there is nothing.
  const isComplete = !isPending && notices.length === 0;

  const list = (
    <UnderHeader>
      <SectionList
        sections={sections}
        keyExtractor={(entry) => entry.id}
        renderItem={({ item }) => <CalendarEntryRow entry={item} />}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={[styles.day, { color: theme.text }]}>
            {formatPollDay(section.day, dateLocale)}
          </Text>
        )}
        renderSectionFooter={({ section }) =>
          section.data.length === 0 && isComplete ? (
            <Text style={[styles.nothing, { color: theme.textSecondary }]}>Nichts geplant</Text>
          ) : null
        }
        stickySectionHeadersEnabled={false}
        contentContainerStyle={overviewStyles.content}
        onRefresh={calendar.handleRefresh}
        refreshing={calendar.refreshing}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <View style={overviewStyles.header}>
            {notices.map((notice) => (
              <Text key={notice} style={[styles.notice, { color: theme.textSecondary }]}>
                {notice}
              </Text>
            ))}
            <CalendarMonth
              weeks={calendar.weeks}
              month={calendar.month}
              today={calendar.today}
              selected={selected}
              entries={entries}
              isComplete={isComplete}
              dateLocale={dateLocale}
              onSelect={calendar.select}
              onChoose={groups.length > 0 ? () => setChoosing(true) : undefined}
            />
          </View>
        }
        ListFooterComponent={
          isPending ? (
            <ActivityIndicator
              accessibilityLabel="Kalender wird geladen"
              style={overviewStyles.loading}
            />
          ) : undefined
        }
      />
    </UnderHeader>
  );

  return (
    <>
      {list}
      <CalendarPickerSheet
        visible={isChoosing}
        onClose={() => setChoosing(false)}
        groups={groups}
        onToggle={calendar.setShown}
      />
    </>
  );
}

const styles = StyleSheet.create({
  day: { ...typography.bodyBold, paddingTop: spacing.medium },
  notice: { ...typography.bodySmall, paddingTop: spacing.xsmall },
  nothing: { ...typography.body, paddingTop: spacing.xsmall },
});
