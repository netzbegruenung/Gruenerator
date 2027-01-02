import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { spacing, typography } from '../../theme';

import { TestPhaseBadge } from './TestPhaseBadge';

/** The heading of a section. With `onShowAll` it opens the whole list and has a chevron, as in Apple's apps. */
export function SectionHeading({
  title,
  onShowAll,
  isTestPhase = false,
}: {
  title: string;
  onShowAll?: () => void;
  isTestPhase?: boolean;
}) {
  const theme = useTheme();
  const text = (
    <Text
      accessibilityRole={onShowAll ? undefined : 'header'}
      style={[typography.h4, { color: theme.text }]}
    >
      {title}
    </Text>
  );
  if (!onShowAll) {
    return isTestPhase ? (
      <View style={styles.titled}>
        {text}
        <TestPhaseBadge />
      </View>
    ) : (
      text
    );
  }
  return (
    <Pressable
      onPress={onShowAll}
      accessibilityRole="button"
      accessibilityLabel={`${title}${isTestPhase ? ', Testphase' : ''}, alle anzeigen`}
      hitSlop={{ top: 12, bottom: 12, right: 24 }}
      style={({ pressed }) => [styles.showAll, pressed && styles.pressed]}
    >
      {text}
      {isTestPhase && <TestPhaseBadge />}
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
  titled: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsmall },
  pressed: { opacity: 0.6 },
});
