import { agendaDays, formatPollDay } from '@gruenerator/shared/utils';
import { type ReactElement } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { spacing, typography } from '../../theme';

import { CalendarEntryRow } from './CalendarEntryRow';
import { overviewStyles, Separator } from './OverviewList';
import { useCalendar } from './useCalendar';

/** A calendar as a list by day, from today on: the own one, or with `groupId` a project's. */
export function CalendarList({
  header,
  groupId = null,
}: {
  header?: ReactElement;
  groupId?: string | null;
}) {
  const theme = useTheme();
  const { entries, from, notices, isPending, dateLocale, refreshing, handleRefresh } =
    useCalendar(groupId);
  const sections = agendaDays(entries, from).map(({ day, entries: data }) => ({ day, data }));
  const message = [styles.message, { color: theme.textSecondary }];

  return (
    <SectionList
      sections={sections}
      keyExtractor={(entry) => entry.id}
      renderItem={({ item }) => <CalendarEntryRow entry={item} />}
      renderSectionHeader={({ section }) => (
        <Text accessibilityRole="header" style={[styles.day, { color: theme.text }]}>
          {formatPollDay(section.day, dateLocale)}
        </Text>
      )}
      stickySectionHeadersEnabled={false}
      // iOS lays the header over the page.
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={overviewStyles.content}
      onRefresh={handleRefresh}
      refreshing={refreshing}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={
        <View style={overviewStyles.header}>
          {header}
          {notices.map((notice) => (
            <Text key={notice} style={[styles.notice, { color: theme.textSecondary }]}>
              {notice}
            </Text>
          ))}
        </View>
      }
      ListEmptyComponent={
        isPending ? (
          <ActivityIndicator
            accessibilityLabel="Kalender wird geladen"
            style={overviewStyles.loading}
          />
        ) : // With a source missing, nobody can say that there is nothing.
        notices.length === 0 ? (
          <Text style={message}>Keine Termine in den nächsten sechs Wochen.</Text>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  day: { ...typography.bodyBold, paddingTop: spacing.medium },
  notice: { ...typography.bodySmall, paddingTop: spacing.xsmall },
  message: { ...typography.body, textAlign: 'center', paddingTop: spacing.large },
});
