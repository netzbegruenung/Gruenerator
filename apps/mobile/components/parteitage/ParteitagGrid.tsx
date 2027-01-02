import { type ConventionSpeechPublic } from '@gruenerator/contracts';
import { useConvention, useUnlockConvention } from '@gruenerator/shared/parteitage';
import { groupSpeechesByDay, speechMatchesSearch } from '@gruenerator/shared/utils';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { useTheme } from '../../hooks/useTheme';
import { useApiToken } from '../../services/apiMedia';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, spacing } from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';

import { DayJumpBar } from './DayJumpBar';
import { SpeechTile } from './SpeechTile';
import { UnlockSheet } from './UnlockSheet';

type Row = readonly ConventionSpeechPublic[];

interface ScrollToIndexFailure {
  index: number;
  averageItemLength: number;
}

interface Section {
  day: string;
  title: string;
  subtitle: string;
  data: Row[];
}

function placeRange(first: number | null, last: number | null): string | null {
  if (first === null || last === null) return null;
  return first === last ? `Platz ${first}` : `Plätze ${first} bis ${last}`;
}

function pairs<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

// Since RN 0.89 `scrollToLocation` counts rows after the section header, so 0 is
// the first row and the day's heading would end up above the screen.
const SECTION_HEADER = -1;

interface ParteitagGridProps {
  slug: string;
  onOpenSpeech: (speechId: string) => void;
  /** Die Person bricht das Entsperren ab. */
  onLeave: () => void;
}

/** Die Reden eines Parteitags nach Tagen, je Zeile zwei Personen. */
export function ParteitagGrid({ slug, onOpenSpeech, onLeave }: ParteitagGridProps) {
  const theme = useTheme();
  const token = useApiToken();
  const reduceMotion = useReducedMotion();
  const listRef = useRef<SectionList<Row, Section>>(null);
  const pendingJump = useRef<number | null>(null);
  const [search, setSearch] = useState('');
  const { data, isPending, isError } = useConvention(slug);
  const unlock = useUnlockConvention(slug);

  const speeches = data && !data.locked ? data.convention.speeches : null;
  const sections = useMemo<Section[]>(() => {
    if (!speeches) return [];
    return groupSpeechesByDay(speeches.filter((s) => speechMatchesSearch(s, search))).map(
      (group) => {
        const range = placeRange(group.firstPlace, group.lastPlace);
        const count = group.speeches.length === 1 ? '1 Rede' : `${group.speeches.length} Reden`;
        return {
          day: group.day,
          title: group.dayLabel,
          subtitle: range ? `${range}, ${count}` : count,
          data: pairs(group.speeches),
        };
      }
    );
  }, [speeches, search]);

  if (isPending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityLabel="Reden werden geladen" />
      </View>
    );
  }
  if (isError || !data) {
    return (
      <View style={styles.center}>
        <Text style={[styles.message, { color: theme.textSecondary }]}>
          Die Reden konnten nicht geladen werden.
        </Text>
      </View>
    );
  }
  if (data.locked) {
    return (
      <UnlockSheet
        visible
        title="Parteitag entsperren"
        busy={unlock.isPending}
        onUnlock={(password) => unlock.mutateAsync(password).catch(() => 'error' as const)}
        onClose={onLeave}
      />
    );
  }

  const jumpTo = (sectionIndex: number) => {
    pendingJump.current = sectionIndex;
    listRef.current?.scrollToLocation({
      sectionIndex,
      itemIndex: SECTION_HEADER,
      viewOffset: 0,
      animated: !reduceMotion,
    });
  };

  // A day further down is not measured yet, so the list reports a failure
  // instead of scrolling. Jump near it by the average row height, then aim
  // again once those rows are laid out; one retry, never a loop.
  const reachUnmeasured = ({ index, averageItemLength }: ScrollToIndexFailure) => {
    const sectionIndex = pendingJump.current;
    if (sectionIndex === null) return;
    pendingJump.current = null;
    listRef.current
      ?.getScrollResponder()
      ?.scrollTo({ y: averageItemLength * index, animated: false });
    setTimeout(() => {
      listRef.current?.scrollToLocation({
        sectionIndex,
        itemIndex: SECTION_HEADER,
        viewOffset: 0,
        animated: false,
      });
    }, 100);
  };

  return (
    <SectionList<Row, Section>
      ref={listRef}
      sections={sections}
      keyExtractor={(row) => row.map((s) => s.id).join('+')}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.content}
      onScrollToIndexFailed={reachUnmeasured}
      ListHeaderComponent={
        <View style={styles.header}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Name oder Kreisverband"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Name oder Kreisverband suchen"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
            style={[
              styles.search,
              { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          />
          <DayJumpBar days={sections.map((s) => s.title)} onJump={jumpTo} />
        </View>
      }
      ListEmptyComponent={
        <Text style={[styles.message, { color: theme.textSecondary }]}>Keine Reden gefunden.</Text>
      }
      renderSectionHeader={({ section }) => (
        <View style={[styles.sectionHeader, { borderBottomColor: theme.border }]}>
          <Text style={[styles.day, { color: theme.text }]} accessibilityRole="header">
            {section.title}
          </Text>
          <Text style={[styles.range, { color: theme.textSecondary }]}>{section.subtitle}</Text>
        </View>
      )}
      renderItem={({ item }) => (
        <View style={styles.row}>
          {item.map((speech) => (
            <SpeechTile key={speech.id} speech={speech} token={token} onPress={onOpenSpeech} />
          ))}
          {item.length === 1 ? <View style={styles.spacer} /> : null}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.large },
  message: { fontFamily: BODY_FONT, fontSize: 15, textAlign: 'center' },
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.medium,
    paddingBottom: spacing.xxlarge,
  },
  header: { gap: spacing.small, paddingTop: spacing.xsmall, paddingBottom: spacing.xsmall },
  search: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    paddingHorizontal: spacing.small,
  },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: spacing.xsmall,
    paddingTop: spacing.large,
    paddingBottom: spacing.xxsmall,
    marginBottom: spacing.small,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  day: { fontFamily: HEADING_FONT_BOLD, fontSize: 20 },
  range: { fontFamily: BODY_FONT, fontSize: 14, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', gap: spacing.small, marginBottom: spacing.medium },
  spacer: { flex: 1 },
});
