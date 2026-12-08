import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable } from 'react-native';

import { useTheme } from '../../hooks/useTheme';

export const HEADER_BACK_ICON_SIZE = 26;
/** Grows the 26 pt chevron to a 46 pt touch target (Apple's minimum is 44 pt, #6271). */
export const HEADER_BACK_HIT_SLOP = 10;

/** „Zurück" for a native stack header whose own back button has nothing to go back to. */
export function HeaderBackButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={HEADER_BACK_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel="Zurück"
    >
      <Ionicons name="chevron-back" size={HEADER_BACK_ICON_SIZE} color={theme.text} />
    </Pressable>
  );
}
