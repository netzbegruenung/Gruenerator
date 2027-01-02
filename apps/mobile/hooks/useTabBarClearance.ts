import { createContext, useContext } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Set by `TabScreen` on Android, which ends a tab's content above the bar. */
export const EndsAboveTabBar = createContext(false);

/**
 * How far above the bottom edge anything at the foot of a screen has to hold
 * itself — scroll padding, a pinned composer, a FAB.
 *
 * On a tab on Android the content ends above the tab bar, so only `extra` is left. On iOS the
 * page runs under the bar and the safe area includes it; anywhere else (a pushed screen, a
 * sheet) it is the plain safe area. The hook is the one place that knows which, instead of
 * `insets.bottom + …` written out at every call site.
 *
 * @param extra Gap above the tab bar or the safe area, e.g. `spacing.small`.
 */
export function useTabBarClearance(extra = 0): number {
  const insets = useSafeAreaInsets();
  return (useContext(EndsAboveTabBar) ? 0 : insets.bottom) + extra;
}
