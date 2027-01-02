import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { useSegments } from 'expo-router';
import { NativeTabs, type SrcIcon } from 'expo-router/native-tabs';
import { useState } from 'react';
import { useColorScheme } from 'react-native';

import meetingsIcon from '../../assets/tab-icons/meetings.png';
import projekteSelectedIcon from '../../assets/tab-icons/projekte-selected.png';
import projekteIcon from '../../assets/tab-icons/projekte.png';
import startIcon from '../../assets/tab-icons/start.png';
import studioSelectedIcon from '../../assets/tab-icons/studio-selected.png';
import studioIcon from '../../assets/tab-icons/studio.png';
import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { type SearchTab, TAB_SEARCH } from '../../stores/tabSearchStore';
import { colors, darkTheme, lightTheme } from '../../theme';
import { MEETINGS_FEATURES } from '../meetings/meetingsFeatures';

import { TabSearchBar } from './TabSearch';

/**
 * The tabs in their order on the bar: `name` is the route in `app/(tabs)`, the icon web's
 * glyph as a template PNG (`scripts/build-tab-icons.ts`), because the native bars draw
 * images, not SVG components.
 */
const TABS: { name: string; label: string; icon: SrcIcon['src'] }[] = [
  { name: 'start', label: 'Start', icon: startIcon },
  {
    name: 'studio',
    label: 'Workplace',
    icon: { default: studioIcon, selected: studioSelectedIcon },
  },
  {
    name: 'projekte',
    label: 'Projekte',
    icon: { default: projekteIcon, selected: projekteSelectedIcon },
  },
  { name: 'termine', label: 'Termine', icon: meetingsIcon },
];

/**
 * The tab bar, the platform's own: UIKit's with labels on iOS (the floating Liquid Glass
 * capsule on iOS 26), Material's navigation bar with icons only on Android.
 *
 * iOS: on a tab with a search (iOS 26) the field sits above the bar; on the way down the
 * bar shrinks and the field moves in beside it. On Start the four places stay.
 * Pages scroll under the glass; UIKit insets their scroll views, and
 * `useSafeAreaInsets` inside a tab includes the bar, so composers and buttons
 * stay clear of it.
 *
 * Android: our eucalyptus instead of the wallpaper's colours Material takes by default. The
 * bar is clear and each page's own ground runs on under it; `TabScreen` keeps the content
 * above it. A colour set per tab arrived a frame late and flashed white on the switch.
 *
 * Every tab is declared, one without access is hidden: Termine shows with access to one of
 * its parts.
 */
export function NativeTabBar() {
  const isDark = useColorScheme() === 'dark';
  const theme = isDark ? darkTheme : lightTheme;
  const { allowed } = useAllowedFeatures();
  const hasTermine = MEETINGS_FEATURES.some((feature) => allowed.has(feature));
  const segments: string[] = useSegments();
  // Kept while a page lies above the tabs, so the search is still there on the way back.
  const [tab, setTab] = useState<string>();
  if (segments[0] === '(tabs)' && segments[1] !== tab) setTab(segments[1]);
  const canSearch = isLiquidGlassAvailable() && (tab !== 'termine' || hasTermine);
  const searchTab = canSearch && tab && tab in TAB_SEARCH ? (tab as SearchTab) : null;
  const colorsAndBehavior =
    process.env.EXPO_OS === 'android'
      ? {
          backgroundColor: 'transparent',
          indicatorColor: isDark ? colors.secondary[700] : colors.secondary[100],
          rippleColor: isDark ? colors.secondary[600] : colors.secondary[200],
          iconColor: {
            default: theme.textSecondary,
            selected: isDark ? colors.secondary[100] : colors.secondary[800],
          },
          // Icons only, like the ChatGPT and Claude apps; the names stay for screen readers.
          labelVisibilityMode: 'unlabeled' as const,
          backBehavior: 'initialRoute' as const,
        }
      : { tintColor: theme.link };

  return (
    <NativeTabs {...colorsAndBehavior} minimizeBehavior={searchTab ? 'onScrollDown' : 'never'}>
      {searchTab && (
        <NativeTabs.BottomAccessory>
          <TabSearchBar tab={searchTab} />
        </NativeTabs.BottomAccessory>
      )}
      {TABS.map(({ name, label, icon }) => (
        <NativeTabs.Trigger
          key={name}
          name={name}
          hidden={name === 'termine' && !hasTermine}
          disableAutomaticContentInsets={process.env.EXPO_OS === 'android'}
        >
          <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={icon} renderingMode="template" />
        </NativeTabs.Trigger>
      ))}
      <NativeTabs.Trigger name="index" hidden />
    </NativeTabs>
  );
}
