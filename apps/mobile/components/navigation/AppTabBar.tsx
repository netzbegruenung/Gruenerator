import { toolIconKey } from '@gruenerator/shared/icons';
import { useAuthStore } from '@gruenerator/shared/stores';
import * as Haptics from 'expo-haptics';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/tabs';
import { useContext } from 'react';
import { Pressable, StyleSheet, View, useColorScheme } from 'react-native';

import { DEV_AUTH_BYPASS } from '../../services/devAuth';
import { pinnableTab, useTabBarStore } from '../../stores/tabBarStore';
import { colors, darkTheme, lightTheme, spacing } from '../../theme';
import { findToolTheme } from '../../theme/toolTheme';
import { GrueneratorLoadingIcon } from '../chat/GrueneratorLoadingIcon';
import { FolderCogIcon, WorkplaceIcon } from '../icons/TabIcons';
import { MenuIcon } from '../icons/WebMirrorIcons';

const ICON = 26;

/** A place on the bar: `name` is the route file in `app/(tabs)`, `id` what draws its icon. */
interface BarTab {
  id: string;
  name: string;
  label: string;
}

const START: BarTab = { id: 'start', name: 'start', label: 'Start' };
const TOOLS: BarTab = { id: 'tools', name: 'tools', label: 'Tools' };

function TabIcon({ id, color, active }: { id: string; color: string; active: boolean }) {
  switch (id) {
    case 'start':
      // Web's `home` icon, still: the cog with its bar, not the loading dots.
      return <GrueneratorLoadingIcon loading={false} size={ICON + 4} color={color} />;
    case 'projekte':
      return <FolderCogIcon size={ICON} color={color} strokeWidth={active ? 2.1 : 1.8} />;
    case 'studio':
      return <WorkplaceIcon size={ICON} color={color} strokeWidth={active ? 1.8 : 1.5} />;
    case 'tools':
      return <MenuIcon name="wrench" size={ICON} color={color} />;
    case 'marktplatz':
    case 'uebersetzer':
    case 'parteitage':
    case 'sites':
      return <MenuIcon name={toolIconKey(id)} size={ICON} color={color} />;
    default:
      return null;
  }
}

/** Start, the person's pinned places (Projekte and the Workplace by default), Tools. */
function useBarTabs(): BarTab[] {
  const slots = useTabBarStore((s) => s.slots);
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  const pinned = slots
    .map(pinnableTab)
    .filter((t) => isAdmin || !t.adminOnly)
    .map((t) => ({ id: t.id, name: t.route, label: t.label }));
  return [START, ...pinned, TOOLS];
}

/**
 * The bar at the foot of the app: Start, two places the person picks on the Tools
 * tab (a long press on a tile), and Tools. Drawn like the ChatGPT and Claude apps: icons
 * only, no line above it, the active tab on a soft pill in its page's tone
 * (eucalyptus where the page has none). The icons are web's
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
  const tabs = useBarTabs();

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => onHeightChange?.(e.nativeEvent.layout.height)}
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.small) }]}
    >
      {tabs.map((tab) => {
        const route = state.routes.find((r) => r.name === tab.name);
        if (!route) return null;
        const active = activeName === tab.name;
        const tone = findToolTheme(tab.id, isDark);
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
            testID={`tab-${tab.id}`}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: active }}
            style={[styles.tab, active && { backgroundColor: tone?.tile ?? pill }]}
          >
            <TabIcon
              id={tab.id}
              active={active}
              color={active ? (tone?.icon ?? pillIcon) : theme.textSecondary}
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
