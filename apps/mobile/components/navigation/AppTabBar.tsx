import * as Haptics from 'expo-haptics';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/tabs';
import { useContext } from 'react';
import { Pressable, StyleSheet, View, useColorScheme } from 'react-native';

import { colors, darkTheme, lightTheme, spacing } from '../../theme';
import { GrueneratorLoadingIcon } from '../chat/GrueneratorLoadingIcon';
import { FolderCogIcon, WorkplaceIcon } from '../icons/TabIcons';
import { MenuIcon } from '../icons/WebMirrorIcons';

const ICON = 26;

/** The four tabs, in bar order. Names are the route files in `app/(tabs)`. */
const APP_TABS = [
  { name: 'start', label: 'Start' },
  { name: 'projekte', label: 'Projekte' },
  { name: 'studio', label: 'Workplace' },
  { name: 'tools', label: 'Tools' },
] as const;

type AppTabName = (typeof APP_TABS)[number]['name'];

function TabIcon({ name, color, active }: { name: AppTabName; color: string; active: boolean }) {
  switch (name) {
    case 'start':
      // Web's `home` icon, still: the cog with its bar, not the loading dots.
      return <GrueneratorLoadingIcon loading={false} size={ICON + 4} color={color} />;
    case 'projekte':
      return <FolderCogIcon size={ICON} color={color} strokeWidth={active ? 2.1 : 1.8} />;
    case 'studio':
      return <WorkplaceIcon size={ICON} color={color} strokeWidth={active ? 1.8 : 1.5} />;
    case 'tools':
      return <MenuIcon name="wrench" size={ICON} color={color} />;
  }
}

/**
 * The bar at the foot of the app, drawn like the ChatGPT and Claude apps: icons
 * only, no line above it, the active tab on a soft eucalyptus pill. The icons are web's
 * nav icons (`apps/web/src/config/icons.ts`: home, projekte, workplace, tools),
 * so a tab and its web counterpart look alike. Without a visible label each tab
 * carries its name for screen readers.
 *
 * The bar has no ground of its own: it floats over the screen, so each tab's
 * backdrop (the Start sunrise, the neutral wash) runs to the bottom edge, as on
 * the design. It reports its height to the navigator, and `ScreenScaffold`
 * keeps the content clear of it.
 */
export function AppTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const isDark = useColorScheme() === 'dark';
  const theme = isDark ? darkTheme : lightTheme;
  // The active tab sits on eucalyptus, the app's secondary green, as a tint.
  const pill = isDark ? colors.secondary[800] : colors.secondary[100];
  const pillIcon = isDark ? colors.secondary[100] : colors.secondary[800];
  const activeName = state.routes[state.index]?.name;
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => onHeightChange?.(e.nativeEvent.layout.height)}
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.small) }]}
    >
      {APP_TABS.map((tab) => {
        const route = state.routes.find((r) => r.name === tab.name);
        if (!route) return null;
        const active = activeName === tab.name;
        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (active || event.defaultPrevented) return;
          void Haptics.selectionAsync();
          navigateToTab(route.key);
        };
        return (
          <Pressable
            key={tab.name}
            onPress={onPress}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: active }}
            style={[styles.tab, active && { backgroundColor: pill }]}
          >
            <TabIcon
              name={tab.name}
              active={active}
              color={active ? pillIcon : theme.textSecondary}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: spacing.small,
    paddingTop: spacing.xsmall,
    paddingHorizontal: spacing.large,
  },
  tab: {
    flex: 1,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
