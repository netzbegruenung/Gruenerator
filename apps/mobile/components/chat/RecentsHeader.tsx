import { useRecentsFilterStore } from '@gruenerator/chat';
import { RECENTS_FILTERS } from '@gruenerator/shared/hooks';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useDrawerRecentsStore } from '../../stores/drawerRecentsStore';
import { borderRadius, chatType, spacing } from '../../theme';

import { MenuActionSheet } from './MenuActionSheet';

import type { Theme } from '../../theme/colors';

/** „Zuletzt": folds the list below it, and narrows it to one format. */
export function RecentsHeader({ theme }: { theme: Theme }) {
  const expanded = useDrawerRecentsStore((s) => s.expanded);
  const toggle = useDrawerRecentsStore((s) => s.toggle);
  const filter = useRecentsFilterStore((s) => s.filter);
  const setFilter = useRecentsFilterStore((s) => s.setFilter);
  const [filterOpen, setFilterOpen] = useState(false);

  const active = filter !== 'all';
  const label = RECENTS_FILTERS.find(({ id }) => id === filter)?.label;

  return (
    <View style={styles.header}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.toggle}
      >
        <Text style={[styles.heading, { color: theme.textSecondary }]} numberOfLines={1}>
          {active && expanded ? `Zuletzt · ${label}` : 'Zuletzt'}
        </Text>
        <Ionicons
          name={expanded ? 'chevron-down' : 'chevron-forward'}
          size={14}
          color={theme.textSecondary}
        />
      </Pressable>
      {expanded && (
        <Pressable
          onPress={() => setFilterOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Filtern"
          accessibilityValue={{ text: label }}
          style={styles.filter}
        >
          <View style={[styles.filterIcon, active && { backgroundColor: theme.surface }]}>
            <Ionicons
              name="options-outline"
              size={20}
              color={active ? theme.textGreen : theme.textSecondary}
            />
          </View>
        </Pressable>
      )}
      <MenuActionSheet
        visible={filterOpen}
        theme={theme}
        heading="Filtern"
        actions={RECENTS_FILTERS.map(({ id, label: title }) => ({
          id,
          title,
          state: id === filter ? 'on' : 'off',
        }))}
        onSelect={(id) => {
          const next = RECENTS_FILTERS.find((entry) => entry.id === id);
          if (next) setFilter(next.id);
        }}
        onClose={() => setFilterOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  toggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxsmall,
    minHeight: 44,
    paddingHorizontal: spacing.small,
  },
  heading: { ...chatType.chatLabel, flexShrink: 1, fontWeight: '700' },
  filter: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  filterIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.medium,
  },
});
