import { BottomTabBarHeightContext } from 'expo-router/tabs';
import { useContext } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * How far above the bottom edge anything at the foot of a screen has to hold
 * itself — scroll padding, a pinned composer, a FAB.
 *
 * On a tab (Start, Projekte, Workplace, Termine) the tab bar sits below the
 * screen and already keeps clear of the home indicator, so only `extra` is
 * left. Anywhere else (a pushed screen, a sheet) it is the safe area. The hook
 * is the one place that knows which, instead of `insets.bottom + …` written
 * out at every call site.
 *
 * @param extra Gap above the tab bar or the safe area, e.g. `spacing.small`.
 */
export function useTabBarClearance(extra = 0): number {
  const insets = useSafeAreaInsets();
  const onTab = useContext(BottomTabBarHeightContext) !== undefined;
  return (onTab ? 0 : insets.bottom) + extra;
}
