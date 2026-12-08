import { PROJECT_TAB_LABELS } from '@gruenerator/shared/groups';
import * as Haptics from 'expo-haptics';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { borderRadius, colors, spacing, HEADING_FONT_SEMIBOLD } from '../../theme';

import { type AppProjectTab } from './projectTabs';
import { useProjekteTone } from './projekteTone';

/**
 * Die Reiter eines Projekts als scrollbare Pillenleiste: der gewählte gefüllt in
 * der Projekte-Farbe, ein Punkt hinter dem Namen, wo es Neues gibt.
 */
export function ProjectTabBar({
  tabs,
  active,
  onSelect,
  dots,
}: {
  tabs: readonly AppProjectTab[];
  active: AppProjectTab;
  onSelect: (tab: AppProjectTab) => void;
  dots: Partial<Record<AppProjectTab, number>>;
}) {
  const theme = useTheme();
  const tone = useProjekteTone();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      contentContainerStyle={styles.row}
      style={styles.scroll}
    >
      {tabs.map((tab) => {
        const selected = tab === active;
        const news = dots[tab] ?? 0;
        const name = PROJECT_TAB_LABELS[tab];
        return (
          <Pressable
            key={tab}
            onPress={() => {
              if (!selected) void Haptics.selectionAsync();
              onSelect(tab);
            }}
            accessibilityRole="tab"
            accessibilityLabel={news > 0 ? `${name}, ${news} neu` : name}
            accessibilityState={{ selected }}
            style={[
              styles.pill,
              selected
                ? { backgroundColor: tone.accent, borderColor: tone.accent }
                : { backgroundColor: theme.card, borderColor: theme.card },
            ]}
          >
            <Text style={[styles.text, { color: selected ? colors.white : theme.text }]}>
              {name}
            </Text>
            {news > 0 ? (
              <View
                style={[styles.dot, { backgroundColor: selected ? colors.white : tone.accent }]}
              />
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { flexDirection: 'row', gap: spacing.xsmall, paddingHorizontal: spacing.medium },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: spacing.medium,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  text: { fontFamily: HEADING_FONT_SEMIBOLD, fontSize: 14 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
