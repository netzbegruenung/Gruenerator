import { getContractsClient } from '@gruenerator/shared/api';
import { useAuth } from '@gruenerator/shared/hooks';
import { agendaDays, berlinDay, formatPollDay, upcomingEntries } from '@gruenerator/shared/utils';
import { useQuery } from '@tanstack/react-query';
import { type ReactElement, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, SectionList, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { spacing, typography } from '../../theme';

import { CalendarEntryRow, sourceText } from './CalendarEntryRow';
import { overviewStyles, Separator, useReload } from './OverviewList';

/** The longest range the server answers. */
const DAYS = 42;

const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The own calendar as a list by day, from today on. */
export function CalendarList({ header }: { header: ReactElement }) {
  const theme = useTheme();
  const { locale } = useAuth();
  const dateLocale = locale === 'de-AT' ? 'de-AT' : 'de-DE';
  // Kept, because unchanged data renders nothing: the day has to move on by itself.
  const [now, setNow] = useState(() => new Date());
  const from = berlinDay(now);
  // Only `['monitor', …]` is written to the device (`monitorCache`), so this is not.
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['calendar', from],
    queryFn: async () => {
      const res = await getContractsClient().calendar.get({
        query: { from, to: addDays(from, DAYS) },
      });
      if (res.status !== 200) throw new Error('Der Kalender konnte nicht geladen werden');
      return res.body;
    },
  });
  const reload = useCallback(() => {
    setNow(new Date());
    return refetch();
  }, [refetch]);
  const { refreshing, handleRefresh } = useReload(reload);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
    });
    return () => subscription.remove();
  }, [reload]);

  const sections = agendaDays(upcomingEntries(data?.entries ?? [], now), from).map(
    ({ day, entries }) => ({ day, data: entries })
  );
  const notices = [
    ...(isError ? ['Der Kalender konnte nicht geladen werden.'] : []),
    ...new Set((data?.unavailable ?? []).map((source) => sourceText(source).unavailable)),
  ];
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
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  day: { ...typography.bodyBold, paddingTop: spacing.medium },
  notice: { ...typography.bodySmall, paddingTop: spacing.xsmall },
  message: { ...typography.body, textAlign: 'center', paddingTop: spacing.large },
});
