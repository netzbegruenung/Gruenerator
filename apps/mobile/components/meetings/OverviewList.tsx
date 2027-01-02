import { type SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Fragment, type ReactElement, type ReactNode, useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, typography } from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';
import { CARD_GAP, Cards, Note, PREVIEW_SHOWN, Section } from '../common/CardSection';
import { EntryCardsSkeleton } from '../common/EntryCard';
import { UnderHeader } from '../navigation/SubpageScreen';

interface OverviewListProps<T> {
  /** undefined: not loaded (yet). */
  items: T[] | undefined;
  isPending: boolean;
  refetch: () => Promise<unknown>;
  /** In the Termine tab: the first entries as cards, under this heading that opens the page. */
  section?: 'Aufnahmen' | typeof SCHEDULE_POLL_COPY.plural;
  /** Entries the server does not know yet, above the others. */
  pending?: ReactNode;
  /** Its card. */
  row: (item: T) => ReactElement;
  loadingLabel: string;
  errorText: string;
  emptyText: string;
}

/** Reload on the way back and on a pull, for the lists of this screen. */
export function useReload(refetch: () => Promise<unknown>) {
  // An entry changes in the web viewer, which tells this screen nothing.
  useFocusEffect(useCallback(() => void refetch(), [refetch]));
  // Only for a pull: tied to every refetch, the spinner would push the list down on return.
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };
  return { refreshing, handleRefresh };
}

/** One area of „Termine“: loading, error and empty, as a page or as a section of the tab. */
export function OverviewList<T extends { id: string }>(props: OverviewListProps<T>) {
  return props.section ? (
    <OverviewSection {...props} title={props.section} />
  ) : (
    <OverviewPage {...props} />
  );
}

/** Without a reload of its own: „Zuletzt“ above it loads the same lists. */
function OverviewSection<T extends { id: string }>({
  title,
  items,
  isPending,
  row,
  errorText,
  emptyText,
}: OverviewListProps<T> & { title: string }) {
  const router = useRouter();
  return (
    <Section
      title={title}
      isTestPhase={title === 'Aufnahmen'}
      onShowAll={
        items && items.length > 0
          ? () => router.push({ pathname: '/(focused)/meetings', params: { tab: title } })
          : undefined
      }
    >
      {isPending ? (
        <EntryCardsSkeleton />
      ) : items && items.length > 0 ? (
        <Cards>
          {items.slice(0, PREVIEW_SHOWN).map((item) => (
            <Fragment key={item.id}>{row(item)}</Fragment>
          ))}
        </Cards>
      ) : (
        <Note>{items ? emptyText : errorText}</Note>
      )}
    </Section>
  );
}

function OverviewPage<T extends { id: string }>({
  items,
  isPending,
  refetch,
  pending,
  row,
  loadingLabel,
  errorText,
  emptyText,
}: OverviewListProps<T>) {
  const theme = useTheme();
  const { refreshing, handleRefresh } = useReload(refetch);

  return (
    <UnderHeader>
      <FlatList
        data={items ?? []}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => row(item)}
        contentContainerStyle={overviewStyles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onRefresh={handleRefresh}
        refreshing={refreshing}
        ItemSeparatorComponent={CardGap}
        ListHeaderComponent={
          pending ? <View style={overviewStyles.pending}>{pending}</View> : undefined
        }
        ListEmptyComponent={
          isPending ? (
            <ActivityIndicator accessibilityLabel={loadingLabel} style={overviewStyles.loading} />
          ) : (
            <Text style={[overviewStyles.message, { color: theme.textSecondary }]}>
              {items ? emptyText : errorText}
            </Text>
          )
        }
      />
    </UnderHeader>
  );
}

export function CardGap() {
  return <View style={overviewStyles.cardGap} />;
}

export function Separator() {
  const theme = useTheme();
  return <View style={[overviewStyles.separator, { backgroundColor: theme.border }]} />;
}

/** Red that reads as text on the page, in both modes. */
export const useErrorColor = () =>
  useColorScheme() === 'dark' ? colors.error[400] : colors.error[700];

/** One entry of the calendar list, in plain rows; without `onPress` there is nothing to open. */
export function OverviewRow({
  title,
  line,
  marker,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  line: string;
  /** A colour beside the entry, which says nothing by itself. */
  marker: string;
  onPress?: () => void;
  /** Read out in place of the texts, as one. */
  accessibilityLabel: string;
}) {
  const theme = useTheme();
  const content = (
    <>
      <View style={[overviewStyles.marker, { backgroundColor: marker }]} />
      <View style={overviewStyles.text}>
        <Text style={[typography.bodyBold, { color: theme.text }]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[typography.bodySmall, { color: theme.textSecondary }]}>{line}</Text>
      </View>
    </>
  );
  if (!onPress) {
    return (
      <View style={overviewStyles.row} accessible accessibilityLabel={accessibilityLabel}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [overviewStyles.row, pressed && overviewStyles.pressed]}
    >
      {content}
      <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

export const overviewStyles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    padding: spacing.medium,
    // Clear of Android's floating button.
    paddingBottom: 96,
  },
  cardGap: { height: CARD_GAP },
  pending: { gap: CARD_GAP, paddingBottom: CARD_GAP },
  header: { paddingBottom: spacing.xsmall },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: spacing.medium,
  },
  pressed: { opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  marker: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  separator: { height: StyleSheet.hairlineWidth },
  loading: { paddingTop: spacing.large },
  message: { ...typography.body, textAlign: 'center', paddingTop: spacing.large },
});
