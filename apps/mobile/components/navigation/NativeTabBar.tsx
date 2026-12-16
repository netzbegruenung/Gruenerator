import { Ionicons } from '@react-native-vector-icons/ionicons';
import { usePathname } from 'expo-router';
import { NativeTabs, type SFSymbolIcon } from 'expo-router/native-tabs';
import { Platform, Pressable, StyleSheet, Text, useColorScheme } from 'react-native';

import { useTabSearchStore } from '../../stores/tabSearchStore';
import { BODY_FONT, darkTheme, lightTheme, spacing } from '../../theme';

import { useBarTabs } from './AppTabBar';

type SfIcon = NonNullable<SFSymbolIcon['sf']>;

/** Every route in `app/(tabs)` that can show on the bar, with its SF Symbol. */
const TABS: { name: string; sf: SfIcon }[] = [
  {
    name: 'start',
    sf: { default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' },
  },
  { name: 'projekte', sf: { default: 'folder', selected: 'folder.fill' } },
  { name: 'studio', sf: { default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' } },
  { name: 'tab-marktplatz', sf: { default: 'storefront', selected: 'storefront.fill' } },
  {
    name: 'tab-uebersetzer',
    sf: { default: 'character.bubble', selected: 'character.bubble.fill' },
  },
  { name: 'tab-parteitage', sf: { default: 'person.3', selected: 'person.3.fill' } },
  { name: 'tab-sites', sf: 'globe' },
  {
    name: 'tools',
    sf: { default: 'wrench.and.screwdriver', selected: 'wrench.and.screwdriver.fill' },
  },
];

/** The tabs whose page has a search (`SearchFab`): the accessory offers it there. */
const SEARCH_PATHS = new Set(['/projekte', '/studio']);

/**
 * iOS 26 draws a bottom accessory next to the tab bar. Below it there is none,
 * and the pages keep their round search button.
 */
export const HAS_SEARCH_ACCESSORY =
  Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26;

function SearchAccessory() {
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;
  const request = useTabSearchStore((s) => s.request);
  return (
    <Pressable
      onPress={request}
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
  const searchOpen = useTabSearchStore((s) => s.searchOpen);
  const barTabs = useBarTabs();
  const shown = barTabs.map((t) => t.name);
  const ordered = [
    ...shown.flatMap((name) => TABS.filter((t) => t.name === name)),
    ...TABS.filter((t) => !shown.includes(t.name)),
  ];
  const showAccessory = HAS_SEARCH_ACCESSORY && SEARCH_PATHS.has(pathname) && !searchOpen;

  return (
    <NativeTabs
      tintColor={theme.link}
      minimizeBehavior={pathname === '/start' ? 'never' : 'onScrollDown'}
    >
      {showAccessory ? (
        <NativeTabs.BottomAccessory>
          <SearchAccessory />
        </NativeTabs.BottomAccessory>
      ) : null}
      {ordered.map((tab) => {
        const bar = barTabs.find((t) => t.name === tab.name);
        return (
          <NativeTabs.Trigger key={tab.name} name={tab.name} hidden={!bar}>
            <NativeTabs.Trigger.Label>{bar?.label ?? tab.name}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon sf={tab.sf} />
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
  accessoryLabel: {
    fontFamily: BODY_FONT,
    fontSize: 16,
  },
});
