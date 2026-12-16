import { Ionicons } from '@react-native-vector-icons/ionicons';
import { usePathname, useRouter } from 'expo-router';
import { NativeTabs, type SrcIcon } from 'expo-router/native-tabs';
import { Platform, Pressable, StyleSheet, Text, useColorScheme } from 'react-native';

import marktplatzIcon from '../../assets/tab-icons/marktplatz.png';
import parteitageIcon from '../../assets/tab-icons/parteitage.png';
import projekteSelectedIcon from '../../assets/tab-icons/projekte-selected.png';
import projekteIcon from '../../assets/tab-icons/projekte.png';
import sitesIcon from '../../assets/tab-icons/sites.png';
import startIcon from '../../assets/tab-icons/start.png';
import studioSelectedIcon from '../../assets/tab-icons/studio-selected.png';
import studioIcon from '../../assets/tab-icons/studio.png';
import toolsIcon from '../../assets/tab-icons/tools.png';
import uebersetzerIcon from '../../assets/tab-icons/uebersetzer.png';
import { BODY_FONT, darkTheme, lightTheme, spacing } from '../../theme';
import { route } from '../../types/routes';

import { useBarTabs } from './AppTabBar';

/**
 * Every route in `app/(tabs)` that can show on the bar, with web's glyph as a
 * template PNG (`scripts/build-tab-icons.ts`): UIKit's bar draws images, not
 * the SVG components `AppTabBar` uses, and SF Symbols looked unlike web and Android.
 */
const TABS: { name: string; icon: SrcIcon['src'] }[] = [
  { name: 'start', icon: startIcon },
  {
    name: 'projekte',
    icon: {
      default: projekteIcon,
      selected: projekteSelectedIcon,
    },
  },
  {
    name: 'studio',
    icon: {
      default: studioIcon,
      selected: studioSelectedIcon,
    },
  },
  { name: 'tab-marktplatz', icon: marktplatzIcon },
  { name: 'tab-uebersetzer', icon: uebersetzerIcon },
  { name: 'tab-parteitage', icon: parteitageIcon },
  { name: 'tab-sites', icon: sitesIcon },
  { name: 'tools', icon: toolsIcon },
];

/** iOS 26 draws a bottom accessory above the tab bar; below it there is none. */
const HAS_BOTTOM_ACCESSORY =
  Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26;

/**
 * „Suche“ above the bar on the Tools tab: the place one goes to find
 * something, so search sits there in reach of the thumb. It opens the same
 * search as the magnifier in the drawer. Only on Tools — on every tab it
 * stacked a second bar on the first.
 */
function ToolsSearchAccessory() {
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push(route('/(focused)/suche'))}
      accessibilityRole="button"
      accessibilityLabel="Suche"
      style={styles.accessory}
    >
      <Ionicons name="search" size={18} color={theme.text} />
      <Text style={[styles.accessoryLabel, { color: theme.text }]}>Suche</Text>
    </Pressable>
  );
}

/**
 * The tab bar on iOS: UIKit's own, so iOS 26 draws it as the floating Liquid
 * Glass capsule with labels, and a second tap on the active tab scrolls its
 * page to the top (UIKit's default). Android keeps `AppTabBar`.
 *
 * The bar shrinks while a page scrolls down, except on Start: there the
 * composer sits right above it and must not move. Pages scroll under the glass;
 * UIKit insets their scroll views, and `useSafeAreaInsets` inside a tab
 * includes the bar, so composers and buttons stay clear of it.
 *
 * The same places as `AppTabBar` (Start, the two pinned ones, Tools), so every
 * tab is declared and the ones not on the bar are hidden.

 */
export function NativeTabBar() {
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;
  const pathname = usePathname();
  const barTabs = useBarTabs();
  const shown = barTabs.map((t) => t.name);
  const ordered = [
    ...shown.flatMap((name) => TABS.filter((t) => t.name === name)),
    ...TABS.filter((t) => !shown.includes(t.name)),
  ];

  return (
    <NativeTabs
      tintColor={theme.link}
      minimizeBehavior={pathname === '/start' ? 'never' : 'onScrollDown'}
    >
      {HAS_BOTTOM_ACCESSORY && pathname === '/tools' ? (
        <NativeTabs.BottomAccessory>
          <ToolsSearchAccessory />
        </NativeTabs.BottomAccessory>
      ) : null}
      {ordered.map((tab) => {
        const bar = barTabs.find((t) => t.name === tab.name);
        return (
          <NativeTabs.Trigger key={tab.name} name={tab.name} hidden={!bar}>
            <NativeTabs.Trigger.Label>{bar?.label ?? tab.name}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon src={tab.icon} renderingMode="template" />
          </NativeTabs.Trigger>
        );
      })}
      <NativeTabs.Trigger name="index" hidden />
    </NativeTabs>
  );
}

const styles = StyleSheet.create({
  accessory: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xsmall,
    paddingHorizontal: spacing.medium,
  },
  accessoryLabel: { fontFamily: BODY_FONT, fontSize: 16 },
});
