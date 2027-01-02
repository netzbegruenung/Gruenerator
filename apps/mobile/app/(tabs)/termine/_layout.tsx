import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { useNeutralPageColor } from '../../../components/common/NeutralBackdrop';
import { useTheme } from '../../../hooks/useTheme';
import { HEADING_FONT_BOLD } from '../../../theme';

/**
 * Termine in its own stack, for iOS's native bar: glass buttons that stay while
 * the lists run beneath them. Android keeps the header of `ScreenScaffold`.
 */
export default function TermineLayout() {
  const theme = useTheme();
  const pageColor = useNeutralPageColor('green');
  return (
    <Stack
      screenOptions={{
        headerShown: Platform.OS === 'ios',
        title: 'Termine',
        headerTitleAlign: 'center',
        headerTitleStyle: { fontFamily: HEADING_FONT_BOLD, fontSize: 18 },
        headerTransparent: isLiquidGlassAvailable(),
        // The title stands in the bar without glass: the soft edge lets rows show through it.
        scrollEdgeEffects: { top: 'hard' },
        headerShadowVisible: false,
        headerTintColor: theme.text,
        ...(!isLiquidGlassAvailable() && { headerStyle: { backgroundColor: pageColor } }),
        contentStyle: { backgroundColor: pageColor },
      }}
    />
  );
}
