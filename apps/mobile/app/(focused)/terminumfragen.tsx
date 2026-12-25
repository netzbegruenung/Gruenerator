import { type SchedulePollListItem } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuth } from '@gruenerator/shared/hooks';
import { formatPollDay, formatPollSlot } from '@gruenerator/shared/utils';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '../../components/common/Button';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, spacing } from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';

const STATUS = { open: 'Offen', closed: 'Beendet', decided: 'Termin steht' } as const;

/** Own and answered polls. A poll itself and the form are the web pages, in the web viewer. */
export default function TerminumfragenScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { locale } = useAuth();
  const dateLocale = locale === 'de-AT' ? 'de-AT' : 'de-DE';
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['schedule-polls', 'list'],
    queryFn: async () => {
      const res = await getContractsClient().schedulePolls.list();
      if (res.status !== 200) throw new Error('Terminumfragen konnten nicht geladen werden');
      return res.body.polls;
    },
  });
  // Polls change in the web viewer, which tells this screen nothing.
  useFocusEffect(useCallback(() => void refetch(), [refetch]));
  // Only for a pull: tied to every refetch, the spinner would push the list down on return.
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  if (isPending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityLabel="Terminumfragen werden geladen" />
      </View>
    );
  }

  const row = ({ item }: { item: SchedulePollListItem }) => {
    const dates = item.chosen
      ? formatPollSlot(item.chosen, dateLocale)
      : [...new Set([item.firstDay, item.lastDay])]
          .map((day) => formatPollDay(day, dateLocale, 'short'))
          .join(' bis ');
    const answers = item.answerCount === 1 ? '1 Antwort' : `${item.answerCount} Antworten`;
    const meta = [STATUS[item.status], answers, !item.isOwner && `von ${item.ownerName}`];
    return (
      <Pressable
        onPress={() =>
          router.push({
            pathname: '/(fullscreen)/web-viewer',
            params: { path: `/termine/${item.shareToken}`, title: 'Terminumfrage' },
          })
        }
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: theme.surface, borderColor: theme.border },
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.text}>
          <Text style={[styles.title, { color: theme.text }]}>{item.title}</Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>{dates}</Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {meta.filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
      </Pressable>
    );
  };

  return (
    <FlatList
      data={data ?? []}
      keyExtractor={(poll) => poll.id}
      renderItem={row}
      contentContainerStyle={styles.content}
      onRefresh={handleRefresh}
      refreshing={refreshing}
      ListHeaderComponent={
        <Button
          onPress={() =>
            router.push({
              pathname: '/(fullscreen)/web-viewer',
              // Creating leads on to the poll itself, so the bar names both.
              params: { path: '/meetings/termine/neu', title: 'Terminumfrage' },
            })
          }
        >
          Neue Terminumfrage
        </Button>
      }
      ListEmptyComponent={
        <Text style={[styles.message, { color: theme.textSecondary }]}>
          {isError
            ? 'Die Terminumfragen konnten nicht geladen werden.'
            : 'Noch keine Terminumfragen. Schlag ein paar Termine vor und schick den Link herum.'}
        </Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    padding: spacing.medium,
    gap: spacing.small,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    padding: spacing.medium,
    borderRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: HEADING_FONT_BOLD, fontSize: 17 },
  meta: { fontFamily: BODY_FONT, fontSize: 14 },
  message: { fontFamily: BODY_FONT, fontSize: 15, textAlign: 'center', paddingTop: spacing.large },
});
