import { type SchedulePollCardView } from '@gruenerator/chat';
import { useAuth } from '@gruenerator/shared/hooks';
import { pollDayParts, pollTime } from '@gruenerator/shared/utils';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View, useColorScheme } from 'react-native';

import { copyToClipboard } from '../../../services/share';
import { borderRadius, chatType, colors, spacing } from '../../../theme';
import { actionUrlToRoute } from '../../../utils/actionUrl';
import { Button } from '../../common/Button';

import type { Theme } from '../../../theme/colors';

/** Native counterpart of web's `SchedulePollToolUI`: the poll's dates as tiles. */
export function SchedulePollCard({ poll, theme }: { poll: SchedulePollCardView; theme: Theme }) {
  const router = useRouter();
  const { locale } = useAuth();
  const isDark = useColorScheme() === 'dark';
  const [isCopied, setCopied] = useState(false);
  const text = { color: theme.text };
  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
      <Text style={[styles.title, text]} accessibilityRole="header">
        {poll.title}
      </Text>
      <Text style={[styles.meta, { color: theme.textSecondary }]}>{poll.answers}</Text>
      <View style={styles.dates}>
        {poll.dates.map((date) => {
          const parts = pollDayParts(date.slot.day, locale === 'de-AT' ? 'de-AT' : 'de-DE');
          return (
            <View
              key={date.label}
              accessible
              accessibilityLabel={[date.label, date.isDecided && 'Termin steht', date.votes]
                .filter(Boolean)
                .join(', ')}
              style={[
                styles.date,
                { backgroundColor: isDark ? colors.primary[900] : colors.primary[50] },
              ]}
            >
              <Text style={[styles.meta, text]}>{parts.weekday}</Text>
              <Text style={[styles.day, text]}>{parts.date}</Text>
              <Text style={[styles.meta, text]}>{parts.month}</Text>
              <Text style={[styles.meta, styles.strong, text]}>{pollTime(date.slot)}</Text>
              {date.isDecided ? (
                <Text style={[styles.meta, styles.strong, text]}>Termin steht</Text>
              ) : null}
              {date.votes ? <Text style={[styles.meta, text]}>{date.votes}</Text> : null}
            </View>
          );
        })}
      </View>
      {poll.hiddenCount > 0 ? (
        <Text style={[styles.meta, text]}>und {poll.hiddenCount} weitere</Text>
      ) : null}
      <View style={styles.actions}>
        <Button onPress={() => router.push(actionUrlToRoute(new URL(poll.link).pathname))}>
          Öffnen
        </Button>
        <Button
          variant="outline"
          onPress={() => void copyToClipboard(poll.link).then((done) => setCopied(done))}
        >
          {isCopied ? 'Link kopiert' : 'Link kopieren'}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginVertical: spacing.xsmall,
    padding: spacing.medium,
    borderWidth: 1,
    borderRadius: borderRadius.large,
    gap: spacing.xxsmall,
  },
  title: { ...chatType.chatTitle, fontWeight: '700' },
  meta: { ...chatType.chatSecondary, textAlign: 'left' },
  strong: { fontWeight: '700' },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xsmall, marginVertical: 8 },
  date: {
    minWidth: 92,
    flexGrow: 1,
    maxWidth: '48%',
    alignItems: 'center',
    paddingVertical: spacing.small,
    paddingHorizontal: spacing.xxsmall,
    borderRadius: borderRadius.medium,
  },
  day: { fontSize: 26, lineHeight: 32, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xsmall },
});
