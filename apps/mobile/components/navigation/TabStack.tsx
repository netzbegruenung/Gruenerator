import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { HEADING_FONT_BOLD } from '../../theme';

import { FOLLOW_APP } from './stackHeader';

/**
 * The layout of every tab: a stack of its own, for iOS's native bar with its glass buttons
 * that stay while the page runs beneath them. The page is a `TabScreen`, which brings
 * Android's header. `hasBackdrop`: the page paints up to the top edge, so the bar stays clear.
 */
export function TabStack({
  title,
  pageColor,
  hasBackdrop = false,
}: {
  title: string;
  pageColor: string;
  hasBackdrop?: boolean;
}) {
  const theme = useTheme();
  const isClear = hasBackdrop || isLiquidGlassAvailable();
  return (
    <Stack
      screenOptions={{
        headerShown: Platform.OS === 'ios',
        title,
        headerTitleAlign: 'center',
        headerTitleStyle: { fontFamily: HEADING_FONT_BOLD, fontSize: 18 },
        headerTransparent: isClear,
        // The title stands in the bar without glass: the soft edge lets rows show through it.
        scrollEdgeEffects: { top: 'hard' },
        headerShadowVisible: false,
        headerTintColor: theme.text,
        headerUserInterfaceStyle: FOLLOW_APP,
        ...(!isClear && { headerStyle: { backgroundColor: pageColor } }),
        contentStyle: { backgroundColor: pageColor },
      }}
    />
  );
}
