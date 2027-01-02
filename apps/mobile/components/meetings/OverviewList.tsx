import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useFocusEffect } from 'expo-router';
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
import { Cards, Note, Section } from '../common/CardSection';
import { SkeletonRows } from '../common/Skeleton';
import { ProjectCard } from '../projekte/ProjectList';

interface OverviewListProps<T> {
  /** undefined: not loaded (yet). */
  items: T[] | undefined;
  isPending: boolean;
  refetch: () => Promise<unknown>;
  /** As a section of a page, under this title and with its first entries, not as a page. */
  section?: string;
  /** In a section: every entry, as for a search. */
  showAll?: boolean;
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

/** So many entries a section of the Termine tab shows at first. */
export const SECTION_SHOWN = 3;

/** One area of „Termine“: loading, error and empty, as a page or as a section of one. */
export function OverviewList<T extends { id: string }>(props: OverviewListProps<T>) {
  return props.section ? <OverviewSection {...props} /> : <OverviewPage {...props} />;
}

function OverviewSection<T extends { id: string }>({
  items,
  isPending,
  refetch,
  section = '',
  showAll = false,
  pending,
  row,
  errorText,
  emptyText,
}: OverviewListProps<T>) {
  useReload(refetch);
  return (
    <Section title={section}>
      {pending && <OverviewCard>{pending}</OverviewCard>}
      {isPending ? (
        <SkeletonRows count={2} leading={0} />
      ) : items && items.length > 0 ? (
        <Cards limit={showAll ? Infinity : SECTION_SHOWN}>
          {items.map((item) => (
            <OverviewCard key={item.id}>{row(item)}</OverviewCard>
          ))}
        </Cards>
      ) : items && pending ? null : (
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
      renderItem={({ item }) => row(item)}
      // iOS lays the header with its search over the page.
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={overviewStyles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onRefresh={handleRefresh}
      refreshing={refreshing}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={<View style={overviewStyles.header}>{pending}</View>}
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
  children,
}: {
  title: string;
  onPress?: () => void;
  /** For screen readers, where a press does not open the entry. */
  hint?: string;
  /** In place of the chevron: something is wrong with this entry. */
  icon?: 'alert-circle-outline';
  /** Read out in place of the lines, as one. */
  accessibilityLabel?: string;
  /** A colour beside the entry, which says nothing by itself. */
  marker?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const errorColor = useErrorColor();
  const bar = marker ? <View style={[overviewStyles.marker, { backgroundColor: marker }]} /> : null;
  const text = (
    <View style={overviewStyles.text}>
      <Text style={[typography.bodyBold, { color: theme.text }]} numberOfLines={2}>
        {title}
      </Text>
      {children}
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
      <Ionicons
        name={icon ?? 'chevron-forward'}
        size={icon ? 22 : 18}
        color={icon ? errorColor : theme.textSecondary}
      />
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
  header: { paddingBottom: spacing.xsmall },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
    paddingVertical: spacing.medium,
  },
  pressed: { opacity: 0.7 },
  text: { flex: 1, gap: 2 },
  marker: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  separator: { height: StyleSheet.hairlineWidth },
  loading: { paddingTop: spacing.large },
  message: { ...typography.body, textAlign: 'center', paddingTop: spacing.large },
});
