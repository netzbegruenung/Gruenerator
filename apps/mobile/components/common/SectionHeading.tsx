import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { spacing, typography } from '../../theme';

/** The heading of a section. With `onShowAll` it opens the whole list and has a chevron, as in Apple's apps. */
export function SectionHeading({ title, onShowAll }: { title: string; onShowAll?: () => void }) {
  const theme = useTheme();
  const text = (
    <Text
      accessibilityRole={onShowAll ? undefined : 'header'}
      style={[typography.h4, { color: theme.text }]}
    >
      {title}
    </Text>
  );
  if (!onShowAll) return text;
  return (
    <Pressable
      onPress={onShowAll}
      accessibilityRole="button"
      accessibilityLabel={`${title}, alle anzeigen`}
      hitSlop={{ top: 12, bottom: 12, right: 24 }}
      style={({ pressed }) => [styles.showAll, pressed && styles.pressed]}
    >
      {text}
      <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  showAll: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xxsmall,
  },
  pressed: { opacity: 0.6 },
});
