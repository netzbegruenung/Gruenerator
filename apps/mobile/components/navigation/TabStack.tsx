import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Stack, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useTheme } from '../../hooks/useTheme';

import { FOLLOW_APP, HEADER_TITLE_STYLE, SCROLL_EDGE } from './stackHeader';

/** Long enough for Start to stand, short enough that a first tap rarely waits. */
const HIDDEN_TAB_DELAY_MS = 2000;

/**
 * The native bar mounts every tab at launch, so their modules and requests would
 * compete with Start. A tab nobody has opened yet waits; focus ends the wait at once.
 */
function useIsTabReady(): boolean {
  const isFocused = useIsFocused();
  const [isReady, setIsReady] = useState(isFocused);
  if (isFocused && !isReady) setIsReady(true);
  useEffect(() => {
    if (isReady) return;
    const timer = setTimeout(() => setIsReady(true), HIDDEN_TAB_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isReady]);
  return isReady;
}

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
  const isReady = useIsTabReady();
  if (!isReady) return null;
  return (
    <Stack
      screenOptions={{
        headerShown: Platform.OS === 'ios',
        title,
        headerTitleAlign: 'center',
        headerTitleStyle: HEADER_TITLE_STYLE,
        headerTransparent: isClear,
        scrollEdgeEffects: SCROLL_EDGE,
        headerShadowVisible: false,
        headerTintColor: theme.text,
        headerUserInterfaceStyle: FOLLOW_APP,
        ...(!isClear && { headerStyle: { backgroundColor: pageColor } }),
        contentStyle: { backgroundColor: pageColor },
      }}
    />
  );
}
