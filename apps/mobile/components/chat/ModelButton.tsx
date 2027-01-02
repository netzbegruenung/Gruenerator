import { Pressable, StyleSheet, Text, useColorScheme } from 'react-native';

import { useModelChoice } from '../../hooks/useModelChoice';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, spacing, typeScale } from '../../theme';
import { COMPOSER_PRESSED } from '../common/ComposerShell';

/**
 * The composer's model button. As on web (`PickerTrigger`), the level is shown
 * only where it differs from „Automatisch“; a screen reader always gets it.
 */
export function ModelButton({ expanded, onPress }: { expanded: boolean; onPress: () => void }) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const { active, reasoning } = useModelChoice(expanded);
  const level = reasoning?.level ?? null;

  return (
    <Pressable
      testID="composer-model"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)' },
        pressed && COMPOSER_PRESSED,
      ]}
      accessibilityRole="button"
      accessibilityLabel={
        reasoning
          ? `Modell ${active.name}, Nachdenken ${level?.label ?? 'Aus'}`
          : `Modell ${active.name}`
      }
    >
      <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
        {active.name}
        {level && level.value !== 'auto' ? (
          <Text style={[styles.level, { color: theme.textSecondary }]}> {level.label}</Text>
        ) : null}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexShrink: 1,
    minHeight: 44,
    borderRadius: 22,
    justifyContent: 'center',
    paddingHorizontal: spacing.small,
  },
  name: { fontFamily: BODY_FONT, fontSize: typeScale(16), fontWeight: '700' },
  level: { fontWeight: '400' },
});
