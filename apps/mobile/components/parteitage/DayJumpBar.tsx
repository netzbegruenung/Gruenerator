import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, borderRadius, spacing } from '../../theme';

interface DayJumpBarProps {
  days: readonly string[];
  /** Index des Tages in `days`, zugleich Index seines Abschnitts in der Liste. */
  onJump: (index: number) => void;
}

/** Springt zu einem Tag, ohne etwas auszublenden. */
export function DayJumpBar({ days, onJump }: DayJumpBarProps) {
  const theme = useTheme();
  if (days.length < 2) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityLabel="Zu einem Tag springen"
    >
      {days.map((day, index) => (
        <Pressable
          key={day}
          onPress={() => onJump(index)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.chip,
            { borderColor: theme.border, backgroundColor: theme.surface },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.text, { color: theme.text }]}>{day}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.xsmall },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.medium,
    borderRadius: borderRadius.pill,
    borderWidth: 1,
  },
  pressed: { opacity: 0.7 },
  text: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '600' },
});
