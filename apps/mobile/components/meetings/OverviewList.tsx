import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactElement, type ReactNode, useCallback, useState } from 'react';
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
import { SkeletonRows } from '../common/Skeleton';
import { ProjectCard } from '../projekte/ProjectList';

import { type EntryKind, KIND_LABELS, KindBadge } from './KindBadge';

interface OverviewListProps<T> {
  /** undefined: not loaded (yet). */
  items: T[] | undefined;
  isPending: boolean;
  refetch: () => Promise<unknown>;
  /** In the Termine tab: the first entries as cards, under this heading that opens the page. */
  section?: 'Aufnahmen' | 'Grudels';
  /** Entries the server does not know yet, above the others. */
  pending?: ReactNode;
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
      onShowAll={
        items && items.length > 0
          ? () => router.push({ pathname: '/(focused)/meetings', params: { tab: title } })
          : undefined
      }
    >
      {isPending ? (
        <SkeletonRows count={4} leading={0} />
      ) : items && items.length > 0 ? (
        <Cards>
          {items.slice(0, PREVIEW_SHOWN).map((item) => (
            <OverviewCard key={item.id}>{row(item)}</OverviewCard>
          ))}
        </Cards>
      ) : (
        <Note>{items ? emptyText : errorText}</Note>
      )}
    </Section>
  );
}

/** An entry as a card of its own, as on Projekte. */
export function OverviewCard({ children }: { children: ReactNode }) {
  return <ProjectCard style={overviewStyles.card}>{children}</ProjectCard>;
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
    <FlatList
      data={items ?? []}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <OverviewCard>{row(item)}</OverviewCard>}
      // iOS lays the header with its search over the page.
      contentInsetAdjustmentBehavior="automatic"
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

/** One entry: a title with lines below; without `onPress` there is nothing to open. */
export function OverviewRow({
  title,
  onPress,
  hint,
  icon,
  accessibilityLabel,
  marker,
  kind,
  isMixed,
  children,
}: {
  title: string;
  onPress?: () => void;
  /** For screen readers, where a press does not open the entry. */
  hint?: string;
  /** Something is wrong with this entry. */
  icon?: 'alert-circle-outline';
  /** Read out in place of the lines, as one. */
  accessibilityLabel?: string;
  /** A colour beside the entry, which says nothing by itself. */
  marker?: string;
  /** Its symbol. */
  kind?: EntryKind;
  /** In a list of several kinds: the name of the kind in place of the lines. */
  isMixed?: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const errorColor = useErrorColor();
  const bar = kind ? (
    <KindBadge kind={kind} />
  ) : marker ? (
    <View style={[overviewStyles.marker, { backgroundColor: marker }]} />
  ) : null;
  const text = (
    <View style={overviewStyles.text}>
      <Text style={[typography.bodyBold, { color: theme.text }]} numberOfLines={2}>
        {title}
      </Text>
      {kind && isMixed ? <OverviewLine>{KIND_LABELS[kind]}</OverviewLine> : children}
    </View>
  );
  if (!onPress) {
    return (
      <View
        style={overviewStyles.row}
        accessible={accessibilityLabel !== undefined}
        accessibilityLabel={accessibilityLabel}
      >
        {bar}
        {text}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={hint}
      style={({ pressed }) => [overviewStyles.row, pressed && overviewStyles.pressed]}
    >
      {bar}
      {text}
      {icon ? (
        <Ionicons name={icon} size={22} color={errorColor} />
      ) : (
        // A card opens without saying so, as on Projekte; the chevron marks plain rows,
        // where an external calendar entry has nothing to open.
        !kind && <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
      )}
    </Pressable>
  );
}

export function OverviewLine({ children, lines }: { children: ReactNode; lines?: number }) {
  const theme = useTheme();
  return (
    <Text style={[typography.bodySmall, { color: theme.textSecondary }]} numberOfLines={lines}>
      {children}
    </Text>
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
  card: { paddingHorizontal: 20 },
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
