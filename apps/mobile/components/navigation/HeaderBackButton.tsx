import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Platform, Pressable, StyleSheet } from 'react-native';

import { useTheme } from '../../hooks/useTheme';

export const HEADER_BACK_ICON_SIZE = 26;
/** Grows the 26 pt chevron to a 46 pt touch target (Apple's minimum is 44 pt, #6271). */
export const HEADER_BACK_HIT_SLOP = 10;

/**
 * The platform's own back glyph: iOS draws a chevron, Material an arrow — the
 * same pair the native stack header shows when it has a screen to pop.
 */
export const BACK_ICON = Platform.OS === 'ios' ? 'chevron-back' : 'arrow-back';

/** „Zurück" for a native stack header whose own back button has nothing to go back to. */
export function HeaderBackButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={HEADER_BACK_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel="Zurück"
      style={styles.button}
    >
      <Ionicons name={BACK_ICON} size={HEADER_BACK_ICON_SIZE} color={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Material starts the title 72 dp from the edge (16 + the arrow + this), as beside the
  // native arrow; without it the title stuck to ours.
  button: Platform.OS === 'android' ? { marginRight: 72 - 16 - HEADER_BACK_ICON_SIZE } : {},
});
