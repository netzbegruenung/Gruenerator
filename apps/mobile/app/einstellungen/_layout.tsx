import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Stack } from 'expo-router';
import { Platform, Pressable } from 'react-native';

import {
  HEADER_BACK_HIT_SLOP,
  HEADER_BACK_ICON_SIZE,
} from '../../components/navigation/HeaderBackButton';
import { useStackScreenOptions } from '../../components/navigation/stackHeader';
import { useTheme } from '../../hooks/useTheme';
import { goBackOr } from '../../utils/navigation';

/** „Schließen" at the root of the settings modal on iOS. */
function CloseButton() {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => goBackOr('/start')}
      hitSlop={HEADER_BACK_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel="Schließen"
    >
      <Ionicons name="close" size={HEADER_BACK_ICON_SIZE} color={theme.text} />
    </Pressable>
  );
}

/**
 * The settings: a stack of their own, so each picker is a page with the
 * platform's back gesture instead of a pane swapped inside a sheet. Its root is
 * closed with an X on iOS (the stack is a modal there) and left with the
 * Material arrow on Android (a push).
 */
export default function EinstellungenLayout() {
  const base = useStackScreenOptions('/start');
  return (
    <Stack screenOptions={base}>
      <Stack.Screen
        name="index"
        options={Platform.OS === 'ios' ? { headerLeft: () => <CloseButton /> } : {}}
      />
    </Stack>
  );
}
