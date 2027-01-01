import { type ConventionSummary } from '@gruenerator/contracts';
import { useConventions } from '@gruenerator/shared/parteitage';
import { formatDateRange } from '@gruenerator/shared/utils';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, spacing } from '../../../theme';
import { CONTENT_MAX_WIDTH } from '../../../theme/layout';

/** Die Parteitage mit Reden; ein Tipp öffnet die Reden nach Tagen. */
export default function ParteitageScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { data, isPending, isError } = useConventions();

  if (isPending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityLabel="Parteitage werden geladen" />
      </View>
    );
  }

  const row = ({ item }: { item: ConventionSummary }) => {
    const count = item.speechCount === 1 ? '1 Rede' : `${item.speechCount} Reden`;
    return (
      <Pressable
        onPress={() =>
          router.push({ pathname: '/(focused)/parteitage/[slug]', params: { slug: item.slug } })
        }
        accessibilityRole="button"
        accessibilityHint={item.locked ? 'Passwortgeschützt' : undefined}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: theme.surface, borderColor: theme.border },
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.text}>
          <Text style={[styles.title, { color: theme.text }]}>{item.shortTitle}</Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {formatDateRange(item.startsOn, item.endsOn)}
          </Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>{count}</Text>
        </View>
        {item.locked ? (
          <Ionicons name="lock-closed-outline" size={18} color={theme.textSecondary} />
        ) : null}
        <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
      </Pressable>
    );
  };

  return (
    <FlatList
      data={data ?? []}
      keyExtractor={(c) => c.id}
      renderItem={row}
      contentContainerStyle={styles.content}
      ListEmptyComponent={
        <Text style={[styles.message, { color: theme.textSecondary }]}>
          {isError ? 'Die Parteitage konnten nicht geladen werden.' : 'Noch keine Parteitage.'}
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
